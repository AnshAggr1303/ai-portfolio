// Correctness evals for issue #58 (evals/58/spec.md): C1 to C4.
// No real audit is run here: scores depend on the machine. The script is graded with made-up reports.
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test, type TestContext } from "node:test"
import { pathToFileURL } from "node:url"
import ts from "typescript"

const root = join(__dirname, "..")
const read = (path: string) => readFileSync(join(root, path), "utf8")
const SCRIPT = "scripts/lighthouse.mjs"

type Scores = Record<string, number>
type Report = { categories: Record<string, { id: string; score: number }> }
type Lighthouse = {
  BUDGETS: Record<string, Scores>
  failures: (path: string, report: Report) => string[]
}

// Loaded by URL so that the type check does not depend on the script existing
function load(): Promise<Lighthouse> {
  assert.ok(existsSync(join(root, SCRIPT)), `${SCRIPT} does not exist`)
  return import(pathToFileURL(join(root, SCRIPT)).href)
}

// Scores are given out of 100, as the budgets are. A Lighthouse report holds them as 0 to 1
const report = (scores: Scores): Report => ({
  categories: Object.fromEntries(Object.entries(scores).map(([id, score]) => [id, { id, score: score / 100 }])),
})

const HOME: Scores = { performance: 90, accessibility: 95, "best-practices": 95, seo: 95 }
const CHAT: Scores = { accessibility: 95, "best-practices": 95 }
// /chat is measured in full, but its performance and SEO have no budget
const CHAT_MEASURED: Scores = { ...CHAT, performance: 10, seo: 10 }

// The path "/" on its own, not a slash inside "/chat" or a file path
const HOME_PATH = /(?<![\w./-])\/(?![\w./-])/

function check(t: TestContext, home: Scores, chat: Scores) {
  assert.ok(existsSync(join(root, SCRIPT)), `${SCRIPT} does not exist`)
  const dir = mkdtempSync(join(tmpdir(), "lighthouse-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, "home.report.json"), JSON.stringify(report(home)))
  writeFileSync(join(dir, "chat.report.json"), JSON.stringify(report(chat)))
  // The timeout stops a script that ignores --check and starts building
  const run = spawnSync(process.execPath, [join(root, SCRIPT), "--check", dir], {
    cwd: root,
    encoding: "utf8",
    timeout: 30_000,
  })
  assert.equal(run.error, undefined, `--check did not finish: ${run.error?.message}`)
  return { status: run.status, output: `${run.stdout}${run.stderr}` }
}

// The script's code without comments, so that a word named only in a comment does not count
function code() {
  assert.ok(existsSync(join(root, SCRIPT)), `${SCRIPT} does not exist`)
  const source = ts.createSourceFile(SCRIPT, read(SCRIPT), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  return ts.createPrinter({ removeComments: true }).printFile(source)
}

test(`C1: npm run lighthouse runs ${SCRIPT}`, () => {
  assert.equal(JSON.parse(read("package.json")).scripts.lighthouse, `node ${SCRIPT}`)
  assert.ok(existsSync(join(root, SCRIPT)), `${SCRIPT} does not exist`)
})

test("C1: lighthouse is an exact-pinned dev dependency that matches package-lock.json", () => {
  const pkg = JSON.parse(read("package.json"))
  const version: string = pkg.devDependencies?.lighthouse ?? ""
  assert.match(version, /^\d+\.\d+\.\d+(-[\w.]+)?$/, `not an exact version: "${version}"`)
  assert.equal(pkg.dependencies?.lighthouse, undefined)

  const { packages } = JSON.parse(read("package-lock.json"))
  assert.equal(packages[""].devDependencies?.lighthouse, version)
  assert.equal(packages["node_modules/lighthouse"]?.version, version)
  assert.equal(packages["node_modules/lighthouse"]?.dev, true)
})

test("C1: the script builds, starts the server and stops it again", () => {
  const text = code()
  assert.match(text, /\bbuild\b/, "no build step")
  assert.match(text, /\bstart\b/, "no server start")
  assert.match(text, /\bkill\b|SIGTERM|SIGINT|SIGKILL/, "the server is never stopped")
})

test("C1: the script audits / and /chat as mobile and writes the reports to lighthouse/", () => {
  const text = code()
  assert.match(text, /["'`]\/["'`]/, "does not audit /")
  assert.match(text, /\/chat\b/, "does not audit /chat")
  assert.match(text, /["'`/]lighthouse["'`/]/, "no lighthouse/ output folder")
  assert.match(text, /home/, "no home.report.json")
  assert.match(text, /\.report\b|report\.json/, "no *.report.json files")
  // Mobile is Lighthouse's default, so it is enough that desktop is not asked for
  assert.doesNotMatch(text, /desktop/i)
})

test("C1: importing the script runs nothing", () => {
  assert.ok(existsSync(join(root, SCRIPT)), `${SCRIPT} does not exist`)
  const url = JSON.stringify(pathToFileURL(join(root, SCRIPT)).href)
  const run = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${url})`], {
    cwd: root,
    encoding: "utf8",
    timeout: 30_000,
  })
  assert.equal(run.error, undefined, `the import did not finish: ${run.error?.message}`)
  assert.equal(run.status, 0, run.stderr)
  assert.equal(run.stdout, "")
})

test("C2: a report in lighthouse/ is ignored by git", () => {
  for (const file of ["lighthouse/home.report.json", "lighthouse/chat.report.json"]) {
    const run = spawnSync("git", ["check-ignore", "-q", file], { cwd: root })
    assert.equal(run.status, 0, `${file} is not ignored`)
  }
})

test("C3: BUDGETS holds the budgets for / and /chat", async () => {
  const { BUDGETS } = await load()
  assert.deepEqual(BUDGETS, { "/": HOME, "/chat": CHAT })
})

test("C3: scores exactly on budget, or above it, have no failures", async () => {
  const { failures } = await load()
  const full = { performance: 100, accessibility: 100, "best-practices": 100, seo: 100 }
  assert.deepEqual(failures("/", report(HOME)), [])
  assert.deepEqual(failures("/", report(full)), [])
  assert.deepEqual(failures("/chat", report(CHAT_MEASURED)), [])
  assert.deepEqual(failures("/chat", report(full)), [])
})

for (const [path, budget] of [["/", HOME], ["/chat", CHAT]] as const) {
  for (const [category, minimum] of Object.entries(budget)) {
    test(`C3: ${path} with ${category} one point under gives one failure naming both`, async () => {
      const { failures } = await load()
      const found = failures(path, report({ ...budget, [category]: minimum - 1 }))
      assert.equal(found.length, 1, JSON.stringify(found))
      assert.ok(found[0].includes(path), found[0])
      assert.ok(found[0].includes(category), found[0])
    })
  }
}

test("C3: --check exits 0 when both reports are exactly on budget", (t) => {
  const { status, output } = check(t, HOME, CHAT_MEASURED)
  assert.equal(status, 0, output)
})

test("C3: --check exits non-zero and names / and performance", (t) => {
  const { status, output } = check(t, { ...HOME, performance: 89 }, CHAT)
  assert.notEqual(status, 0, output)
  assert.match(output, HOME_PATH)
  assert.match(output, /performance/)
})

test("C3: --check exits non-zero and names /chat and accessibility", (t) => {
  const { status, output } = check(t, HOME, { ...CHAT, accessibility: 94 })
  assert.notEqual(status, 0, output)
  assert.match(output, /\/chat\b/)
  assert.match(output, /accessibility/)
})

const HEADER = ["Page", "Performance", "Accessibility", "Best practices", "SEO"]
const COLUMNS = ["performance", "accessibility", "best-practices", "seo"]

// The table under the required header, as page -> the four score cells
function recorded() {
  assert.ok(existsSync(join(root, "docs/lighthouse.md")), "docs/lighthouse.md does not exist")
  const rows = read("docs/lighthouse.md")
    .split("\n")
    .map((line) => line.trim())
  const cells = (line: string) => line.replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim())
  const start = rows.findIndex((line) => line.startsWith("|") && cells(line).join("|") === HEADER.join("|"))
  assert.notEqual(start, -1, `no table with the header | ${HEADER.join(" | ")} |`)

  const table = new Map<string, string[]>()
  // Skip the header and the |---| line under it
  for (const line of rows.slice(start + 2)) {
    if (!line.startsWith("|")) break
    const [page, ...scores] = cells(line)
    table.set(page.replace(/`/g, ""), scores)
  }
  return table
}

for (const [path, budget] of [["/", HOME], ["/chat", CHAT]] as const) {
  test(`C4: docs/lighthouse.md records scores for ${path} that meet the budget`, () => {
    const row = recorded().get(path)
    assert.ok(row, `no row for ${path}`)
    assert.equal(row.length, COLUMNS.length)

    COLUMNS.forEach((category, index) => {
      const cell = row[index]
      const minimum = budget[category]
      if (minimum === undefined && cell === "-") return
      assert.match(cell, /^\d{1,3}$/, `${path} ${category}: "${cell}" is not a score`)
      assert.ok(Number(cell) <= 100, `${path} ${category}: ${cell} is over 100`)
      if (minimum !== undefined) assert.ok(Number(cell) >= minimum, `${path} ${category}: ${cell} < ${minimum}`)
    })
  })
}
