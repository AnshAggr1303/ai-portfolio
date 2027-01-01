// Edge cases for issue #71: half-given or odd `art`, cards with and without it, and what a clone
// gets. Setup only ever runs as the copy inside a throwaway clone.
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PassThrough } from "node:stream"
import { test, type TestContext } from "node:test"
import { pathToFileURL } from "node:url"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { parseDocument } from "yaml"
import { ProjectCard } from "../app/components/projects/ProjectCard"
import type { Project } from "../app/lib/contentTypes"
import { project as schema } from "../scripts/content-schema.mjs"
import { loadContent } from "../scripts/load-content.mjs"
import { OWNER_PATHS } from "../scripts/owner-files.mjs"

const root = join(__dirname, "..")
const starter = join(root, "examples", "starter-content")
const ART = { dark: "/me/card-art-dark.svg", light: "/me/card-art-light.svg" }
const ART_FILES = ["card-art-dark.svg", "card-art-light.svg"]

const base = {
  slug: "sample",
  title: "Sample",
  category: "ai" as const,
  label: "AI App",
  icon: "map",
  stack: ["TypeScript"],
  year: "2026",
  media: { poster: "/me/poster.svg", images: [] },
}

function tempDir(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "eval71-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

// ---- C1: schema and type ----

const accepted: [string, unknown][] = [
  ["two paths", ART],
  ["unicode and emoji paths", { dark: "/projects/café-🚀-dark.svg", light: "/projects/café-🚀-light.svg" }],
  ["very long paths", { dark: `/projects/${"a".repeat(4000)}-dark.svg`, light: `/projects/${"b".repeat(4000)}.svg` }],
  ["the same file twice", { dark: "/me/one.svg", light: "/me/one.svg" }],
  ["one-character strings", { dark: "a", light: "b" }],
]
for (const [name, art] of accepted) {
  test(`C1: the schema accepts art with ${name}`, () => {
    const result = schema.safeParse({ ...base, art })
    assert.ok(result.success, JSON.stringify(result.error?.issues))
  })
}

test("C1: the schema still accepts a project without art", () => {
  assert.ok(schema.safeParse(base).success)
})

const rejected: [string, unknown][] = [
  ["an empty object", {}],
  ["only dark", { dark: ART.dark }],
  ["only light", { light: ART.light }],
  ["an empty dark", { ...ART, dark: "" }],
  ["an empty light", { ...ART, light: "" }],
  ["a third key", { ...ART, sepia: "/me/x.svg" }],
  ["a misspelt key", { Dark: ART.dark, light: ART.light }],
  ["a number", { ...ART, dark: 1 }],
  ["a null side", { ...ART, light: null }],
  ["null", null],
  ["a plain string", ART.dark],
  ["a list", [ART.dark, ART.light]],
]
for (const [name, art] of rejected) {
  test(`C1: the schema rejects art given as ${name}`, () => {
    // Guards against passing only because `art` is not a known field at all
    assert.ok(schema.safeParse({ ...base, art: ART }).success, "a valid art is not accepted yet")
    assert.equal(schema.safeParse({ ...base, art }).success, false)
  })
}

test("C1: a content file with half an art pair is reported by file name and field", (t) => {
  const dir = tempDir(t)
  cpSync(join(starter, "content"), dir, { recursive: true })
  const [name] = readdirSync(join(dir, "projects")).filter((f) => f.endsWith(".md")).sort()
  const file = join(dir, "projects", name)
  const [, front, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(readFileSync(file, "utf8").replace(/\r\n/g, "\n"))!
  const write = (art: unknown) => {
    const doc = parseDocument(front)
    doc.set("art", art)
    writeFileSync(file, `---\n${doc.toString({ lineWidth: 0 })}---\n${body}`)
  }

  write(ART)
  assert.doesNotThrow(() => loadContent(dir), "a full art pair must load")
  write({ dark: ART.dark })
  assert.throws(() => loadContent(dir), (error: Error) => error.message.includes(name) && /art\.light/.test(error.message))
})

test("C1: the Project type has art as optional, with both sides required when given", (t) => {
  const dir = tempDir(t)
  writeFileSync(
    join(dir, "check.ts"),
    `import type { Project } from ${JSON.stringify(join(root, "app", "lib", "contentTypes"))}\n` +
      `declare const p: Project\n` +
      `const { art, ...rest } = p\n` +
      `export const without: Project = rest\n` +
      `export const full: Project = { ...rest, art: { dark: "a", light: "b" } }\n` +
      `// @ts-expect-error light is missing\n` +
      `export const half: Project = { ...rest, art: { dark: "a" } }\n` +
      `// @ts-expect-error no other keys\n` +
      `export const extra: Project = { ...rest, art: { dark: "a", light: "b", sepia: "c" } }\n`,
  )
  const tsc = join(root, "node_modules", "typescript", "bin", "tsc")
  const flags = ["--noEmit", "--strict", "--skipLibCheck", "--target", "es2022", "--module", "esnext"]
  const run = spawnSync(process.execPath, [tsc, ...flags, "--moduleResolution", "bundler", join(dir, "check.ts")], {
    cwd: dir,
    encoding: "utf8",
    timeout: 60_000,
  })
  assert.equal(run.status, 0, run.stdout + run.stderr)
})

// ---- C6 and C7: the card itself (server render, so the CSS card) ----

const render = (project: object) =>
  renderToStaticMarkup(createElement(ProjectCard, { project: project as Project, onOpen: () => {} }))
const artImages = (html: string) => (html.match(/<img\b[^>]*>/g) ?? []).filter((tag) => tag.includes('data-testid="project-art"'))
const attribute = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1]

test("C6: a hostile title stays inert and the art stays decorative", () => {
  const title = `"><script>alert(1)</script> 🚀 ${"very long ".repeat(40)}`
  const html = render({ ...base, title, art: ART })

  assert.doesNotMatch(html, /<script/i)
  const [img, ...others] = artImages(html)
  assert.ok(img, "no project-art image")
  assert.equal(others.length, 0)
  assert.equal(attribute(img, "alt"), "")
  assert.equal(attribute(img, "title"), undefined)
  assert.equal(attribute(img, "aria-label"), undefined)
  assert.match(html, /aria-label="Open &quot;&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt; 🚀 /)
})

test("C6: a hostile art path cannot break out of the src attribute", () => {
  const dark = '/me/x.svg" onerror="alert(1)"><script>alert(2)</script>'
  const html = render({ ...base, art: { dark, light: ART.light } })

  assert.doesNotMatch(html, /<script|\sonerror="/i)
  const [img] = artImages(html)
  assert.ok(img, "no project-art image")
  assert.ok(attribute(img, "src")!.startsWith("/me/x.svg&quot;"))
})

test("C6: the art's src is the raw dark path, never the light one or an optimiser address", () => {
  const dark = "/projects/café card-dark.svg"
  const [img] = artImages(render({ ...base, art: { dark, light: "/projects/only-light.svg" } }))
  assert.ok(img, "no project-art image")
  assert.equal(attribute(img, "src"), dark)
  assert.doesNotMatch(img, /_next\/image|only-light/)
})

test("C7: a project without art renders no art element and keeps its whole face", () => {
  for (const project of [base, { ...base, art: undefined }]) {
    const html = render(project)
    assert.deepEqual(artImages(html), [])
    assert.doesNotMatch(html, /<img\b|project-art|url\(/)
    assert.match(html, /aria-label="Open Sample"/)
    for (const text of ["Sample", "AI App", "TypeScript", "2026"]) assert.ok(html.includes(text), text)
  }
})

test("C7: a card with art but an empty stack and unknown icon still shows its text", () => {
  const html = render({ ...base, stack: [], icon: "no-such-icon", art: ART })
  assert.equal(artImages(html).length, 1)
  for (const text of ["Sample", "AI App", "2026"]) assert.ok(html.includes(text), text)
})

// ---- C4: the starter art and what setup leaves behind ----

test("C4: every starter project uses the one generic pair, and no other", () => {
  const { content } = loadContent(join(starter, "content"))
  assert.ok(content.projects.length > 0)
  for (const project of content.projects as Project[]) {
    assert.deepEqual((project as { art?: unknown }).art, ART, project.slug)
  }
})

for (const name of ART_FILES) {
  test(`C4: starter ${name} is a self-contained 265 x 378 SVG`, () => {
    const file = join(starter, "public-me", name)
    assert.ok(existsSync(file), `${name} is missing`)
    const svg = readFileSync(file, "utf8")
    assert.match(svg, /<svg\b[^>]*\sviewBox=["']0 0 265 378["']/)
    assert.match(svg, /xmlns=["']http:\/\/www\.w3\.org\/2000\/svg["']/, "without xmlns an <img> shows nothing")
    assert.match(svg.trim(), /<\/svg>$/)
    assert.doesNotMatch(svg, /<script|<foreignObject|<image\b|<text\b|@import|\son\w+=/i)
    assert.doesNotMatch(svg, /(?:href|src)=["'](?!#)|url\(\s*["']?(?!#)/i, "refers to something outside the file")
    assert.doesNotMatch(svg, /ansh|study.?buddy|reconai|floatchat|inventory/i)
  })
}

test("C4: the starter's dark and light art differ", () => {
  const [dark, light] = ART_FILES.map((name) => join(starter, "public-me", name))
  assert.ok(existsSync(dark) && existsSync(light), "the pair is missing")
  assert.notEqual(readFileSync(dark, "utf8"), readFileSync(light, "utf8"))
})

const covers = (file: string) => (OWNER_PATHS as string[]).some((entry) => file === entry || file.startsWith(`${entry}/`))

test("C4: OWNER_PATHS covers all of public/projects and not the clone's public/me art", () => {
  assert.ok(covers("public/projects"), "public/projects is not covered, so an empty or new file survives setup")
  assert.ok(covers("public/projects/a-logo-added-later-dark.svg"))
  for (const name of ART_FILES) assert.ok(!covers(`public/me/${name}`), name)
})

// Only what setup reads or deletes; no env file is ever copied
function clone(t: TestContext) {
  const dir = tempDir(t)
  for (const path of ["scripts", "examples", "content", "public", "portfolio.config.ts", "package.json"]) {
    cpSync(join(root, path), join(dir, path), { recursive: true })
  }
  symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), "dir")
  return dir
}

async function setup(dir: string) {
  const { runSetup } = await import(pathToFileURL(join(dir, "scripts", "setup.mjs")).href)
  const input = new PassThrough()
  const output = new PassThrough()
  output.resume()
  // replace content, name, role, email, three links, key (new clone) or keep .env.local, tooling
  const answers = existsSync(join(dir, ".env.local"))
    ? ["y", "Ada Byron", "Engineer", "", "", "", "", "n", "n"]
    : ["y", "Ada Byron", "Engineer", "", "", "", "", "placeholder-key", "n"]
  input.end(answers.map((a) => `${a}\n`).join(""))
  await runSetup({ root: dir, input, output })
}

test("C4: after setup the owner's card art is gone and every project's art file exists", async (t) => {
  const dir = clone(t)
  await setup(dir)

  assert.ok(!existsSync(join(dir, "public", "projects")), "public/projects is still in the clone")
  const { content } = loadContent(join(dir, "content"))
  for (const project of content.projects as (Project & { art?: typeof ART })[]) {
    assert.ok(project.art, `${project.slug} has no art`)
    for (const path of Object.values(project.art)) assert.ok(existsSync(join(dir, "public", path)), path)
  }
})

test("C4: running setup a second time leaves the cloner's own public/projects art alone", async (t) => {
  const dir = clone(t)
  await setup(dir)
  const mine = join(dir, "public", "projects", "mine-dark.svg")
  mkdirSync(join(dir, "public", "projects"), { recursive: true })
  writeFileSync(mine, "<svg/>")
  await setup(dir)

  assert.equal(readFileSync(mine, "utf8"), "<svg/>")
  for (const name of ART_FILES) assert.ok(existsSync(join(dir, "public", "me", name)), name)
})
