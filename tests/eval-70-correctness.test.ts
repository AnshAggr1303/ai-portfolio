// Correctness evals for issue #70 (evals/70/spec.md): C1, C2 and C4.
//
// C1's helper is rendered with React to a string. What a browser is really sent (C2, and C4's numbers
// against the built app) is the e2e suite's job. Here C2 is checked on the import graph of the source:
// a bundler puts whatever a page imports statically into that page's first load.
import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { test } from "node:test"
import { createElement, type ComponentType } from "react"
import ts from "typescript"

const root = join(__dirname, "..")
const app = join(root, "app")

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.(ts|tsx|js|jsx|mjs)$/.test(entry.name) ? [path] : []
  })

const name = (path: string) => relative(root, path)

const parse = (path: string, text: string) => ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)

/** The files under app/ with a call to `callee`, comments and declarations aside */
function callers(callee: string): string[] {
  return sources(app)
    .filter((path) => {
      let found = false
      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === callee) found = true
        ts.forEachChild(node, visit)
      }
      visit(parse(path, readFileSync(path, "utf8")))
      return found
    })
    .map(name)
    .sort()
}

// --- C1 -----------------------------------------------------------------------------------------

/** What useThemed gives a component inside a page of this theme */
async function themedValue<T>(theme: "light" | "dark", light: T, dark: T): Promise<T> {
  const { renderToStaticMarkup } = await import("react-dom/server")
  const { ThemeProvider } = await import("../app/components/ThemeProvider")
  const { useThemed } = await import("../app/components/themed")

  const seen: T[] = []
  function Probe() {
    seen.push(useThemed(light, dark))
    return null
  }
  renderToStaticMarkup(
    createElement(ThemeProvider as ComponentType<Record<string, unknown>>, { initialTheme: theme }, createElement(Probe)),
  )
  assert.equal(seen.length, 1)
  return seen[0]
}

test("C1: useThemed returns the first argument in the light theme", async () => {
  const light = { variant: "classic" }
  const dark = { variant: "glass" }
  assert.equal(await themedValue("light", light, dark), light)
})

test("C1: useThemed returns the second argument in the dark theme", async () => {
  const light = { variant: "classic" }
  const dark = { variant: "glass" }
  assert.equal(await themedValue("dark", light, dark), dark)
})

test("C1: useTheme() is called only by ThemeProvider.tsx, ThemeSwitch.tsx and themed.ts", () => {
  const allowed = ["ThemeProvider.tsx", "ThemeSwitch.tsx", "themed.ts"].map((file) => `app/components/${file}`)
  assert.deepEqual(
    callers("useTheme").filter((file) => !allowed.includes(file)),
    [],
  )
})

test("C1: screens pick their variant with useThemed, not with useIsClassic()", () => {
  const own = ["app/components/ThemeProvider.tsx", "app/components/themed.ts"]
  assert.deepEqual(
    callers("useIsClassic").filter((file) => !own.includes(file)),
    [],
  )
  assert.ok(
    callers("useThemed").some((file) => !own.includes(file)),
    "nothing under app/ calls useThemed()",
  )
})

// --- C2 -----------------------------------------------------------------------------------------

const GLASS = "tactile-glass-ui"
const CURSOR = "app/lib/fluidCursor.ts"

/** What a module imports once TypeScript has dropped the types */
function imports(path: string): { to: string; dynamic: boolean }[] {
  const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
    fileName: path,
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.Preserve, isolatedModules: true },
  })
  const found: { to: string; dynamic: boolean }[] = []
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
      found.push({ to: (node.moduleSpecifier as ts.StringLiteral).text, dynamic: false })
    }
    if (ts.isCallExpression(node) && node.arguments.length && ts.isStringLiteralLike(node.arguments[0])) {
      const dynamic = node.expression.kind === ts.SyntaxKind.ImportKeyword
      const required = ts.isIdentifier(node.expression) && node.expression.text === "require"
      if (dynamic || required) found.push({ to: node.arguments[0].text, dynamic })
    }
    ts.forEachChild(node, visit)
  }
  visit(parse(path.replace(/\.(ts|tsx)$/, ".jsx"), outputText))
  return found
}

/** The source file an import names, if it is one of the repo's own scripts */
function fileOf(from: string, to: string): string | undefined {
  if (!to.startsWith(".") && !to.startsWith("@/")) return undefined
  const base = to.startsWith("@/") ? join(app, to.slice(2)) : resolve(dirname(from), to)
  return ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", "/index.ts", "/index.tsx", "/index.js"]
    .map((end) => base + end)
    .find((path) => /\.(ts|tsx|js|jsx|mjs)$/.test(path) && existsSync(path) && statSync(path).isFile())
}

/** Which of the two heavy modules the pages reach, each with the chain of imports that gets there */
function reached(followDynamic: boolean): Map<string, string> {
  const entries = sources(app).filter((path) => /\/(page|layout|template|loading|error|not-found)\.(tsx|ts|jsx|js)$/.test(path))
  assert.ok(entries.length > 0)

  const heavy = new Map<string, string>()
  const seen = new Set(entries)
  const queue = entries.map((path) => ({ path, chain: name(path) }))
  for (const { path, chain } of queue) {
    for (const { to, dynamic } of imports(path)) {
      if (dynamic && !followDynamic) continue
      if (to === GLASS || to.startsWith(`${GLASS}/`)) heavy.set(GLASS, `${chain} -> ${to}`)
      const next = fileOf(path, to)
      if (!next) continue
      if (name(next) === CURSOR) heavy.set(CURSOR, `${chain} -> ${name(next)}`)
      if (!seen.has(next)) {
        seen.add(next)
        queue.push({ path: next, chain: `${chain} -> ${name(next)}` })
      }
    }
  }
  return heavy
}

test("C2: no page or layout reaches tactile-glass-ui or the fluid cursor through static imports", () => {
  assert.deepEqual([...reached(false).values()], [])
})

test("C2: the pages still reach tactile-glass-ui and the fluid cursor, through dynamic import", () => {
  assert.deepEqual([...reached(true).keys()].sort(), [CURSOR, GLASS].sort())
})

test('C2: createFluidCursor marks its canvas with data-engine="fluid-cursor-engine"', async () => {
  const { createFluidCursor } = await import("../app/lib/fluidCursor")
  const attributes: Record<string, string> = {}
  const canvas = {
    dataset: {} as Record<string, string>,
    setAttribute: (key: string, value: string) => {
      attributes[key] = value
    },
  }
  createFluidCursor({ canvas } as unknown as CanvasRenderingContext2D)

  assert.equal(attributes["data-engine"] ?? canvas.dataset.engine, "fluid-cursor-engine")
})

test('C2: the marker "fluid-cursor-engine" appears in app/lib/fluidCursor.ts and nowhere else', () => {
  const marked = sources(app).filter((path) => readFileSync(path, "utf8").includes("fluid-cursor-engine"))
  assert.deepEqual(marked.map(name), [CURSOR])
})

// --- C4 -----------------------------------------------------------------------------------------

const COLUMNS = ["Route", "Original site (kB)", "Light theme (kB)"]

function bundleDoc() {
  const path = join(root, "docs", "bundle-size.md")
  assert.ok(existsSync(path), "docs/bundle-size.md does not exist")
  return readFileSync(path, "utf8")
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.replace(/[`*]/g, "").trim())

/** The rows of the table with the promised header, without the header and its rule */
function rows(): string[][] {
  const lines = bundleDoc().split("\n")
  const header = lines.findIndex((line) => line.trim().startsWith("|") && cells(line).join() === COLUMNS.join())
  assert.ok(header >= 0, `no table headed | ${COLUMNS.join(" | ")} |`)

  const body: string[][] = []
  for (const line of lines.slice(header + 2)) {
    if (!line.trim().startsWith("|")) break
    body.push(cells(line))
  }
  return body
}

function kilobytes(cell: string) {
  assert.match(cell, /^\d+(\.\d+)?$/, `"${cell}" is not a number of kB`)
  const value = Number(cell)
  assert.ok(value > 0, "a page cannot send no JS")
  return value
}

test("C4: docs/bundle-size.md has one row for / and one for /chat, each with two sizes in kB", () => {
  const table = rows()
  assert.deepEqual(
    table.map(([route]) => route),
    ["/", "/chat"],
  )
  for (const row of table) {
    assert.equal(row.length, COLUMNS.length)
    row.slice(1).forEach(kilobytes)
  }
})

for (const route of ["/", "/chat"]) {
  test(`C4: the light theme's first-load JS for ${route} is not larger than the original site's`, () => {
    const row = rows().find(([cell]) => cell === route)
    assert.ok(row, `no row for ${route}`)
    const [, original, light] = row
    assert.ok(kilobytes(light) <= kilobytes(original), `${route}: light ${light} kB, original ${original} kB`)
  })
}

test("C4: docs/bundle-size.md says how both were measured: gzip, and the original from origin/main", () => {
  const prose = bundleDoc()
    .split("\n")
    .filter((line) => !line.trim().startsWith("|"))
    .join("\n")
  assert.match(prose, /origin\/main/)
  assert.match(prose, /gzip/i)
})
