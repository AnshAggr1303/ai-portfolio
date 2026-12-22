// Correctness evals for issue #56 (evals/56/spec.md).
// Setup and make-template delete files, so they only ever run from a throwaway copy of the repo,
// through that copy's own scripts. Nothing here reads a .env file.
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import {
  appendFileSync, constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync,
  readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { test, type TestContext } from "node:test"
import { pathToFileURL } from "node:url"
import { parse } from "yaml"
import { loadContent } from "../scripts/load-content.mjs"

const root = join(__dirname, "..")

// Tracked files plus not-yet-committed ones; ignored files (.env*, node_modules, .next) stay out
const repoFiles = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
  cwd: root,
  encoding: "utf8",
})
  .split("\0")
  .filter((path) => path && !basename(path).startsWith(".env") && existsSync(join(root, path)))

const isPlaceholder = (path: string) => /^public\/placeholder[^/]*$/.test(path)
const ownerFiles = repoFiles.filter(
  (path) => path.startsWith("assets/originals/") || (path.startsWith("public/") && !isPlaceholder(path)),
)
const placeholders = repoFiles.filter(isPlaceholder)

// The tooling the spec says TOOLING_PATHS must cover at least
const NAMED_TOOLING = [
  "KIT-README.md", "backlog", "scripts/overnight.sh", "scripts/create-issues.mjs", ".claude",
  "CLAUDE.md", "evals", "scripts/eval-lock.mjs",
]
const toolingFiles = repoFiles.filter(
  (path) =>
    NAMED_TOOLING.some((entry) => path === entry || path.startsWith(`${entry}/`)) ||
    /^(tests|e2e)\/eval-/.test(path),
)

// A fresh clone: the files, one commit, and the installed packages linked in
function freshClone(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "eval56-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const path of repoFiles) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    if (lstatSync(join(root, path)).isFile()) {
      copyFileSync(join(root, path), join(dir, path), constants.COPYFILE_FICLONE)
    }
  }
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.org", "-c", "commit.gpgsign=false",
        "-c", "core.hooksPath=/dev/null", ...args],
      { cwd: dir, stdio: "ignore" },
    )
  git("init")
  git("add", "-A", "-f")
  git("commit", "-m", "start")
  appendFileSync(join(dir, ".git", "info", "exclude"), "\nnode_modules\n")
  symlinkSync(join(root, "node_modules"), join(dir, "node_modules"))
  return dir
}

function node(dir: string, script: string, args: string[] = [], input = "") {
  const run = spawnSync(process.execPath, [join(dir, "scripts", script), ...args], {
    cwd: dir,
    input,
    encoding: "utf8",
    timeout: 60_000,
  })
  return { status: run.status, output: `${run.stdout}${run.stderr}` }
}

// Replace content, name, role, email, three links, key, then the tooling question
function setup(dir: string, tooling: string) {
  const answers = ["y", "Sam Sample", "Developer", "", "github.com/sam", "", "", "placeholder-key", tooling]
  const run = node(dir, "setup.mjs", [], answers.map((answer) => `${answer}\n`).join(""))
  assert.equal(run.status, 0, run.output)
  return run.output
}

const present = (dir: string, paths: string[]) => paths.filter((path) => existsSync(join(dir, path)))
const missing = (dir: string, paths: string[]) => paths.filter((path) => !existsSync(join(dir, path)))

const covers = (entries: string[], path: string) =>
  entries.some((entry) => path === entry || path.startsWith(`${entry.replace(/\/$/, "")}/`))

// Imported inside the tests, so a missing module fails those tests and not the whole file
const ownerModule = () => import(pathToFileURL(join(root, "scripts", "owner-files.mjs")).href)

function filesUnder(dir: string, folder: string): string[] {
  return readdirSync(join(dir, folder), { withFileTypes: true }).flatMap((entry) => {
    const path = `${folder}/${entry.name}`
    return entry.isDirectory() ? filesUnder(dir, path) : [path]
  })
}

test("C1: test-intent-analyzer.ts is gone from the repo root", () => {
  assert.equal(existsSync(join(root, "test-intent-analyzer.ts")), false)
})

test("C2: OWNER_PATHS covers the original pictures and every non-placeholder file in public/", async () => {
  const { OWNER_PATHS } = await ownerModule()
  assert.ok(covers(OWNER_PATHS, "assets/originals") || covers(OWNER_PATHS, "assets"))
  assert.deepEqual(ownerFiles.filter((path) => path.startsWith("public/") && !covers(OWNER_PATHS, path)), [])
})

test("C2: setup on a fresh clone removes the owner's files and keeps placeholders and public/me", (t) => {
  assert.ok(ownerFiles.length > 0 && placeholders.length > 0)
  const dir = freshClone(t)
  setup(dir, "")

  assert.equal(existsSync(join(dir, "assets", "originals")), false, "assets/originals")
  assert.deepEqual(present(dir, ownerFiles), [])
  assert.deepEqual(missing(dir, placeholders), [])
  for (const path of placeholders) {
    assert.ok(readFileSync(join(dir, path)).equals(readFileSync(join(root, path))), path)
  }
  assert.deepEqual(
    readdirSync(join(dir, "public", "me")).sort(),
    readdirSync(join(root, "examples", "starter-content", "public-me")).sort(),
  )
  assert.deepEqual(
    readdirSync(join(dir, "public")).filter((name) => name !== "me" && !name.startsWith("placeholder")),
    [],
  )
})

test("C3: after setup the content loads and nothing refers to a missing or removed file", (t) => {
  const dir = freshClone(t)
  setup(dir, "")

  const { content } = loadContent(join(dir, "content"))
  assert.equal(content.profile.name, "Sam Sample")

  const config = readFileSync(join(dir, "portfolio.config.ts"), "utf8")
  const sources = [config, ...filesUnder(dir, "content").map((path) => readFileSync(join(dir, path), "utf8"))]
  const text = sources.join("\n")

  // Site-local file paths only: a slash that is part of a web address is preceded by a host or "/"
  const local = /(?<![\w./:-])\/[\w./-]+\.(?:png|jpe?g|webp|svg|gif|pdf|mp4|webm|ico)\b/g
  assert.ok(config.match(local)?.length, "the config should point at a logo")
  const dangling = (text.match(local) ?? []).filter((path) => !existsSync(join(dir, "public", path)))
  assert.deepEqual(dangling, [])

  const removed = ownerFiles.filter((path) => path.startsWith("public/"))
  assert.deepEqual(removed.filter((path) => text.includes(`"${path.slice("public".length)}"`)), [])
  assert.doesNotMatch(text, /assets\/originals/)
})

test("C4: TOOLING_PATHS covers every piece of agent tooling in the repo", async () => {
  const { TOOLING_PATHS } = await ownerModule()
  assert.deepEqual(NAMED_TOOLING.filter((path) => !covers(TOOLING_PATHS, path)), [])
  assert.deepEqual(toolingFiles.filter((path) => !covers(TOOLING_PATHS, path)), [])
})

for (const [label, answer] of [["Enter", ""], ['"y"', "y"]]) {
  test(`C4: answering the tooling question with ${label} removes the tooling and owner pictures`, async (t) => {
    const dir = freshClone(t)
    const shown = setup(dir, answer)

    assert.match(shown, /tooling/i)
    assert.ok(shown.search(/tooling/i) > shown.search(/Gemini API key/), "tooling is asked after the key")
    assert.deepEqual(present(dir, toolingFiles), [])
    assert.deepEqual(present(dir, ownerFiles), [])
    const { TOOLING_PATHS } = await ownerModule()
    assert.deepEqual(present(dir, TOOLING_PATHS), [])
  })
}

test('C4: answering "n" keeps all the tooling and still removes the owner pictures', async (t) => {
  const dir = freshClone(t)
  const { TOOLING_PATHS } = await ownerModule()
  const before = present(dir, TOOLING_PATHS)
  const shown = setup(dir, "n")

  assert.match(shown, /tooling/i)
  assert.deepEqual(missing(dir, before), [])
  assert.deepEqual(missing(dir, toolingFiles), [])
  assert.deepEqual(present(dir, ownerFiles), [])
})

test("C6: the tooling stays in this repo", () => {
  assert.deepEqual(
    missing(root, ["KIT-README.md", "backlog", "scripts/overnight.sh", "scripts/create-issues.mjs"]),
    [],
  )
})

test('C6: README.md has a "How this was built" section listing the tooling', () => {
  const readme = readFileSync(join(root, "README.md"), "utf8")
  const heading = /^(#{2,3}) How this was built\s*$/m.exec(readme)
  assert.ok(heading, 'no "How this was built" heading')

  const rest = readme.slice(heading.index + heading[0].length)
  const end = rest.search(new RegExp(`^#{1,${heading[1].length}} `, "m"))
  const section = end === -1 ? rest : rest.slice(0, end)
  for (const name of ["KIT-README.md", "backlog/", "scripts/overnight.sh", "scripts/create-issues.mjs"]) {
    assert.ok(section.includes(name), name)
  }
})

test("C7: the CI template job runs check-template after make-template and cannot skip it", () => {
  const job = parse(readFileSync(join(root, ".github", "workflows", "ci.yml"), "utf8")).jobs.template
  const steps: { run?: string; if?: unknown; "continue-on-error"?: unknown }[] = job.steps
  const make = steps.findIndex((step) => step.run?.includes("scripts/make-template.mjs"))
  const check = steps.findIndex((step) => step.run?.includes("scripts/check-template.mjs"))

  assert.ok(make >= 0, "make-template step")
  assert.ok(check >= 0, "check-template step")
  // Both in one multi-line step is fine as long as the order holds
  const script = steps.map((step) => step.run ?? "").join("\n")
  assert.ok(script.indexOf("scripts/check-template.mjs") > script.indexOf("scripts/make-template.mjs"))

  for (const item of [job, steps[make], steps[check]]) {
    assert.equal(item.if, undefined)
    assert.ok(!item["continue-on-error"])
  }
  assert.doesNotMatch(steps[check].run!, /\|\||set \+e/)
})

test("C7: check-template exits 0 on a freshly made template", (t) => {
  const dir = freshClone(t)
  const made = node(dir, "make-template.mjs", ["--yes"])
  assert.equal(made.status, 0, made.output)

  const checked = node(dir, "check-template.mjs")
  assert.equal(checked.status, 0, checked.output)
})

test("C7: check-template fails and names an owner or tooling file that is present", (t) => {
  const dir = freshClone(t)
  setup(dir, "")
  const clean = node(dir, "check-template.mjs")
  assert.equal(clean.status, 0, clean.output)

  for (const path of ["public/profile.webp", "KIT-README.md"]) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), "left behind")
    const checked = node(dir, "check-template.mjs")
    assert.ok(checked.status !== 0 && checked.status !== null, `${path}: ${checked.output}`)
    assert.ok(checked.output.includes(path), `${path} is not named: ${checked.output}`)
    rmSync(join(dir, path))
  }
})
