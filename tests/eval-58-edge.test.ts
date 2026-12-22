import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { after, test } from "node:test"
import { pathToFileURL } from "node:url"

// Logic edges for #58. No real audit is ever run: reports are made up.

const root = path.resolve(__dirname, "..")
const script = path.join(root, "scripts/lighthouse.mjs")

const scratch = mkdtempSync(path.join(tmpdir(), "eval58-"))
after(() => rmSync(scratch, { recursive: true, force: true }))

const BUDGETS: Record<string, Record<string, number>> = {
  "/": { performance: 90, accessibility: 95, "best-practices": 95, seo: 95 },
  "/chat": { accessibility: 95, "best-practices": 95 },
}
const PAGES = ["/", "/chat"]
const CATEGORIES = ["performance", "accessibility", "best-practices", "seo"]

type Scores = Record<string, number | null | undefined>
type Report = { categories?: Record<string, { score?: number | null }> }

// Every category exactly on its budget, unbudgeted ones at rock bottom
const onBudget = (page: string): Scores =>
  Object.fromEntries(CATEGORIES.map((id) => [id, (BUDGETS[page][id] ?? 0) / 100]))

const report = (scores: Scores): Report => ({
  categories: Object.fromEntries(Object.entries(scores).map(([id, score]) => [id, { score }])),
})

async function failures(page: string, input: Report): Promise<string[]> {
  const loaded = (await import(pathToFileURL(script).href)) as {
    failures: (page: string, report: Report) => string[]
  }
  return loaded.failures(page, input)
}

/* ---------- failures() ---------- */

for (const page of PAGES) {
  test(`C3: ${page} passes at exactly its budgets and at full marks`, async () => {
    assert.deepEqual(await failures(page, report(onBudget(page))), [])
    assert.deepEqual(await failures(page, report(Object.fromEntries(CATEGORIES.map((id) => [id, 1])))), [])
  })

  test(`C3: ${page} fails a point under budget, on a null score and on a missing score`, async () => {
    for (const [id, budget] of Object.entries(BUDGETS[page])) {
      const under = report({ ...onBudget(page), [id]: (budget - 1) / 100 })
      const nulled = report({ ...onBudget(page), [id]: null })
      const scoreless = report({ ...onBudget(page), [id]: undefined })
      const gone = report(onBudget(page))
      delete gone.categories![id]

      for (const [what, input] of Object.entries({ under, nulled, scoreless, gone })) {
        const found = await failures(page, input)
        assert.equal(found.length, 1, `${page} ${id} ${what}: ${JSON.stringify(found)}`)
        assert.ok(found[0].includes(page) && found[0].includes(id), found[0])
      }
    }
  })

  test(`C3: ${page} reports every budgeted category of an empty report`, async () => {
    for (const empty of [{}, { categories: {} }] as Report[]) {
      const found = await failures(page, empty)
      assert.equal(found.length, Object.keys(BUDGETS[page]).length, JSON.stringify(found))
      for (const id of Object.keys(BUDGETS[page])) {
        assert.ok(found.some((line) => line.includes(page) && line.includes(id)), `${id} not named`)
      }
    }
  })
}

test("C3: /chat ignores performance and SEO even when null or absent", async () => {
  const { accessibility, "best-practices": practices } = onBudget("/chat")
  for (const extra of [{ performance: null, seo: null }, { performance: 0, seo: 0 }, {}]) {
    const input = report({ accessibility, "best-practices": practices, ...extra })
    assert.deepEqual(await failures("/chat", input), [])
  }
})

/* ---------- --check ---------- */

let dirs = 0

// A folder of reports; a string is written as it stands, undefined leaves the file out
function reports(home: Report | string | undefined, chat: Report | string | undefined, name = `run-${dirs++}`) {
  const dir = path.join(scratch, name)
  mkdirSync(dir, { recursive: true })
  for (const [file, content] of [["home.report.json", home], ["chat.report.json", chat]] as const) {
    if (content === undefined) continue
    writeFileSync(path.join(dir, file), typeof content === "string" ? content : JSON.stringify(content))
  }
  return dir
}

// PATH is empty, so a script that tried to build or start anything through npm could not succeed
function check(dir: string, cwd = root) {
  assert.ok(existsSync(script), "scripts/lighthouse.mjs is missing")
  const run = spawnSync(process.execPath, [script, "--check", dir], {
    cwd,
    env: { PATH: "", NODE_ENV: "test" },
    encoding: "utf8",
    timeout: 20_000,
  })
  assert.equal(run.signal, null, "--check did not finish: it must not build or start anything")
  return { status: run.status, output: `${run.stdout}\n${run.stderr}` }
}

const good = () => [report(onBudget("/")), report(onBudget("/chat"))] as const
const namesHome = /(^|[\s"'`([])\/($|[\s"'`)\]:,])/m

test("C3: --check exits 0 at exactly the budgets and leaves the folder as it found it", () => {
  const dir = reports(...good())
  const before = readdirSync(dir).sort()
  const { status, output } = check(dir)
  assert.equal(status, 0, output)
  assert.deepEqual(readdirSync(dir).sort(), before)
})

test("C3: --check takes a relative folder with spaces and non-ASCII characters", () => {
  reports(...good(), "my reports é ✓")
  const { status, output } = check("my reports é ✓", scratch)
  assert.equal(status, 0, output)
})

test("C3: --check names both pages and each category when both fail", () => {
  const dir = reports(
    report({ ...onBudget("/"), seo: 0.94 }),
    report({ ...onBudget("/chat"), "best-practices": null }),
  )
  const { status, output } = check(dir)
  assert.notEqual(status, 0)
  assert.match(output, namesHome)
  assert.ok(output.includes("seo"), output)
  assert.ok(output.includes("/chat") && output.includes("best-practices"), output)
})

test("C3: --check fails when a report is missing or unreadable", () => {
  const [home, chat] = good()
  assert.equal(check(reports(home, chat)).status, 0, "a good pair must pass, or the failures below mean nothing")

  const bad = {
    "no home report": reports(undefined, chat),
    "no chat report": reports(home, undefined),
    "no reports": reports(undefined, undefined),
    "no folder": path.join(scratch, "does-not-exist"),
    "empty home file": reports("", chat),
    "truncated chat file": reports(home, JSON.stringify(chat).slice(0, 20)),
    "HTML instead of JSON": reports("<!doctype html><title>500</title>", chat),
    "JSON null": reports(home, "null"),
    "a run that errored": reports({ categories: {} }, chat),
  }
  for (const [what, dir] of Object.entries(bad)) assert.notEqual(check(dir).status, 0, what)
})

test("C3: importing the module runs nothing", () => {
  assert.ok(existsSync(script), "scripts/lighthouse.mjs is missing")
  const importer = path.join(scratch, "importer.mjs")
  writeFileSync(importer, `await import(${JSON.stringify(pathToFileURL(script).href)})\nconsole.log("imported")\n`)
  const run = spawnSync(process.execPath, [importer], {
    cwd: scratch,
    env: { PATH: "", NODE_ENV: "test" },
    encoding: "utf8",
    timeout: 20_000,
  })
  assert.equal(run.status, 0, run.stderr)
  assert.equal(run.stdout, "imported\n")
  assert.equal(run.stderr, "")
})

/* ---------- the record ---------- */

test("C4: docs/lighthouse.md has one row per page with every budgeted score measured and met", () => {
  const lines = readFileSync(path.join(root, "docs/lighthouse.md"), "utf8").split(/\r?\n/)
  const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim())
  const header = lines.findIndex(
    (line) => cells(line).join("|") === "Page|Performance|Accessibility|Best practices|SEO",
  )
  assert.notEqual(header, -1, "table header row not found")

  const rows: string[][] = []
  // Skip the |---| line, then read until the table ends
  for (let i = header + 2; lines[i]?.trim().startsWith("|"); i++) rows.push(cells(lines[i]))

  for (const page of PAGES) {
    const matching = rows.filter((row) => row[0].replace(/`/g, "") === page)
    assert.equal(matching.length, 1, `expected one row for ${page}`)
    const [, ...scores] = matching[0]
    assert.equal(scores.length, CATEGORIES.length, `${page}: wrong number of cells`)
    CATEGORIES.forEach((id, i) => {
      const budget = BUDGETS[page][id]
      if (budget === undefined && scores[i] === "-") return
      assert.match(scores[i], /^\d{1,3}$/, `${page} ${id}: "${scores[i]}" is not a score`)
      assert.ok(Number(scores[i]) <= 100, `${page} ${id}: ${scores[i]} is over 100`)
      if (budget !== undefined) assert.ok(Number(scores[i]) >= budget, `${page} ${id}: ${scores[i]} < ${budget}`)
    })
  }
})

/* ---------- no gaming ---------- */

// Everything that decides what a visitor is sent; comments may mention the tool
function servedSources(entry: string): string[] {
  const full = path.join(root, entry)
  if (!existsSync(full)) return []
  if (/\.([cm]?[jt]sx?|toml|json|html)$/.test(entry)) return [entry]
  if (path.extname(entry)) return []
  return readdirSync(full, { withFileTypes: true }).flatMap((child) =>
    servedSources(`${entry}/${child.name}`),
  )
}

test("C5: nothing that serves the site looks for Lighthouse, headless browsers or user agents", () => {
  const files = [
    "app",
    "public",
    "netlify",
    "next.config.js",
    "netlify.toml",
    "middleware.ts",
    "proxy.ts",
    "instrumentation.ts",
    "instrumentation-client.ts",
    "portfolio.config.ts",
  ].flatMap(servedSources)
  assert.ok(files.includes("app/layout.tsx"), "the scan found no app code")

  const sniffing = /lighthouse|headless(?!ui)|user-?agent|navigator\.webdriver|pagespeed|moto g/i
  const found = files.filter((file) => {
    const code = readFileSync(path.join(root, file), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|\s)(\/\/|#).*$/gm, "$1")
    return sniffing.test(code)
  })
  assert.deepEqual(found, [])
})
