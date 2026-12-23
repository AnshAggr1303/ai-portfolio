// Every relative link, image and #anchor in README.md and docs/ must lead somewhere.
// External links are not fetched, so this never needs the network.
import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, relative, resolve, sep } from "node:path"
import { test } from "node:test"
import { TOOLING_PATHS } from "../scripts/owner-files.mjs"

const root = join(__dirname, "..")

// `npm run setup` can remove the agent tooling, which the README still describes. Its links are
// only excused when all of it is gone. CLAUDE.md and .claude don't count: a user may write their own.
const toolingRemoved = TOOLING_PATHS.every(
  (path) => path === "CLAUDE.md" || path === ".claude" || !existsSync(join(root, path)),
)
const isTooling = (path: string) => TOOLING_PATHS.some((entry) => path === entry || path.startsWith(`${entry}/`))

// Code samples and comments are not links or headings on GitHub
const visible = (markdown: string) =>
  markdown
    .replace(/\r\n/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[`~]*[ \t]*$/gm, "")

/** Targets of links, images, reference definitions and HTML tags */
function targets(markdown: string): string[] {
  const text = visible(markdown).replace(/(`+)[^\n]*?\1/g, "code")
  return [
    /\]\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g,
    /^ {0,3}\[[^\]^\n]+\]:\s*<?([^\s>]+)>?/gm,
    /<(?:a|img|source)\b[^>]*?\s(?:href|src|srcset)=["']([^"'\s]+)/gi,
  ].flatMap((pattern) => [...text.matchAll(pattern)].map((match) => match[1]))
}

/** The anchors GitHub makes: one per heading, repeats numbered */
function anchors(markdown: string): Set<string> {
  const text = visible(markdown)
  const found = new Set([...text.matchAll(/<a\b[^>]*?\s(?:id|name)=["']([^"']+)/gi)].map((match) => match[1]))
  for (const [, heading] of text.matchAll(/^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/gm)) {
    const slug = heading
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
  return found
}

// Matched name by name: GitHub is case-sensitive, a macOS disk is not
function exists(path: string): boolean {
  let at = root
  return relative(root, path)
    .split(sep)
    .filter(Boolean)
    .every((part) => {
      if (!statSync(at).isDirectory() || !readdirSync(at).includes(part)) return false
      at = join(at, part)
      return true
    })
}

/** Why `target`, written in `file`, is broken, or null when it is fine */
function problem(file: string, target: string): string | null {
  if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) return null
  const [path, anchor] = target.split("#")
  const clean = decodeURIComponent(path.split("?")[0])
  // GitHub reads a leading slash as the top of the repo
  const page = !clean
    ? join(root, file)
    : clean.startsWith("/")
      ? join(root, clean)
      : resolve(root, dirname(file), clean)
  const inside = relative(root, page).split(sep).join("/")

  if (toolingRemoved && isTooling(inside)) return null
  if (inside.startsWith("..") || !exists(page)) return "no such file"
  if (!anchor || !inside.endsWith(".md")) return null
  return anchors(readFileSync(page, "utf8")).has(decodeURIComponent(anchor)) ? null : "no such heading"
}

test("links in README.md and docs/ lead somewhere", () => {
  const docs = (readdirSync(join(root, "docs"), { recursive: true }) as string[])
    .filter((name) => name.endsWith(".md"))
    .map((name) => join("docs", name))

  const broken = ["README.md", ...docs].flatMap((file) =>
    targets(readFileSync(join(root, file), "utf8")).flatMap((target) => {
      const why = problem(file, target)
      return why ? [`${file}: ${target} (${why})`] : []
    }),
  )
  assert.deepEqual(broken, [])
})
