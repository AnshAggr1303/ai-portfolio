// Edge cases for issue #56. Every script that deletes runs as the copy inside a throwaway
// clone, never from this repo.
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import {
  appendFileSync, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  rmSync, statSync, symlinkSync, writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test, type TestContext } from "node:test"
import { pathToFileURL } from "node:url"
import { parse } from "yaml"

const repo = join(__dirname, "..")
const KEY = "placeholder-key"

// The user's own git config (global ignores, hooks, signing) must not change the result
const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" }
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.org", ...args], {
    cwd, env: gitEnv, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  })

// Tracked files plus the builder's not-yet-committed ones; never an env file
const files = git(repo, "ls-files", "-z", "--cached", "--others", "--exclude-standard")
  .split("\0")
  .filter((file) => file && !/(^|\/)\.env/.test(file) && existsSync(join(repo, file)))

const demoPublic = files.filter((f) => f.startsWith("public/") && !/^public\/(placeholder|me\/)/.test(f))
const placeholders = files.filter((f) => f.startsWith("public/placeholder"))
const originals = files.filter((f) => f.startsWith("assets/originals/"))
const evalFiles = files.filter((f) => /^(tests|e2e)\/eval-/.test(f))

const REQUIRED_TOOLING = [
  "KIT-README.md", "backlog", "scripts/overnight.sh", "scripts/create-issues.mjs",
  ".claude", "CLAUDE.md", "evals", "scripts/eval-lock.mjs",
]

function clone(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "eval56-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const file of files) {
    const target = join(dir, file)
    mkdirSync(dirname(target), { recursive: true })
    // Only the paths of the big pictures matter here, and the disk is small
    if (/^(assets|public|docs)\//.test(file)) writeFileSync(target, `stub ${file}`)
    else copyFileSync(join(repo, file), target)
  }
  symlinkSync(join(repo, "node_modules"), join(dir, "node_modules"))
  return dir
}

function committed(t: TestContext) {
  const dir = clone(t)
  git(dir, "init", "-q")
  // node_modules is a symlink here, which the "node_modules/" ignore line does not match
  appendFileSync(join(dir, ".git", "info", "exclude"), "node_modules\n")
  git(dir, "add", "-A")
  git(dir, "commit", "-qm", "start")
  return dir
}

function put(dir: string, file: string, text: string) {
  mkdirSync(dirname(join(dir, file)), { recursive: true })
  writeFileSync(join(dir, file), text)
}

// Every file and its hash. Env files are recorded by size only, so none is ever read.
function snapshot(dir: string, under = ""): Record<string, string> {
  const result: Record<string, string> = {}
  for (const name of readdirSync(join(dir, under))) {
    if (name === "node_modules" || name === ".git") continue
    const path = under ? `${under}/${name}` : name
    const full = join(dir, path)
    if (lstatSync(full).isDirectory()) Object.assign(result, snapshot(dir, path))
    else if (name.startsWith(".env")) result[path] = `size ${statSync(full).size}`
    else result[path] = createHash("sha1").update(readFileSync(full)).digest("hex")
  }
  return result
}

const ownerFiles = (dir: string) =>
  Object.fromEntries(Object.entries(snapshot(dir)).filter(([path]) => /^(assets|public)\//.test(path)))

function node(dir: string, script: string, args: string[] = [], input = "", cwd = dir) {
  const run = spawnSync(process.execPath, [join(dir, "scripts", script), ...args], {
    cwd, env: { ...gitEnv, GITHUB_ACTIONS: "" }, input, encoding: "utf8", timeout: 60_000,
  })
  return { status: run.status, output: `${run.stdout}${run.stderr}` }
}

const profile = ["Sam Sample", "Developer", "", "github.com/sam", "", ""]
// Replace content, the profile, the key, then the tooling question
const fresh = (tooling: string) => ["y", ...profile, KEY, tooling]

function setup(dir: string, answers: string[]) {
  const run = node(dir, "setup.mjs", [], answers.map((a) => `${a}\n`).join(""))
  assert.equal(run.status, 0, run.output)
  return run.output
}

async function lists(): Promise<{ OWNER_PATHS: string[]; TOOLING_PATHS: string[] }> {
  const path = join(repo, "scripts", "owner-files.mjs")
  assert.ok(existsSync(path), "scripts/owner-files.mjs does not exist")
  return import(pathToFileURL(path).href)
}

const covers = (entries: string[], file: string) => entries.some((e) => file === e || file.startsWith(`${e}/`))

function assertDemoGone(dir: string) {
  assert.deepEqual([...demoPublic, ...originals].filter((f) => existsSync(join(dir, f))), [])
  assert.ok(!existsSync(join(dir, "assets", "originals")), "assets/originals/ is still there")
}

function assertToolingGone(dir: string) {
  assert.deepEqual([...REQUIRED_TOOLING, ...evalFiles].filter((f) => existsSync(join(dir, f))), [])
}

// ---- C2 ----

test("C2: the path lists are plain repo-relative paths that never reach a placeholder, public/me or the app", async () => {
  const { OWNER_PATHS, TOOLING_PATHS } = await lists()
  for (const entry of [...OWNER_PATHS, ...TOOLING_PATHS]) {
    assert.ok(entry && !/^(\/|\.\/)|\.\.|[*?]|\/$/.test(entry), `bad entry: ${JSON.stringify(entry)}`)
  }
  const keep = [
    ...placeholders, "public/me/logo.svg", "package.json", "README.md", "portfolio.config.ts",
    "scripts/setup.mjs", "scripts/owner-files.mjs", "scripts/check-template.mjs", "scripts/make-template.mjs",
    "tests/setup.test.ts", "e2e/smoke.spec.ts", "examples/starter-content/content/profile.md",
  ]
  for (const file of keep) assert.ok(!covers([...OWNER_PATHS, ...TOOLING_PATHS], file), `${file} would be deleted`)
  assert.deepEqual(demoPublic.filter((f) => !covers(OWNER_PATHS, f)), [], "public files missing from OWNER_PATHS")
  assert.deepEqual(originals.filter((f) => !covers(OWNER_PATHS, f)), [])
  assert.deepEqual([...REQUIRED_TOOLING, ...evalFiles].filter((f) => !covers(TOOLING_PATHS, f)), [])
})

test("C2: setup removes nested demo files and leaves every placeholder byte for byte", (t) => {
  const dir = clone(t)
  const before = snapshot(dir)
  setup(dir, fresh(""))

  assertDemoGone(dir)
  const after = snapshot(dir)
  assert.ok(placeholders.length > 0)
  for (const file of placeholders) assert.equal(after[file], before[file], file)
  assert.ok(readdirSync(join(dir, "public", "me")).length > 0)
})

test("C2: setup copes with a clone where some demo files and tooling are already deleted", (t) => {
  const dir = clone(t)
  for (const path of ["assets", "public/brand", "public/profile.webp", "KIT-README.md", "backlog", ".claude"]) {
    rmSync(join(dir, path), { recursive: true, force: true })
  }
  setup(dir, fresh(""))

  assertDemoGone(dir)
  assertToolingGone(dir)
})

// ---- C4 ----

for (const answer of ["", "y", "Y", "yes", "  y  ", "   "]) {
  test(`C4: tooling answer ${JSON.stringify(answer)} removes the tooling and the owner pictures`, (t) => {
    const dir = clone(t)
    setup(dir, fresh(answer))

    assertToolingGone(dir)
    assertDemoGone(dir)
    for (const file of ["scripts/setup.mjs", "tests/setup.test.ts", "e2e/smoke.spec.ts", "package.json"]) {
      assert.ok(existsSync(join(dir, file)), `${file} was deleted`)
    }
  })
}

for (const answer of ["n", "N", "no", "  n  "]) {
  test(`C4: tooling answer ${JSON.stringify(answer)} keeps all tooling but still removes owner pictures`, async (t) => {
    const dir = clone(t)
    const before = snapshot(dir)
    setup(dir, fresh(answer))

    const after = snapshot(dir)
    for (const file of [...files.filter((f) => covers(REQUIRED_TOOLING, f)), ...evalFiles]) {
      assert.equal(after[file], before[file], file)
    }
    for (const entry of (await lists()).TOOLING_PATHS) {
      if (existsSync(join(repo, entry))) assert.ok(existsSync(join(dir, entry)), `${entry} was deleted`)
    }
    assertDemoGone(dir)
  })
}

test("C4: the tooling question comes after the key question and every TOOLING_PATHS entry goes", async (t) => {
  const dir = clone(t)
  const output = setup(dir, fresh(""))

  const at = output.search(/tooling/i)
  assert.ok(at >= 0, "no question mentions tooling")
  assert.ok(at > output.indexOf("Gemini API key"), "the tooling question must be last")
  assert.deepEqual((await lists()).TOOLING_PATHS.filter((p) => existsSync(join(dir, p))), [])
  assert.ok(!output.includes(KEY))
})

// ---- C5 ----

const full = fresh("y")
for (let given = 0; given < full.length; given++) {
  test(`C5: quitting after ${given} of ${full.length} answers changes nothing`, (t) => {
    const dir = clone(t)
    const before = snapshot(dir)
    const run = node(dir, "setup.mjs", [], full.slice(0, given).map((a) => `${a}\n`).join(""))

    assert.notEqual(run.status, 0, run.output)
    assert.deepEqual(snapshot(dir), before)
  })
}

test("C5: quitting at the tooling question after keeping content and .env.local changes nothing", (t) => {
  const dir = clone(t)
  writeFileSync(join(dir, ".env.local"), "untouched")
  const before = snapshot(dir)
  const run = node(dir, "setup.mjs", [], "n\nn\n")

  assert.notEqual(run.status, 0, "it should still be waiting for the tooling answer")
  assert.deepEqual(snapshot(dir), before)
})

for (const answer of ["", "n"]) {
  test(`C5: declining to replace content removes no owner file (tooling answer ${JSON.stringify(answer)})`, (t) => {
    const dir = clone(t)
    const before = ownerFiles(dir)
    const profileBefore = snapshot(dir)["content/profile.md"]
    setup(dir, ["n", KEY, answer])

    assert.deepEqual(ownerFiles(dir), before)
    assert.equal(snapshot(dir)["content/profile.md"], profileBefore)
    if (answer === "") assertToolingGone(dir)
  })
}

const mine = [
  "public/profile.webp", "public/brand/logo-black.webp", "public/study-buddy-main.webp",
  "public/Ansh_Agrawal_CV_P.pdf", "public/my holiday 🏔.png", "public/photos/me.jpg",
]

for (const replace of ["y", "n", ""]) {
  test(`C5: a second run keeps the user's own files in public/ (replace content: ${JSON.stringify(replace)})`, (t) => {
    const dir = clone(t)
    setup(dir, fresh("n"))
    for (const file of mine) put(dir, file, `mine ${file}`)

    // .env.local exists now, so the key question is replaced by "Replace it?"
    setup(dir, [replace, ...(replace === "y" ? profile : []), "n", "n"])

    for (const file of mine) {
      assert.ok(existsSync(join(dir, file)), `${file} was deleted`)
      assert.equal(readFileSync(join(dir, file), "utf8"), `mine ${file}`)
    }
  })
}

test("C5: a second run after the tooling is gone still works and keeps the user's pictures", (t) => {
  const dir = clone(t)
  setup(dir, fresh("y"))
  for (const file of mine) put(dir, file, `mine ${file}`)
  setup(dir, ["y", ...profile, "n", ""])

  for (const file of mine) assert.ok(existsSync(join(dir, file)), `${file} was deleted`)
})

// ---- C7 ----

function template(t: TestContext) {
  const dir = committed(t)
  const made = node(dir, "make-template.mjs", ["--yes"])
  assert.equal(made.status, 0, made.output)
  assert.ok(existsSync(join(dir, "scripts", "check-template.mjs")), "scripts/check-template.mjs is missing")
  return dir
}

test("C7: the check passes on a fresh template from any working directory and changes nothing", (t) => {
  const dir = template(t)
  const before = snapshot(dir)

  // Run from this repo, which is full of owner files: the script must judge its own repo
  const run = node(dir, "check-template.mjs", [], "", repo)

  assert.equal(run.status, 0, run.output)
  assert.deepEqual(snapshot(dir), before)
})

test("C7: the check fails and names each owner or tooling file that comes back", (t) => {
  const dir = template(t)
  const strays = [
    "public/profile.webp", "public/brand/logo-white.webp", "public/Ansh_Agrawal_CV_P.pdf",
    "assets/originals/profile.png", "KIT-README.md", "CLAUDE.md", "backlog/issues.json",
    "scripts/overnight.sh", "scripts/create-issues.mjs", "scripts/eval-lock.mjs", ".claude/settings.json",
    "evals/README.md", "tests/eval-54-edge.test.ts", "e2e/eval-54.spec.ts",
  ]
  for (const file of strays) {
    // The outermost part that is new, so that no empty folder is left behind
    const added = file
      .split("/")
      .map((_, i, parts) => parts.slice(0, i + 1).join("/"))
      .find((path) => !existsSync(join(dir, path)))
    assert.ok(added, `${file} is still in the fresh template`)
    put(dir, file, "")

    const run = node(dir, "check-template.mjs")

    assert.notEqual(run.status, 0, `${file} was not noticed`)
    // Naming the listed folder that holds it is as useful as naming the file
    const names = file.split("/").map((_, i, parts) => parts.slice(0, i + 1).join("/"))
    assert.ok(
      names.some((name) => name !== "public" && name !== "scripts" && name !== "tests" && name !== "e2e" && run.output.includes(name)),
      `${file} not named in: ${run.output}`,
    )
    rmSync(join(dir, added), { recursive: true, force: true })
  }
  assert.equal(node(dir, "check-template.mjs").status, 0, "clean again after the strays are removed")
})

test("C7: the check fails on a clone that was never set up", (t) => {
  const dir = clone(t)
  assert.ok(existsSync(join(dir, "scripts", "check-template.mjs")), "scripts/check-template.mjs is missing")
  const run = node(dir, "check-template.mjs")

  assert.notEqual(run.status, 0)
  assert.match(run.output, /public|assets|KIT-README|backlog|CLAUDE|evals|\.claude|overnight|eval-/)
})

test("C7: the CI step cannot be skipped or allowed to fail", () => {
  const { jobs } = parse(readFileSync(join(repo, ".github", "workflows", "ci.yml"), "utf8"))
  const job = jobs.template
  assert.ok(!job["continue-on-error"], "the template job may not fail quietly")
  const steps: { run?: string; if?: string; "continue-on-error"?: unknown }[] = job.steps
  const make = steps.findIndex((s) => s.run?.includes("scripts/make-template.mjs"))
  const check = steps.findIndex((s) => s.run?.includes("scripts/check-template.mjs"))

  assert.ok(check >= 0, "no step runs check-template.mjs")
  assert.ok(check > make || (check === make && steps[check].run!.indexOf("check-template") > steps[check].run!.indexOf("make-template")))
  assert.equal(steps[check].if, undefined)
  assert.ok(!steps[check]["continue-on-error"])
  assert.doesNotMatch(steps[check].run!, /\|\||;\s*(true|exit 0)|set \+e/)
})

// ---- C8 ----

function assertRefuses(dir: string, file: string) {
  const before = snapshot(dir)
  const run = node(dir, "make-template.mjs", ["--yes"])

  assert.equal(run.status, 1, `${file}: ${run.output}`)
  // git names an untracked folder or a path with spaces in its own way; the file name is enough
  assert.ok(run.output.includes(file), `${file} not named in: ${run.output}`)
  assert.deepEqual(snapshot(dir), before, `${file}: something was changed`)
}

function restore(dir: string) {
  git(dir, "reset", "-q", "--hard")
  git(dir, "clean", "-qfd")
}

test("C8: an edit to any one tooling file stops make-template before it deletes anything", (t) => {
  const dir = committed(t)
  const edited = [
    "KIT-README.md", "CLAUDE.md", "backlog/issues.json", "scripts/overnight.sh", "scripts/create-issues.mjs",
    "scripts/eval-lock.mjs", ".claude/settings.json", "evals/README.md", "tests/eval-54-edge.test.ts",
    "e2e/eval-54.spec.ts",
  ]
  for (const file of edited) {
    appendFileSync(join(dir, file), "\nnot committed\n")
    assertRefuses(dir, file)
    restore(dir)
  }
})

test("C8: an untracked or only staged file among the tooling stops make-template", (t) => {
  const dir = committed(t)
  for (const file of ["backlog/my-notes.md", ".claude/agents/mine.md", "evals/99/spec.md"]) {
    put(dir, file, "mine")
    assertRefuses(dir, file)
    git(dir, "add", file)
    assertRefuses(dir, file)
    restore(dir)
  }
})

test("C8: every entry in TOOLING_PATHS is guarded", async (t) => {
  const { TOOLING_PATHS } = await lists()
  const dir = committed(t)
  for (const entry of TOOLING_PATHS) {
    if (!existsSync(join(dir, entry))) continue
    const file = statSync(join(dir, entry)).isDirectory()
      ? files.find((f) => f.startsWith(`${entry}/`))
      : entry
    if (!file) continue
    appendFileSync(join(dir, file), "\nnot committed\n")
    assertRefuses(dir, file)
    restore(dir)
  }
})
