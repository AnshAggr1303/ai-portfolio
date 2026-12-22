import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test, type TestContext } from "node:test"
import { refusal } from "../scripts/make-template.mjs"

// Only the guard is called, and only on a throwaway directory: the script itself deletes things
function scratch(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "template-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, "content"))
  writeFileSync(join(dir, "content", "profile.md"), "mine")
  writeFileSync(join(dir, "portfolio.config.ts"), "mine")
  return dir
}

// A repo with that work committed. The user's own hooks and signing are kept out of it.
function committed(t: TestContext) {
  const dir = scratch(t)
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.org", "-c", "commit.gpgsign=false",
        "-c", "core.hooksPath=/dev/null", ...args],
      { cwd: dir, stdio: "ignore" },
    )
  git("init")
  git("add", "-A")
  git("commit", "-m", "start")
  return dir
}

const actions = { GITHUB_ACTIONS: "true" }

test("make-template needs --yes anywhere but GitHub Actions, whatever CI says", (t) => {
  const root = committed(t)

  for (const env of [{}, { CI: "true" }, { CI: "false" }, { CI: "0" }, { GITHUB_ACTIONS: "false" }]) {
    assert.match(refusal({ root, env, argv: [] }) ?? "", /portfolio\.config\.ts.*--yes/, JSON.stringify(env))
  }
  assert.equal(refusal({ root, env: {}, argv: ["--yes"] }), null)
  assert.equal(refusal({ root, env: actions, argv: [] }), null)
})

test("make-template never runs over unsaved work", (t) => {
  for (const file of ["content/profile.md", "content/new.md", "portfolio.config.ts"]) {
    const root = committed(t)
    writeFileSync(join(root, file), "not committed")

    for (const options of [{ env: {}, argv: ["--yes"] }, { env: actions, argv: [] }]) {
      assert.ok(refusal({ root, ...options })?.includes(file), file)
    }
  }
})

test("the command itself stops at the guard and deletes nothing", (t) => {
  const root = scratch(t)
  cpSync(join(__dirname, "..", "scripts"), join(root, "scripts"), { recursive: true })
  symlinkSync(join(__dirname, "..", "node_modules"), join(root, "node_modules"))

  const env = { ...process.env, CI: "false", GITHUB_ACTIONS: "" }
  const run = spawnSync(process.execPath, [join(root, "scripts", "make-template.mjs")], { env, encoding: "utf8" })

  assert.equal(run.status, 1)
  assert.match(run.stderr, /--yes/)
  assert.ok(existsSync(join(root, "content", "profile.md")))
})

test("make-template does not run where git cannot vouch for the files", (t) => {
  assert.match(refusal({ root: scratch(t), env: {}, argv: ["--yes"] }) ?? "", /could not ask git/)
})
