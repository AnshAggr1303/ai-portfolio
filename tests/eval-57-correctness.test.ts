// Correctness evals for issue #57 (evals/57/spec.md): C1, C2 and C4.
// These read files and ask Playwright to list tests. Running axe on the pages is the e2e suite's job.
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { test } from "node:test"
import ts from "typescript"

const root = join(__dirname, "..")
const read = (path: string) => readFileSync(join(root, path), "utf8")
const AXE = "@axe-core/playwright"
const A11Y = "e2e/a11y.spec.ts"

const parse = (path: string, text: string) => ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true)

function walk(node: ts.Node, visit: (node: ts.Node) => void) {
  visit(node)
  node.getChildren().forEach((child) => walk(child, visit))
}

test(`C1: ${AXE} is a devDependency and not a dependency`, () => {
  const pkg = JSON.parse(read("package.json"))
  assert.ok(pkg.devDependencies?.[AXE], `${AXE} is missing from devDependencies`)
  assert.equal(pkg.dependencies?.[AXE], undefined)
})

test(`C1: ${AXE} has an exact version that matches package-lock.json`, () => {
  const version: string = JSON.parse(read("package.json")).devDependencies?.[AXE] ?? ""
  assert.match(version, /^\d+\.\d+\.\d+(-[\w.]+)?$/, `not an exact version: "${version}"`)

  const { packages } = JSON.parse(read("package-lock.json"))
  assert.equal(packages[""].devDependencies?.[AXE], version)
  assert.equal(packages[""].dependencies?.[AXE], undefined)
  assert.equal(packages[`node_modules/${AXE}`]?.version, version)
  assert.equal(packages[`node_modules/${AXE}`]?.dev, true)
})

// The a11y spec together with any local helpers it imports
function a11ySources() {
  assert.ok(existsSync(join(root, A11Y)), `${A11Y} does not exist`)
  const seen = new Map<string, ts.SourceFile>()
  const add = (path: string) => {
    if (seen.has(path)) return
    const source = parse(path, read(path))
    seen.set(path, source)
    for (const statement of source.statements) {
      if (!ts.isImportDeclaration(statement)) continue
      const from = (statement.moduleSpecifier as ts.StringLiteral).text
      if (!from.startsWith(".")) continue
      const base = relative(root, resolve(root, dirname(path), from))
      const file = [`${base}.ts`, join(base, "index.ts"), base].find((p) => p.endsWith(".ts") && existsSync(join(root, p)))
      if (file?.startsWith("e2e/")) add(file)
    }
  }
  add(A11Y)
  return [...seen.values()]
}

// String values and numbers in the code, so that a route or width named only in a comment does not count
function literals() {
  const strings: string[] = []
  const numbers: number[] = []
  for (const source of a11ySources()) {
    walk(source, (node) => {
      if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node)) strings.push(node.text)
      if (ts.isNumericLiteral(node)) numbers.push(Number(node.text))
    })
  }
  return { strings, numbers }
}

const code = () => a11ySources().map((source) => ts.createPrinter({ removeComments: true }).printFile(source)).join("\n")

test(`C2: ${A11Y} runs axe through ${AXE}`, () => {
  const text = code()
  assert.match(text, /from ["']@axe-core\/playwright["']/)
  assert.match(text, /new AxeBuilder\b/)
  assert.match(text, /\.analyze\(/)
})

test(`C2: Playwright lists the tests in ${A11Y}`, () => {
  assert.ok(existsSync(join(root, A11Y)), `${A11Y} does not exist`)
  // --list loads the spec without building or starting the app
  const run = spawnSync(join(root, "node_modules/.bin/playwright"), ["test", A11Y, "--list", "--reporter=list"], {
    cwd: root,
    encoding: "utf8",
    timeout: 60_000,
  })
  assert.equal(run.status, 0, `${run.stdout}${run.stderr}`)
  assert.match(run.stdout, /Total: [1-9]\d* tests?/)
})

test("C2: the axe spec covers the landing page", () => {
  assert.ok(literals().strings.includes("/"), 'no "/" route in the spec')
})

test("C2: the axe spec covers chat with the projects card", () => {
  assert.ok(literals().strings.some((s) => /^\/chat(\?|$)/.test(s)), "no /chat route in the spec")
  assert.match(code(), /project/i)
})

test("C2: the axe spec covers the 404 page through an unknown path", () => {
  const unknown = literals().strings.filter((s) => /^\/(?!chat\b|api\b)[\w-]/.test(s))
  assert.ok(unknown.length > 0, "no unknown path in the spec")
})

test("C2: the axe spec runs at 1280 and 375 px", () => {
  const { numbers } = literals()
  for (const width of [1280, 375]) assert.ok(numbers.includes(width), `no ${width} px width in the spec`)
})

test("C2: the axe spec fails on serious and critical violations, with nothing skipped", () => {
  const text = code()
  const { strings } = literals()
  // Either pick out the two impacts, or require no violations at all, which is stricter
  const byImpact =
    (strings.includes("serious") && strings.includes("critical")) || /serious\|critical|critical\|serious/.test(text)
  const none = /violations[\s\S]{0,80}?\.(toEqual\(\[\]\)|toStrictEqual\(\[\]\)|toHaveLength\(0\))/i.test(text)
  assert.ok(byImpact || none, "nothing asserts on serious and critical violations")
  assert.match(text, /expect/)
  assert.doesNotMatch(text, /\btest(\.describe)?\.(skip|fixme|only|fail)\(/)
})

// Each disableRules(), exclude() or `enabled: false` in an axe test that has no comment beside it
function unexplained(path: string, text: string) {
  if (!/axe/i.test(text)) return []
  const source = parse(path, text)
  const lineOf = (position: number) => source.getLineAndCharacterOfPosition(position).line
  const commented = new Set<number>()
  const uses: { at: number; lines: number[] }[] = []
  walk(source, (node) => {
    const ranges = [
      ...(ts.getLeadingCommentRanges(text, node.pos) ?? []),
      ...(ts.getTrailingCommentRanges(text, node.end) ?? []),
    ]
    for (const range of ranges) {
      for (let line = lineOf(range.pos); line <= lineOf(range.end); line++) commented.add(line)
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ["disableRules", "exclude"].includes(node.expression.name.text)
    ) {
      const at = lineOf(node.expression.name.getStart())
      uses.push({ at, lines: [at] })
    }
    if (
      ts.isPropertyAssignment(node) &&
      node.name.getText().replace(/["']/g, "") === "enabled" &&
      node.initializer.kind === ts.SyntaxKind.FalseKeyword
    ) {
      const at = lineOf(node.getStart())
      // The reason may sit beside the rule's name when the object spans several lines
      const rule = node.parent.parent
      uses.push({ at, lines: ts.isPropertyAssignment(rule) ? [at, lineOf(rule.getStart())] : [at] })
    }
  })
  return uses
    .filter(({ lines }) => !lines.some((line) => commented.has(line) || commented.has(line - 1)))
    .map(({ at }) => `${path}:${at + 1}`)
}

const ownTests = () =>
  ["e2e", "tests"].flatMap((dir) =>
    readdirSync(join(root, dir), { recursive: true, encoding: "utf8" })
      .filter((name) => /\.tsx?$/.test(name) && !/(^|\/)eval-/.test(name))
      .map((name) => `${dir}/${name}`),
  )

test("C4: every rule or element left out of axe has its reason in a comment", () => {
  // The checker itself must catch a bare exclusion and accept an explained one
  assert.equal(unexplained("x.ts", 'axe.disableRules(["color-contrast"])').length, 1)
  assert.equal(unexplained("x.ts", '// canvas text\naxe.disableRules(["color-contrast"])').length, 0)

  assert.ok(existsSync(join(root, A11Y)), `${A11Y} does not exist, so there is no axe run to check`)
  assert.deepEqual(ownTests().flatMap((path) => unexplained(path, read(path))), [])
})
