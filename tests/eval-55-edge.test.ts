// Edge evals for issue #55 (.env.example). The only env file opened here is .env.example.
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import {
  appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync,
  statSync, symlinkSync, writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { test, type TestContext } from "node:test"
import { parseEnv } from "node:util"

const ROOT = join(__dirname, "..")
const EXAMPLE = join(ROOT, ".env.example")
const C3_TEST = join("tests", "env-example.test.ts")
const KEYS = [1, 2, 3, 4, 5, 6].map((n) => `GEMINI_API_KEY_${n}`)

const example = () => readFileSync(EXAMPLE, "utf8")
const lines = () => example().replace(/\r?\n$/, "").split(/\r?\n/)
const listed = () => lines().flatMap((line) => /^([A-Za-z_]\w*)=/.exec(line)?.[1] ?? [])

// A child must not inherit the outer test runner, a git hook's repository, or any key
function cleanEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env }
  for (const name of Object.keys(env)) {
    if (/^(GIT_|GEMINI_|NODE_TEST)/.test(name) || name === "GITHUB_ACTIONS") delete env[name]
  }
  return env
}

const git = (cwd: string, ...args: string[]) =>
  execFileSync(
    "git",
    ["-c", "user.name=t", "-c", "user.email=t@example.org", "-c", "commit.gpgsign=false",
      "-c", "core.hooksPath=/dev/null", ...args],
    { cwd, env: cleanEnv(), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  )

// ---------------------------------------------------------------- C1, C2

test("C1: .env.example is tracked by git and not ignored", () => {
  assert.equal(git(ROOT, "ls-files", "--", ".env.example").trim(), ".env.example")
  const ignored = spawnSync("git", ["check-ignore", "--no-index", "-q", ".env.example"], { cwd: ROOT, env: cleanEnv() })
  assert.equal(ignored.status, 1, ".gitignore must not match .env.example")
})

test("C1: all six numbered Gemini keys are listed, including both ends of the range", () => {
  const names = listed()
  for (const key of KEYS) assert.ok(names.includes(key), `${key} is missing`)
})

test("C1: every name read as process.env.X or process.env[\"X\"] in tracked code is listed", () => {
  const files = git(ROOT, "ls-files", "--", "*.js", "*.mjs", "*.ts", "*.tsx")
    .split("\n")
    .filter((file) => file && !/^(tests|e2e|evals)\//.test(file) && existsSync(join(ROOT, file)))
  const read = new Set<string>()
  for (const file of files) {
    const source = readFileSync(join(ROOT, file), "utf8")
    for (const m of source.matchAll(/process\.env(?:\?\.|\.)([A-Za-z_]\w*)|process\.env\[\s*["']([A-Za-z_]\w*)["']\s*\]/g)) {
      read.add(m[1] ?? m[2])
    }
  }
  assert.ok(read.size > 0, "the scan found nothing")
  const names = listed()
  assert.deepEqual([...read].filter((name) => !names.includes(name)), [])
})

test("C1: a name read through an env object handed on from process.env is listed (GITHUB_ACTIONS)", () => {
  // scripts/make-template.mjs passes process.env on and reads this from it
  assert.ok(listed().includes("GITHUB_ACTIONS"))
})

test("C2: every line is blank, a comment, or exactly NAME= with nothing after it", () => {
  const bad = lines().filter((line) => !(line === "" || line.startsWith("#") || /^[A-Z_][A-Z0-9_]*=$/.test(line)))
  assert.deepEqual(bad, [])
  assert.ok(listed().length >= KEYS.length)
})

test("C2: each variable has its own one-line comment directly above it", () => {
  const all = lines()
  all.forEach((line, i) => {
    const name = /^([A-Za-z_]\w*)=/.exec(line)?.[1]
    if (!name) return
    assert.match(all[i - 1] ?? "", /^#.*[A-Za-z]{2}/, `${name} has no comment directly above`)
    assert.ok(!(all[i - 2] ?? "").startsWith("#"), `the comment for ${name} is more than one line`)
  })
})

test("C2: no name is listed twice", () => {
  const names = listed()
  assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), [])
})

test("C2: nothing in the file looks like a real key, comments included", () => {
  assert.doesNotMatch(example(), /AIza[\w-]{10,}|sk-[A-Za-z0-9]{20,}/)
})

// ---------------------------------------------------------------- C3

// The repo as a stranger would have it, small enough to copy often: no pictures, no env files
// but the example. Committed, so tools that ask git for tracked files see it.
function copyOfRepo(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "eval55-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const files = git(ROOT, "ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0")
  for (const file of new Set([...files, ".env.example"])) {
    const name = basename(file)
    if (!file || /\.(png|jpe?g|webp)$/.test(file) || (name.startsWith(".env") && file !== ".env.example")) continue
    if (!existsSync(join(ROOT, file))) continue
    mkdirSync(dirname(join(dir, file)), { recursive: true })
    copyFileSync(join(ROOT, file), join(dir, file))
  }
  symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"))
  git(dir, "init", "-q")
  appendFileSync(join(dir, ".git", "info", "exclude"), "node_modules\n")
  commit(dir)
  return dir
}

function commit(dir: string) {
  git(dir, "add", "-A")
  git(dir, "commit", "-q", "--allow-empty", "-m", "t")
}

function put(dir: string, file: string, text: string) {
  mkdirSync(dirname(join(dir, file)), { recursive: true })
  appendFileSync(join(dir, file), `\n${text}\n`)
  commit(dir)
}

function runC3(dir: string) {
  assert.ok(existsSync(join(dir, C3_TEST)), `${C3_TEST} does not exist`)
  const result = spawnSync(process.execPath, [join("node_modules", "tsx", "dist", "cli.mjs"), "--test", C3_TEST], {
    cwd: dir, env: cleanEnv(), encoding: "utf8", timeout: 60_000,
  })
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` }
}

const passes = (dir: string, why: string) => {
  const { status, output } = runC3(dir)
  assert.equal(status, 0, `${why}\n${output}`)
}
const fails = (dir: string, why: string) => {
  const { status, output } = runC3(dir)
  assert.notEqual(status, 0, `${why}\n${output}`)
}

test("C3: passes on an untouched copy of the current code", (t) => {
  passes(copyOfRepo(t), "the current code must pass")
})

const UNLISTED: [string, string, string][] = [
  ["a new app file", "app/lib/evalProbe.ts", "export const probe = process.env.EVAL_UNLISTED"],
  ["a .tsx component", "app/components/EvalProbe.tsx", "export const Probe = () => <p>{process.env.EVAL_UNLISTED}</p>"],
  ["an existing script", "scripts/setup.mjs", "export const probe = process.env.EVAL_UNLISTED"],
  ["next.config.js", "next.config.js", "const probe = process.env.EVAL_UNLISTED"],
  ["playwright.config.ts", "playwright.config.ts", "export const probe = process.env.EVAL_UNLISTED"],
  ["bracket notation", "app/lib/evalProbe.ts", 'export const probe = process.env["EVAL_UNLISTED"]'],
  ["destructuring", "app/lib/evalProbe.ts", "export const { EVAL_UNLISTED } = process.env"],
]

for (const [label, file, code] of UNLISTED) {
  test(`C3: fails for an unlisted name read in ${label}`, (t) => {
    const dir = copyOfRepo(t)
    put(dir, file, code)
    fails(dir, `EVAL_UNLISTED in ${file} went unnoticed`)
  })
}

test("C3: a name that is only the start of a listed one still counts as unlisted", (t) => {
  const dir = copyOfRepo(t)
  put(dir, "app/lib/evalProbe.ts", "export const probe = process.env.GEMINI_API_KEY")
  fails(dir, "GEMINI_API_KEY is not GEMINI_API_KEY_1")
})

test("C3: a name mentioned only in a comment of .env.example is not listed", (t) => {
  const dir = copyOfRepo(t)
  appendFileSync(join(dir, ".env.example"), "\n# EVAL_UNLISTED=\n")
  put(dir, "app/lib/evalProbe.ts", "export const probe = process.env.EVAL_UNLISTED")
  fails(dir, "a commented-out line must not count")
})

test("C3: listing the new name in .env.example makes it pass again", (t) => {
  const dir = copyOfRepo(t)
  appendFileSync(join(dir, ".env.example"), "\n# Added by the eval\nEVAL_UNLISTED=\n")
  put(dir, "app/lib/evalProbe.ts", "export const probe = process.env.EVAL_UNLISTED")
  passes(dir, "a listed name must be accepted")
})

test("C3: reads under tests/, e2e/ and evals/ do not count", (t) => {
  const dir = copyOfRepo(t)
  for (const folder of ["tests", "e2e", "evals"]) {
    put(dir, `${folder}/evalProbe.ts`, "export const probe = process.env.EVAL_UNLISTED")
  }
  passes(dir, "test code is not \"the code\"")
})

for (const name of ["GEMINI_API_KEY_6", "NODE_ENV", "URL"]) {
  test(`C3: fails when ${name} is removed from .env.example`, (t) => {
    const dir = copyOfRepo(t)
    const file = join(dir, ".env.example")
    const before = readFileSync(file, "utf8")
    const after = before.replace(new RegExp(`^${name}=.*$`, "m"), "")
    assert.notEqual(after, before, `${name} was not listed to begin with`)
    writeFileSync(file, after)
    commit(dir)
    fails(dir, `${name} is still read by the code`)
  })
}

test("C3: fails when .env.example is missing altogether", (t) => {
  const dir = copyOfRepo(t)
  rmSync(join(dir, ".env.example"))
  commit(dir)
  fails(dir, "no example file at all")
})

// ---------------------------------------------------------------- C5

function setup(dir: string, script: string, args: string[], answers: string[]) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: dir, env: cleanEnv(), encoding: "utf8", timeout: 60_000,
    input: answers.map((answer) => `${answer}\n`).join(""),
  })
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`)
}

const PROFILE = ["Sam Sample", "Developer", "", "", "", ""]
const WRITTEN = "GEMINI_API_KEY_1=placeholder-key\n".length

test("C5: setup writes .env.local, replaces it on a second run, and never touches .env.example", (t) => {
  const before = readFileSync(EXAMPLE)
  const dir = copyOfRepo(t)
  const envLocal = join(dir, ".env.local")

  setup(dir, "scripts/setup.mjs", [], ["y", ...PROFILE, "placeholder-key"])
  assert.equal(statSync(envLocal).size, WRITTEN)
  assert.deepEqual(readFileSync(join(dir, ".env.example")), before)

  // Second run: keep content, replace the key file with a longer placeholder
  setup(dir, "scripts/setup.mjs", [], ["n", "y", "placeholder-key-two"])
  assert.equal(statSync(envLocal).size, WRITTEN + "-two".length)
  assert.deepEqual(readFileSync(join(dir, ".env.example")), before)
})

test("C5: a starter-content clone keeps .env.example, and the C3 test passes there", (t) => {
  const before = readFileSync(EXAMPLE)
  const dir = copyOfRepo(t)
  mkdirSync(join(dir, "public"), { recursive: true })
  setup(dir, "scripts/make-template.mjs", ["--yes"], [])
  assert.deepEqual(readFileSync(join(dir, ".env.example")), before)
  commit(dir)
  passes(dir, "the template clone must pass too")
})

// ---------------------------------------------------------------- C6

test("C6: the copied example, loaded as an env file, gives empty values and demo mode", async () => {
  const values = parseEnv(example())
  assert.deepEqual(Object.entries(values).filter(([, value]) => value !== ""), [])

  for (const name of KEYS) delete process.env[name]
  for (const name of KEYS) process.env[name] = values[name]
  const { hasApiKey } = await import("../app/lib/apiKeyManager")
  assert.equal(hasApiKey(), false)
})

test("C6: next.config.js still loads with every listed name set to an empty string", () => {
  const env = cleanEnv()
  for (const name of listed()) env[name] = ""
  const result = spawnSync(process.execPath, ["-e", 'require("./next.config.js")'], { cwd: ROOT, env, encoding: "utf8" })
  assert.equal(result.status, 0, result.stderr)
})
