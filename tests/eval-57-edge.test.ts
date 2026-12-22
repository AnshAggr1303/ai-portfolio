import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { test } from "node:test"

// Logic edges for #57: every axe exclusion in a non-eval test has to say why.

const root = path.resolve(__dirname, "..")

// Helpers count too, so whole folders are read; eval suites are left out
const sources = (dir: string): string[] =>
  readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const file = `${dir}/${entry.name}`
    if (entry.isDirectory()) return sources(file)
    return /\.[cm]?[jt]sx?$/.test(entry.name) && !entry.name.startsWith("eval-") ? [file] : []
  })

const axeFiles = () =>
  [...sources("e2e"), ...sources("tests")]
    .map((file) => ({ file, text: readFileSync(path.join(root, file), "utf8") }))
    .filter(({ text }) => /axe-core|AxeBuilder|injectAxe|checkA11y/.test(text))

// Strings are blanked first, so "https://..." is not mistaken for a comment
const hasComment = (line: string | undefined) =>
  /\/\/\s*\S|\/\*|\*\//.test((line ?? "").replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""'))

function unexplained(text: string) {
  const lines = text.split("\n")
  const lineOf = (index: number) => text.slice(0, index).split("\n").length - 1
  const explained = (line: number) => hasComment(lines[line]) || hasComment(lines[line - 1])
  const found: number[] = []

  // .disableRules(...) and .exclude(...): each thing named needs its reason
  for (const call of text.matchAll(/\.(disableRules|exclude)\s*\(/g)) {
    const start = call.index + call[0].length
    let depth = 1
    let end = start
    for (; end < text.length && depth > 0; end++) {
      if (text[end] === "(") depth++
      if (text[end] === ")") depth--
    }
    const named = [...text.slice(start, end).matchAll(/(["'`])(?:\\.|(?!\1).)*\1/g)].map((m) => lineOf(start + m.index))
    const callLine = lineOf(call.index)
    // One thing (or a variable) can be explained above the call itself
    if (named.length <= 1) {
      if (![callLine, ...named].some(explained)) found.push(callLine + 1)
    } else {
      for (const line of named) if (!explained(line)) found.push(line + 1)
    }
  }

  // rules: { "some-rule": { enabled: false } }, on one line or over several
  for (const off of text.matchAll(/enabled["']?\s*:\s*false/g)) {
    const line = lineOf(off.index)
    // The brace before the innermost one opens on the line that names the rule
    const ruleLine = lineOf(text.lastIndexOf("{", text.lastIndexOf("{", off.index) - 1))
    if (!explained(line) && !explained(ruleLine)) found.push(line + 1)
  }
  return found
}

test("C4: every axe rule or element switched off outside the eval suites has a reason beside it", () => {
  assert.ok(existsSync(path.join(root, "e2e/a11y.spec.ts")), "e2e/a11y.spec.ts does not exist")
  const missing = axeFiles().flatMap(({ file, text }) => unexplained(text).map((line) => `${file}:${line}`))
  assert.deepEqual(missing, [])
})

test("C4: color-contrast is never named in an axe test without a reason", () => {
  assert.ok(existsSync(path.join(root, "e2e/a11y.spec.ts")), "e2e/a11y.spec.ts does not exist")
  const missing = axeFiles().flatMap(({ file, text }) => {
    const lines = text.split("\n")
    return lines.flatMap((line, i) =>
      /["'`]color-contrast["'`]/.test(line) && ![lines[i - 2], lines[i - 1], line].some(hasComment)
        ? [`${file}:${i + 1}`]
        : [],
    )
  })
  assert.deepEqual(missing, [])
})
