// Correctness evals for issue #71 (evals/71/spec.md): C1 to C6.
// C3 here covers the server-rendered CSS fallback only; how it looks on the glass card and the card size
// belong to the e2e suite.
import assert from "node:assert/strict"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PassThrough } from "node:stream"
import { test } from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { ProjectCard } from "../app/components/projects/ProjectCard"
import { content } from "../generated/content"

const root = join(__dirname, "..")
const starter = join(root, "examples", "starter-content")
const read = (path: string) => readFileSync(join(root, path), "utf8")

type Art = { dark: string; light: string }
type WithArt = { slug: string; title: string; art?: Art }

// Read from disk so that C2 and C4 judge the source files, not a previously generated copy
async function projectsIn(dir: string): Promise<WithArt[]> {
  const { loadContent } = await import("../scripts/load-content.mjs")
  return loadContent(dir).content.projects
}

const render = (project: (typeof content.projects)[number]) =>
  renderToStaticMarkup(createElement(ProjectCard, { project, onOpen: () => {} }))

const artImages = (html: string) => html.match(/<img\b[^>]*data-testid="project-art"[^>]*>/g) ?? []
const attribute = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]

const escaped = (text: string) => renderToStaticMarkup(createElement("i", null, text)).slice(3, -4)

// A made-up pair, so the component is judged whatever content the repo holds
const sample = {
  ...content.projects[0],
  art: { dark: "/art/sample-dark.svg", light: "/art/sample-light.svg" },
}

test("C1: the project schema accepts art with a dark and a light path and keeps both", async () => {
  const { project } = await import("../scripts/content-schema.mjs")
  const { description, art, ...base } = content.projects[0] as (typeof content.projects)[number] & { art?: Art }
  const result = project.safeParse({ ...base, art: sample.art })

  assert.ok(result.success, result.success ? "" : JSON.stringify(result.error.issues))
  assert.deepEqual((result.data as { art?: Art }).art, sample.art)
})

test("C1: the project schema accepts a project without art", async () => {
  const { project } = await import("../scripts/content-schema.mjs")
  const { description, art, ...base } = content.projects[0] as (typeof content.projects)[number] & { art?: Art }
  const result = project.safeParse(base)

  assert.ok(result.success, result.success ? "" : JSON.stringify(result.error.issues))
})

const notOwner = !/^name:\s*["']?Ansh Agrawal["']?\s*$/m.test(read("content/profile.md"))

test(
  "C2: every owner project points at its own dark and light art, and the files exist",
  { skip: notOwner },
  async () => {
    const projects = await projectsIn(join(root, "content"))
    assert.ok(projects.length > 0)

    for (const { slug, art } of projects) {
      const expected = { dark: `/projects/${slug}-dark.svg`, light: `/projects/${slug}-light.svg` }
      assert.deepEqual(art, expected, slug)
      for (const path of Object.values(expected)) assert.ok(existsSync(join(root, "public", path)), path)
    }
  },
)

test("C2: no project file is added for Memory Mesh or Sahayak", { skip: notOwner }, async () => {
  const projects = await projectsIn(join(root, "content"))
  const added = projects.filter(({ slug, title }) => /memory[\s-]?mesh|sahayak/i.test(`${slug} ${title}`))

  assert.deepEqual(added, [])
})

test("C3: the fallback card shows the project's dark art at its raw path", () => {
  const html = render(sample)
  assert.match(html, /data-glass="fallback"/)

  const images = artImages(html)
  assert.equal(images.length, 1)
  assert.equal(attribute(images[0], "src"), "/art/sample-dark.svg")
})

test("C3: the category, title, stack and year are still real text on a card with art", () => {
  const html = render(sample)
  assert.equal(artImages(html).length, 1)

  for (const text of [sample.label, sample.title, sample.year, ...sample.stack]) {
    assert.ok(html.includes(`>${escaped(text)}<`), text)
  }
})

test("C3: each project in the content shows its own logo on its card", () => {
  for (const project of content.projects) {
    const { art } = project as typeof project & { art?: Art }
    assert.ok(art, `${project.slug} has no art`)

    const images = artImages(render(project))
    assert.equal(images.length, 1, project.slug)
    assert.equal(attribute(images[0], "src"), art.dark, project.slug)
  }
})

const starterArt = { dark: "/me/card-art-dark.svg", light: "/me/card-art-light.svg" }

test("C4: the starter has a dark and a light card art file, each 265 by 378", () => {
  for (const name of ["card-art-dark.svg", "card-art-light.svg"]) {
    const path = join(starter, "public-me", name)
    assert.ok(existsSync(path), `${name} is missing`)
    const tag = readFileSync(path, "utf8").match(/<svg\b[^>]*>/)?.[0]
    assert.ok(tag, `${name} is not an SVG`)
    assert.match(tag, /\sviewBox=["']0 0 265 378["']/, name)
  }
})

test("C4: every starter project uses the same generic art pair", async () => {
  const projects = await projectsIn(join(starter, "content"))
  assert.ok(projects.length > 0)

  for (const { slug, art } of projects) assert.deepEqual(art, starterArt, slug)
})

test("C4: OWNER_PATHS covers public/projects", async () => {
  const { OWNER_PATHS } = await import("../scripts/owner-files.mjs")

  assert.ok(
    OWNER_PATHS.some((entry: string) => entry.replace(/\/$/, "") === "public/projects"),
    "public/projects is not listed",
  )
})

test("C4: setup removes the owner's card art and installs the starter pair", async (t) => {
  const { runSetup } = await import("../scripts/setup.mjs")
  const dir = mkdtempSync(join(tmpdir(), "eval-71-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  cpSync(starter, join(dir, "examples", "starter-content"), { recursive: true })
  cpSync(join(root, "portfolio.config.ts"), join(dir, "portfolio.config.ts"))
  mkdirSync(join(dir, "public", "projects"), { recursive: true })
  writeFileSync(join(dir, "public", "projects", "reconai-dark.svg"), "<svg/>")
  writeFileSync(join(dir, "public", "projects", "reconai-light.svg"), "<svg/>")

  // Name, role, no email, no links, then a made-up key for the throwaway clone
  const input = new PassThrough()
  const output = new PassThrough()
  output.resume()
  input.end(["Ada", "Engineer", "", "", "", "", "dummy-key-for-tests"].map((line) => `${line}\n`).join(""))
  await runSetup({ root: dir, input, output })

  assert.ok(!existsSync(join(dir, "public", "projects", "reconai-dark.svg")))
  assert.ok(!existsSync(join(dir, "public", "projects", "reconai-light.svg")))
  for (const path of Object.values(starterArt)) assert.ok(existsSync(join(dir, "public", path)), path)
})

test("C5: the make-your-own guide explains the art field, size, logo and both files", () => {
  // The part of the guide that gives the card size has to give the rest too
  const section = read("docs/make-your-own.md")
    .split(/^(?=## )/m)
    .find((part) => /265\s*(?:×|x|by)\s*378/i.test(part))
  assert.ok(section, "no section gives the size 265 × 378")

  assert.match(section, /`art\b|^\s*art:/m, "the art field")
  assert.match(section, /(one|single)[\s-]+(\w+[\s-]+)?line[\s-]+logo/i, "one line logo")
  assert.match(section, /\bdark\b/i)
  assert.match(section, /\blight\b/i)
})

test("C6: the art is decorative, with an empty alt", () => {
  const images = artImages(render(sample))

  assert.equal(images.length, 1)
  assert.equal(attribute(images[0], "alt"), "")
})

test("C6: a card with art is still a button named Open <title>", () => {
  const html = render(sample)
  assert.equal(artImages(html).length, 1)

  const button = html.match(/<div\b[^>]*role="button"[^>]*>/)?.[0]
  assert.ok(button, "no button")
  assert.equal(attribute(button, "aria-label"), escaped(`Open ${sample.title}`))
})
