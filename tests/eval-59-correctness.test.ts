// Correctness evals for issue #59 (evals/59/spec.md): C1 to C3.
// Only files in the repo are read. External links are never fetched.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, relative, resolve, sep } from "node:path"
import { test } from "node:test"
import { pathToFileURL } from "node:url"
import ts from "typescript"

const root = join(__dirname, "..")
const read = (path: string) => readFileSync(join(root, path), "utf8")

const SITE = "https://anshagrawal.netlify.app"
const OLD_HOST = "ai-portfolio-main.netlify.app"
const noSlash = (url: string) => url.replace(/\/$/, "")

const docsFiles = () =>
  (readdirSync(join(root, "docs"), { recursive: true }) as string[]).map((file) => join("docs", file))
const markdownFiles = () => ["README.md", ...docsFiles().filter((file) => file.endsWith(".md"))]

// Code samples are not links or headings on GitHub
const noFences = (markdown: string) =>
  markdown
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[`~]*[ \t]*$/gm, "")

/** Targets of inline links, images (also one inside a link), reference definitions and HTML tags */
function targets(markdown: string): string[] {
  const text = noFences(markdown).replace(/(`+)[\s\S]*?\1/g, "code")
  const patterns = [
    /\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g,
    /^ {0,3}\[[^\]^]+\]:\s*<?([^\s>]+)>?/gm,
    /<(?:a|img|source)\b[^>]*?\s(?:href|src|srcset)=["']([^"'\s]+)["']/gi,
  ]
  return patterns.flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[1]))
}

const isExternal = (target: string) => /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(target)
const relativeTargets = (file: string) => targets(read(file)).filter((target) => !isExternal(target))

/** Where a link in `file` points, as an absolute path */
function destination(file: string, target: string) {
  const path = decodeURIComponent(target.split("#")[0].split("?")[0])
  if (!path) return join(root, file)
  return path.startsWith("/") ? join(root, path) : resolve(root, dirname(file), path)
}

// GitHub is case sensitive, so a macOS disk must not forgive the wrong case
function existsExactly(path: string): boolean {
  const inside = relative(root, path)
  if (inside === "") return true
  if (inside.startsWith("..")) return false
  let at = root
  for (const part of inside.split(sep).filter(Boolean)) {
    if (!statSync(at).isDirectory() || !readdirSync(at).includes(part)) return false
    at = join(at, part)
  }
  return true
}

const headingLines = (markdown: string) =>
  [...noFences(markdown).matchAll(/^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/gm)]

/** GitHub's anchors: the visible text, lower case, no punctuation, spaces to hyphens, repeats numbered */
function anchors(markdown: string): Set<string> {
  const found = new Set<string>()
  for (const [, , raw] of headingLines(markdown)) {
    const slug = raw
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, "")
      .replace(/(?<![\p{L}\p{N}])(_{1,2})(?=\S)(.*?\S)\1(?![\p{L}\p{N}])/gu, "$2")
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
      .replace(/ /g, "-")
    let unique = slug
    for (let n = 1; found.has(unique); n++) unique = `${slug}-${n}`
    found.add(unique)
  }
  for (const match of noFences(markdown).matchAll(/<a\b[^>]*?\s(?:id|name)=["']([^"']+)["']/gi)) found.add(match[1])
  return found
}

/** The text under "How this was built", up to the next heading of the same or a higher level */
function howSection(): string {
  const markdown = noFences(read("README.md"))
  const headings = headingLines(markdown)
  const start = headings.find((heading) => heading[2] === "How this was built")
  assert.ok(start, 'README.md has no heading "How this was built"')
  const from = start.index + start[0].length
  const next = headings.find((heading) => heading.index > start.index && heading[1].length <= start[1].length)
  return markdown.slice(from, next?.index)
}

async function siteUrl(): Promise<string> {
  const loaded = await import(pathToFileURL(join(root, "portfolio.config.ts")).href)
  // tsx may wrap the default export once more, depending on how it loads the file
  const config = loaded.default?.default ?? loaded.default
  assert.equal(typeof config.siteUrl, "string", "portfolio.config.ts has no siteUrl")
  return config.siteUrl
}

test("C1: portfolio.config.ts has siteUrl set to the owner's address", async () => {
  assert.equal(noSlash(await siteUrl()), SITE)
})

test("C1: the README 'Live demo' link is the siteUrl", async () => {
  const links = [...read("README.md").matchAll(/\[\**Live demo\**\]\(\s*([^)\s]+)[^)]*\)/gi)]
  assert.ok(links.length > 0, 'README.md has no "Live demo" link')
  const expected = noSlash(await siteUrl())
  for (const link of links) assert.equal(noSlash(link[1]), expected)
})

test("C1: the old demo address is nowhere in README.md or docs/", () => {
  const files = ["README.md", ...docsFiles().filter((file) => statSync(join(root, file)).isFile())]
  const stale = files.filter((file) => read(file).toLowerCase().includes(OLD_HOST))
  assert.deepEqual(stale, [])
})

test("C1: the app still type-checks with siteUrl", () => {
  // generated/ is made by `npm test`, but not when this file is run alone
  if (!existsSync(join(root, "generated/content.ts"))) {
    execFileSync(process.execPath, [join(root, "scripts/generate-content.mjs")], { cwd: root, stdio: "pipe" })
  }
  const json = ts.readConfigFile(join(root, "tsconfig.json"), ts.sys.readFile).config
  const { fileNames, options } = ts.parseJsonConfigFileContent(json, ts.sys, root)
  // The app only: the whole project, tests included, is the lint and type gate's job
  const app = fileNames.filter((file) => !/^(tests|e2e)\//.test(relative(root, file)))
  const program = ts.createProgram(app, { ...options, noEmit: true, incremental: false })
  const errors = ts
    .getPreEmitDiagnostics(program)
    .map((d) => `${d.file ? relative(root, d.file.fileName) : ""}: ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`)
  assert.deepEqual(errors, [])
})

test("C2: README has a 'How this was built' section under 450 words", () => {
  const words = howSection()
    .replace(/\]\([^)]*\)/g, "]")
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word))
  assert.ok(words.length > 0, "the section is empty")
  assert.ok(words.length < 450, `the section has ${words.length} words`)
})

test("C2: the section explains the orchestrator, builders, eval agents and judge", () => {
  const section = howSection()
  // "eval agents", "eval and judge agents" or "agents that write the evals" all name them
  const evalAgents = /\beval(uation)?\b[^.|\n]*\bagents?\b|\bagents?\b[^.|\n]*\bevals?\b/i
  for (const role of [/orchestrator/i, /builder/i, evalAgents, /judge/i]) {
    assert.match(section, role)
  }
})

test("C2: the section links to evals/README.md and .claude/", () => {
  // Reference definitions may sit at the foot of the file, outside the section
  const section = howSection()
  const definitions = [...read("README.md").matchAll(/^ {0,3}\[([^\]^]+)\]:\s*(\S+)/gm)]
    .filter(([, label]) => section.toLowerCase().includes(`[${label.toLowerCase()}]`))
    .map((match) => match[2])
  const links = [...targets(section), ...definitions].map((link) => link.replace(/^\.\//, ""))
  assert.ok(links.includes("evals/README.md"), `no link to evals/README.md in: ${links.join(", ")}`)
  assert.ok(links.includes(".claude/") || links.includes(".claude"), `no link to .claude/ in: ${links.join(", ")}`)
})

test("C3: every relative link and image in README.md and docs/ exists", () => {
  let checked = 0
  const broken: string[] = []
  for (const file of markdownFiles()) {
    for (const target of relativeTargets(file)) {
      checked++
      if (!existsExactly(destination(file, target))) broken.push(`${file}: ${target}`)
    }
  }
  assert.ok(checked > 0, "no relative links were found")
  assert.deepEqual(broken, [])
})

test("C3: every #anchor in README.md and docs/ matches a heading", () => {
  let checked = 0
  const broken: string[] = []
  for (const file of markdownFiles()) {
    for (const target of relativeTargets(file)) {
      const fragment = target.split("#")[1]
      const page = destination(file, target)
      // A missing page is the test above; anchors such as #L10 in code are not headings
      if (!fragment || !page.endsWith(".md") || !existsExactly(page)) continue
      checked++
      const known = anchors(readFileSync(page, "utf8"))
      if (!known.has(decodeURIComponent(fragment))) broken.push(`${file}: ${target}`)
    }
  }
  assert.ok(checked > 0, "no anchors were found")
  assert.deepEqual(broken, [])
})
