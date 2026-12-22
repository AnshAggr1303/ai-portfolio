// Issue #55, correctness suite. See evals/55/spec.md.
// The only env file opened in the repo is .env.example.
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { test, type TestContext } from "node:test"

const root = join(__dirname, "..")
const ENV_TEST = join("tests", "env-example.test.ts")

// Every process.env name the code reads today (make-template.mjs reads GITHUB_ACTIONS through `env`)
const READ_BY_CODE = [
  ...[1, 2, 3, 4, 5, 6].map((n) => `GEMINI_API_KEY_${n}`),
  "URL",
  "NODE_ENV",
  "CI",
  "GITHUB_ACTIONS",
]

const exampleLines = () => readFileSync(join(root, ".env.example"), "utf8").split(/\r?\n/)
const isVariable = (line: string) => line.trim() !== "" && !line.startsWith("#")

// NODE_TEST_CONTEXT would make a nested test run report to this one instead of setting its exit code
function childEnv() {
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  return env
}

// A throwaway git copy of the working tree, without pictures and without any real env file
function copyRepo(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "eval55-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))

  const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\0")
    .filter((file) => file && !/^(public|assets|docs\/screenshots)\//.test(file))
    .filter((file) => !basename(file).startsWith(".env") || file === ".env.example")

  for (const file of files) {
    if (!existsSync(join(root, file))) continue
    mkdirSync(dirname(join(dir, file)), { recursive: true })
    cpSync(join(root, file), join(dir, file))
  }
  symlinkSync(join(root, "node_modules"), join(dir, "node_modules"))
  execFileSync("git", ["init", "-q"], { cwd: dir })
  execFileSync("git", ["add", "-A", "--", ".", ":!node_modules"], { cwd: dir })
  return dir
}

function runEnvTest(dir: string) {
  return spawnSync(process.execPath, [join(dir, "node_modules", "tsx", "dist", "cli.mjs"), "--test", ENV_TEST], {
    cwd: dir,
    env: childEnv(),
    encoding: "utf8",
    timeout: 60_000,
  })
}

test("C1: .env.example at the repo root is tracked by git", () => {
  const listed = execFileSync("git", ["ls-files", "--", ".env.example"], { cwd: root, encoding: "utf8" })
  assert.equal(listed.trim(), ".env.example")
})

test("C1: .env.example lists every process.env name the code reads", () => {
  const names = new Set(exampleLines().filter(isVariable).map((line) => line.split("=")[0]))
  assert.deepEqual(
    READ_BY_CODE.filter((name) => !names.has(name)),
    [],
    "names missing from .env.example",
  )
})

test("C2: every variable line is NAME= with an empty value", () => {
  const variables = exampleLines().filter(isVariable)
  assert.ok(variables.length > 0, "no variables listed")
  for (const line of variables) assert.match(line, /^[A-Z][A-Z0-9_]*=$/)
})

test("C2: every variable has its own one-line comment directly above it", () => {
  const lines = exampleLines()
  assert.ok(lines.some(isVariable), "no variables listed")
  lines.forEach((line, i) => {
    if (!isVariable(line)) return
    assert.match(lines[i - 1] ?? "", /^#\s*\S/, `no comment above ${line}`)
    assert.ok(!(lines[i - 2] ?? "").startsWith("#"), `the comment above ${line} is longer than one line`)
  })
})

test("C2: no name is listed twice", () => {
  const names = exampleLines().filter(isVariable).map((line) => line.split("=")[0])
  assert.ok(names.length > 0, "no variables listed")
  assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), [])
})

test("C3: the env example test is one of the files npm test runs, and passes on the current code", () => {
  assert.ok(existsSync(join(root, ENV_TEST)), `${ENV_TEST} is missing`)
  const { scripts } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
  assert.match(scripts.test, /tests\/\*\.test\.ts/)

  const result = runEnvTest(root)
  assert.equal(result.status, 0, result.stdout + result.stderr)
})

test("C3: the env example test fails when the code reads a name that is not listed", (t) => {
  assert.ok(existsSync(join(root, ENV_TEST)), `${ENV_TEST} is missing`)
  const dir = copyRepo(t)
  const untouched = runEnvTest(dir)
  assert.equal(untouched.status, 0, `the unchanged copy must pass\n${untouched.stdout}${untouched.stderr}`)

  writeFileSync(join(dir, "app", "lib", "evalUnlisted.ts"), "export const unlisted = process.env.EVAL_UNLISTED\n")
  execFileSync("git", ["add", "app/lib/evalUnlisted.ts"], { cwd: dir })

  const result = runEnvTest(dir)
  assert.equal(result.error, undefined)
  assert.notEqual(result.status, 0, "an unlisted process.env read went unnoticed")
})

for (const doc of ["README.md", "docs/make-your-own.md"]) {
  test(`C4: ${doc} contains the copy command`, () => {
    assert.ok(readFileSync(join(root, doc), "utf8").includes("cp .env.example .env.local"), `${doc} lacks the command`)
  })
}

test("C5: npm run setup writes .env.local and leaves .env.example unchanged", (t) => {
  assert.ok(existsSync(join(root, ".env.example")), ".env.example is missing")
  const dir = copyRepo(t)
  const before = readFileSync(join(dir, ".env.example"))

  // Keep the content, then give the key that the missing .env.local calls for
  const result = spawnSync("npm", ["run", "setup"], {
    cwd: dir,
    env: childEnv(),
    input: "n\nplaceholder-key\n",
    encoding: "utf8",
    timeout: 60_000,
  })

  assert.equal(result.status, 0, result.stdout + result.stderr)
  // This is the temporary copy's file, holding only the placeholder
  assert.match(readFileSync(join(dir, ".env.local"), "utf8"), /^GEMINI_API_KEY_1=placeholder-key$/m)
  assert.deepEqual(readFileSync(join(dir, ".env.example")), before)
})
