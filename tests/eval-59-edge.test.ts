import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join, relative, resolve, sep } from "node:path"
import { PassThrough } from "node:stream"
import { after, describe, test, type TestContext } from "node:test"
import { pathToFileURL } from "node:url"
import config from "../portfolio.config"

// Edge cases for #59: broken links, near-miss addresses, and what a clone looks like after setup.

const root = join(__dirname, "..")
const SITE = "https://anshagrawal.netlify.app"
const read = (file: string) => readFileSync(join(root, file), "utf8")

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = join(dir, entry.name)
    return entry.isDirectory() ? walk(file) : [file]
  })
}
const markdownFiles = () => [join(root, "README.md"), ...walk(join(root, "docs")).filter((f) => /\.md$/i.test(f))]

// ---- a small Markdown reader: links and anchors the way GitHub sees them ----

// Fenced blocks and comments are examples or hidden, not links or headings
function prose(markdown: string) {
  let fence = ""
  return markdown
    .replace(/\r\n/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .split("\n")
    .map((line) => {
      const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]
      if (fence) {
        if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = ""
        return ""
      }
      if (mark) {
        fence = mark
        return ""
      }
      return line
    })
    .join("\n")
}

function linksIn(markdown: string) {
  const text = prose(markdown).replace(/(`+)(?:(?!\1)[^\n])+\1/g, "code")
  const patterns = [
    /\]\(\s*(<[^>\n]*>|(?:[^()\s]|\([^()\s]*\))*)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g,
    /^ {0,3}\[[^\]^\n]+\]:\s*(<[^>\n]+>|\S+)/gm,
    /<(?:a|img|source)\b[^>]*?\s(?:href|src|srcset)\s*=\s*["']([^"']*)["']/gi,
  ]
  return patterns.flatMap((p) => [...text.matchAll(p)].map((m) => m[1].replace(/^<|>$/g, "")))
}

const isExternal = (link: string) => /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(link)

function anchorsOf(markdown: string) {
  const text = prose(markdown)
  const seen = new Map<string, number>()
  const anchors = new Set([...text.matchAll(/<[a-z][^>]*?\s(?:id|name)=["']([^"']+)["']/gi)].map((m) => m[1]))
  const headings = text.matchAll(/^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$|^(?![ \t]*[#>|*+-])(.*\S.*)\n(?:=+|-+)[ \t]*$/gm)
  for (const heading of headings) {
    const slug = (heading[1] ?? heading[2])
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, "")
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
      .replace(/ /g, "-")
    const count = seen.get(slug) ?? 0
    seen.set(slug, count + 1)
    anchors.add(count ? `${slug}-${count}` : slug)
  }
  return anchors
}

// GitHub is case-sensitive, the macOS file system is not, so every step is matched by name
function existsExactly(target: string) {
  const parts = relative(root, target).split(sep).filter(Boolean)
  if (parts[0] === "..") return false
  let dir = root
  for (const part of parts) {
    if (!existsSync(dir) || !statSync(dir).isDirectory() || !readdirSync(dir).includes(part)) return false
    dir = join(dir, part)
  }
  return true
}

function problemsIn(file: string) {
  return linksIn(readFileSync(file, "utf8")).flatMap((link) => {
    const where = `${relative(root, file)} -> "${link}"`
    if (link === "") return [`${where}: empty target`]
    if (isExternal(link)) return []
    const [path, anchor] = link.split("#", 2)
    const clean = decodeURIComponent(path.split("?")[0])
    const target = !clean ? file : clean.startsWith("/") ? join(root, clean) : resolve(dirname(file), clean)
    if (!existsExactly(target)) return [`${where}: no such file (names are case-sensitive)`]
    if (anchor === undefined || !/\.md$/i.test(target)) return []
    const wanted = decodeURIComponent(anchor)
    return anchorsOf(readFileSync(target, "utf8")).has(wanted) ? [] : [`${where}: no such heading`]
  })
}

function howItWasBuilt() {
  const lines = read("README.md").replace(/\r\n/g, "\n").split("\n")
  const visible = prose(lines.join("\n")).split("\n")
  const starts = visible.flatMap((line, i) => (/^#{1,6}\s+How this was built\s*#*\s*$/.test(line) ? [i] : []))
  assert.equal(starts.length, 1, 'README.md needs exactly one heading "How this was built"')
  const level = /^#+/.exec(visible[starts[0]])![0].length
  let end = starts[0] + 1
  while (end < visible.length && !new RegExp(`^#{1,${level}}\\s`).test(visible[end])) end++
  return lines.slice(starts[0] + 1, end).join("\n")
}

// What a reader reads: link and image targets are not words
const visibleText = (markdown: string) =>
  markdown.replace(/!?\[([^\]]*)\](\([^)]*\)|\[[^\]]*\])/g, "$1").replace(/^ {0,3}\[[^\]]+\]:.*$/gm, "")

// ---- C1 ----

describe("C1", () => {
  test("C1: siteUrl is a bare https address with no space, path, query or look-alike host", () => {
    const value = (config as { siteUrl?: unknown }).siteUrl
    assert.equal(typeof value, "string", "portfolio.config.ts has no siteUrl")
    assert.match(value as string, /^https:\/\/anshagrawal\.netlify\.app\/?$/)
  })

  test("C1: there is one Live demo link and it is exactly siteUrl", () => {
    const targets = [...prose(read("README.md")).matchAll(/\[[^\]]*live demo[^\]]*\]\(([^)\s]*)[^)]*\)/gi)].map((m) => m[1])
    assert.ok(targets.length >= 1, "README.md has no Live demo link")
    const slashless = (url: string) => url.replace(/\/$/, "")
    for (const target of targets) assert.equal(slashless(target), SITE)
    assert.equal(slashless(String((config as { siteUrl?: string }).siteUrl)), SITE)
  })

  test("C1: the old address is gone from README.md and every file in docs/, in any casing", () => {
    const files = [join(root, "README.md"), ...walk(join(root, "docs")).filter((f) => !/\.(png|jpe?g|webp|gif|pdf)$/i.test(f))]
    const stale = files.filter((f) => /ai-portfolio-main\.netlify/i.test(readFileSync(f, "utf8"))).map((f) => relative(root, f))
    assert.deepEqual(stale, [])
  })

  test("C1: siteUrl is optional, so a clone's config without it still type-checks", (t) => {
    const dir = mkdtempSync(join(tmpdir(), "eval59-types-"))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const source = JSON.stringify(join(root, "portfolio.config"))
    writeFileSync(
      join(dir, "check.ts"),
      `import config, { type PortfolioConfig } from ${source}\n` +
        `const { siteUrl, ...rest } = config\n` +
        `export const without: PortfolioConfig = rest\n` +
        `export const empty: PortfolioConfig = { ...rest, siteUrl: undefined }\n` +
        `export const url: string | undefined = siteUrl\n`,
    )
    const tsc = join(root, "node_modules", "typescript", "bin", "tsc")
    const flags = ["--noEmit", "--strict", "--skipLibCheck", "--target", "es2022", "--module", "esnext"]
    const result = spawnSync(process.execPath, [tsc, ...flags, "--moduleResolution", "bundler", join(dir, "check.ts")], {
      cwd: dir,
      encoding: "utf8",
    })
    assert.equal(result.status, 0, result.stdout + result.stderr)
  })
})

// ---- C2 ----

describe("C2", () => {
  test("C2: the section is short: under 450 words, counting its table", () => {
    const words = visibleText(howItWasBuilt()).split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w))
    assert.ok(words.length > 0, "the section is empty")
    assert.ok(words.length < 450, `${words.length} words`)
  })

  test("C2: the section's own text names the orchestrator, builders, eval agents and judge", () => {
    const text = visibleText(howItWasBuilt())
    for (const role of [/orchestrator/i, /builder/i, /\beval/i, /judge/i]) assert.match(text, role)
  })

  test("C2: the links to evals/README.md and .claude/ are real links in the section, not just code text", () => {
    const section = howItWasBuilt()
    // Reference definitions may sit at the foot of the file
    const definitions = read("README.md").match(/^ {0,3}\[[^\]]+\]:.*$/gm) ?? []
    const used = definitions.filter((d) => section.toLowerCase().includes(`[${d.slice(d.indexOf("[") + 1, d.indexOf("]:")).toLowerCase()}]`))
    const targets = linksIn([section, "", ...used].join("\n")).map((l) => l.replace(/^\.\//, "").split("#")[0])
    assert.ok(targets.includes("evals/README.md"), `no link to evals/README.md in ${JSON.stringify(targets)}`)
    assert.ok(targets.some((l) => l === ".claude/" || l === ".claude"), `no link to .claude/ in ${JSON.stringify(targets)}`)
  })
})

// ---- C3 ----

describe("C3", () => {
  test("C3: every relative link, image and anchor in README.md and docs/**/*.md resolves", () => {
    assert.deepEqual(markdownFiles().flatMap(problemsIn), [])
  })

  test("C3: no link in README.md or docs points at a path on someone's own machine", () => {
    const local = markdownFiles().flatMap((file) =>
      linksIn(readFileSync(file, "utf8"))
        .filter((l) => /^(file:|[a-z]:\\|\/Users\/|\/home\/)|localhost|127\.0\.0\.1/i.test(l))
        .map((l) => `${relative(root, file)} -> ${l}`),
    )
    assert.deepEqual(local, [])
  })
})

// ---- copies of the repo, for C4 and C5 ----

const SKIP = new Set(["node_modules", ".git", ".next", "test-results", "playwright-report", ".env", ".env.local"])

function cloneRepo(t: { after: (fn: () => void) => void } | TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "eval59-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  cpSync(root, dir, { recursive: true, filter: (source) => source === root || !SKIP.has(basename(source)) })
  symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), "dir")
  return dir
}

function runLinkTest(dir: string) {
  assert.ok(existsSync(join(dir, "tests", "readme-links.test.ts")), "tests/readme-links.test.ts does not exist")
  // Inherited from this run, it would make the child report to us and exit 0 whatever happens
  const { NODE_TEST_CONTEXT: _, ...env } = process.env
  const result = spawnSync(join(root, "node_modules", ".bin", "tsx"), ["--test", "tests/readme-links.test.ts"], {
    cwd: dir,
    env,
    encoding: "utf8",
    timeout: 60_000,
  })
  const output = `${result.stdout}${result.stderr}`
  return { passed: result.status === 0 && /\btests [1-9]/.test(output), status: result.status, output }
}

const expectPass = (dir: string, why: string) => {
  const result = runLinkTest(dir)
  assert.ok(result.passed, `${why}: the link test should pass (exit ${result.status})\n${result.output}`)
}

function expectFail(dir: string, why: string) {
  const result = runLinkTest(dir)
  assert.ok(result.status !== 0, `${why}: the link test should fail but passed\n${result.output}`)
}

// Adds text to a file (or makes it) for the length of one check
function withExtra(dir: string, file: string, text: string, check: () => void) {
  const path = join(dir, file)
  const before = existsSync(path) ? readFileSync(path) : null
  mkdirSync(dirname(path), { recursive: true })
  appendFileSync(path, `\n\n${text}\n`)
  try {
    check()
  } finally {
    if (before) writeFileSync(path, before)
    else rmSync(path)
  }
}

// ---- C4 ----

describe("C4", () => {
  let dir = ""
  const cleanups: (() => void)[] = []
  after(() => cleanups.forEach((fn) => fn()))
  // A failure only means something if the untouched copy passes
  const copy = () => {
    if (!dir) {
      const made = cloneRepo({ after: (fn: () => void) => cleanups.push(fn) })
      expectPass(made, "untouched copy")
      dir = made
    }
    return dir
  }

  test("C4: npm test picks up tests/readme-links.test.ts", () => {
    assert.ok(existsSync(join(root, "tests", "readme-links.test.ts")))
    assert.match(JSON.parse(read("package.json")).scripts.test, /tests\/\*\.test\.ts/)
  })

  const broken: [string, string, string][] = [
    ["a missing file linked from README.md", "README.md", "[gone](docs/no-such-file.md)"],
    ["a missing image in README.md", "README.md", "![gone](docs/screenshots/no-such.png)"],
    ["a missing image behind a badge link", "README.md", "[![gone](docs/no-badge.svg)](https://example.com)"],
    ["a missing reference-style target", "README.md", "[gone][ref59]\n\n[ref59]: docs/no-such-file.md"],
    ["a missing same-page anchor", "README.md", "[gone](#no-such-heading-59)"],
    ["a missing anchor on another page", "README.md", "[gone](docs/make-your-own.md#no-such-heading-59)"],
    ["a link relative to the wrong folder", "docs/make-your-own.md", "[wrong](docs/design-spec.md)"],
    ["a broken link in a new nested docs page", "docs/deep/er/page59.md", "[gone](no-such.md)"],
    ["a file name in the wrong case", "README.md", "[case](docs/Make-Your-Own.md)"],
  ]
  for (const [name, file, text] of broken) {
    test(`C4: the repo's link test fails on ${name}`, () => {
      const made = copy()
      withExtra(made, file, text, () => expectFail(made, name))
    })
  }

  test("C4: the repo's link test accepts valid links that only look odd", () => {
    const made = copy()
    const page = [
      "## Héllo, Wörld & `code` (v2.0)!",
      "## Twice",
      "## Twice",
      "[unicode](#héllo-wörld--code-v20) [second](#twice-1) [dot](./odd59.md#twice)",
      '[titled](../README.md "The readme") [folder](../docs/) [up](../LICENSE)',
      "[web](https://no-such-host.invalid/x.md) [mail](mailto:nobody@example.invalid) [http](http://example.invalid)",
      "```md\n[only an example](no-such-file.md)\n```",
    ].join("\n\n")
    withExtra(made, "docs/odd59.md", page, () => expectPass(made, "valid but unusual links"))
  })
})

// ---- C5 ----

async function setup(dir: string, removeTooling: boolean) {
  // The copy's own script: it works out which eval suites to remove from where it sits
  const { runSetup } = await import(pathToFileURL(join(dir, "scripts", "setup.mjs")).href)
  const input = new PassThrough()
  const output = new PassThrough()
  output.resume()
  const answers = ["y", "Ada Byron", "Engineer", "", "", "", "", "dummy-key-for-tests", removeTooling ? "y" : "n"]
  input.end(answers.map((a) => `${a}\n`).join(""))
  await runSetup({ root: dir, input, output })
  assert.equal(existsSync(join(dir, "evals")), !removeTooling)
}

describe("C5", () => {
  test("C5: after setup removes the tooling, the link test passes but still catches real breaks", async (t) => {
    const dir = cloneRepo(t)
    await setup(dir, true)
    expectPass(dir, "setup with tooling removed")

    const stillBroken: [string, string][] = [
      ["an ordinary missing file", "[gone](docs/no-such-file.md)"],
      ["a missing anchor", "[gone](#no-such-heading-59)"],
      ["a missing script that was never tooling", "[gone](scripts/no-such.mjs)"],
      ["a name that only starts like a tooling path", "[gone](evals-notes.md) and [gone](backlog.md)"],
    ]
    for (const [why, text] of stillBroken) withExtra(dir, "README.md", text, () => expectFail(dir, `clone, ${why}`))
  })

  test("C5: a user who then writes their own CLAUDE.md keeps a passing link test", async (t) => {
    const dir = cloneRepo(t)
    await setup(dir, true)
    writeFileSync(join(dir, "CLAUDE.md"), "My own rules.\n")
    mkdirSync(join(dir, ".claude"))
    expectPass(dir, "clone with its owner's own CLAUDE.md and .claude/")
  })

  test("C5: with the tooling kept, the link test passes and tooling links are still checked", async (t) => {
    const dir = cloneRepo(t)
    await setup(dir, false)
    expectPass(dir, "setup with tooling kept")
    withExtra(dir, "README.md", "[gone](.claude/no-such.md)", () => expectFail(dir, "kept tooling, missing file in .claude/"))
    withExtra(dir, "README.md", "[gone](evals/no-such.md)", () => expectFail(dir, "kept tooling, missing file in evals/"))
  })

  test("C5: deleting only part of the tooling is not a licence to skip its links", (t) => {
    const dir = cloneRepo(t)
    appendFileSync(join(dir, "README.md"), "\n[evals](evals/README.md)\n")
    expectPass(dir, "untouched copy")
    rmSync(join(dir, "evals"), { recursive: true })
    expectFail(dir, "only evals/ deleted")
  })

  test("C5: setup leaves no trace of the owner's address in portfolio.config.ts", async (t) => {
    assert.ok(read("portfolio.config.ts").includes("anshagrawal.netlify.app"), "the repo's config has no siteUrl yet")
    const dir = cloneRepo(t)
    await setup(dir, true)
    assert.doesNotMatch(readFileSync(join(dir, "portfolio.config.ts"), "utf8"), /anshagrawal\.netlify\.app/i)
  })
})
