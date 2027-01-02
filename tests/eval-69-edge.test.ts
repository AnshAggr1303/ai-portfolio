// Data edges for #69 (classic project carousel): missing art, empty and odd content, a starter clone.
// The projects reply is server rendered through MessagesArea, so it does not matter which component
// the light carousel lives in. Expected values come from evals/69/spec.md.
import assert from "node:assert/strict"
import { existsSync, statSync } from "node:fs"
import { join } from "node:path"
import { test, type TestContext } from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import MessagesArea from "../app/components/chat/MessagesArea"
import { ThemeProvider } from "../app/components/ThemeProvider"
import type { Project } from "../app/lib/contentTypes"
import { content } from "../generated/content"
import { loadContent } from "../scripts/load-content.mjs"

const root = join(__dirname, "..")
const starter = join(root, "examples", "starter-content")

const base: Project = {
  slug: "sample",
  title: "Sample Title",
  category: "ai",
  label: "Sample Label",
  icon: "map",
  stack: ["TypeScript"],
  year: "2026",
  media: { poster: "/me/poster.svg", images: [] },
  description: "Sample description.",
}

/** The light projects reply, with content.projects swapped for the length of one test */
function renderLight(t: TestContext, projects: Project[]) {
  const original = [...content.projects]
  content.projects.splice(0, content.projects.length, ...projects)
  t.after(() => {
    content.projects.splice(0, content.projects.length, ...original)
  })
  // MessagesArea logs every render
  t.mock.method(console, "log", () => {})
  const messages = [{ id: "1", role: "assistant", content: "", type: "projects" }]
  const area = createElement(MessagesArea, {
    messages: messages as never,
    isLoading: false,
    messagesEndRef: { current: null },
    onSendMessage: () => {},
  })
  const props = { initialTheme: "light" } as Parameters<typeof ThemeProvider>[0]
  return renderToStaticMarkup(createElement(ThemeProvider, props, area))
}

const artTags = (html: string) =>
  (html.match(/<img\b[^>]*>/g) ?? []).filter((tag) => tag.includes('data-testid="project-art"'))
const srcOf = (tag: string) => /\ssrc="([^"]*)"/.exec(tag)?.[1]
const cardCount = (html: string) => (html.match(/aria-label="Open [^"]*"/g) ?? []).length

test("C2: every project in content/ has its dark art at /projects/<slug>-dark.svg, on disk", () => {
  assert.ok(content.projects.length > 0)
  for (const project of content.projects) {
    assert.equal(project.art?.dark, `/projects/${project.slug}-dark.svg`)
    const file = join(root, "public", project.art!.dark)
    assert.ok(existsSync(file) && statSync(file).size > 0, `${project.art!.dark} is missing or empty`)
  }
})

test("C2: a project without art still gets a named card with its label and title, and no art", (t) => {
  const html = renderLight(t, [base])

  assert.match(html, /aria-label="Open Sample Title"/)
  assert.match(html, />Sample Title</)
  assert.match(html, />Sample Label</)
  assert.deepEqual(artTags(html), [])
  assert.doesNotMatch(html, /src="(undefined|null)?"/, "an empty image was rendered for the missing art")
})

test("C2: in a mix, only the projects with art get an image, and it is the dark file", (t) => {
  const withArt = { ...base, slug: "arty", title: "Arty", art: { dark: "/me/a-dark.svg", light: "/me/a-light.svg" } }
  const html = renderLight(t, [base, withArt])

  assert.equal(cardCount(html), 2)
  assert.deepEqual(artTags(html).map(srcOf), ["/me/a-dark.svg"])
})

test("C2: a very long, emoji and script-like title and label stay inert text", (t) => {
  const title = `<script>alert(1)</script> 🚀 ${"very long ".repeat(60)}`
  const html = renderLight(t, [{ ...base, title, label: '"><img src=x onerror="alert(2)">' }])

  assert.doesNotMatch(html, /<script|<img src=x|\sonerror="/i)
  assert.match(html, /aria-label="Open &lt;script&gt;alert\(1\)&lt;\/script&gt; 🚀 /)
})

test("C9: an empty project list renders without crashing and shows no cards", (t) => {
  const html = renderLight(t, [])

  assert.match(html, /data-testid="projects-reply"/)
  assert.equal(cardCount(html), 0)
  assert.deepEqual(artTags(html), [])
})

test("C9: a starter-content clone renders every sample card with its own art and nothing of the owner's", (t) => {
  const sample = loadContent(join(starter, "content")).content.projects as Project[]
  const owner = content.projects.map((project) => project.title)
  const html = renderLight(t, sample)

  assert.equal(cardCount(html), sample.length)
  assert.deepEqual(
    artTags(html).map(srcOf),
    sample.map((project) => project.art?.dark),
  )
  for (const project of sample) {
    assert.ok(html.includes(`aria-label="Open ${project.title}"`), project.title)
    assert.ok(project.art, `${project.slug} has no art`)
    assert.ok(existsSync(join(starter, "public-me", project.art.dark.replace(/^\/me\//, ""))), project.art.dark)
  }
  for (const title of owner) assert.ok(!html.includes(title), `${title} is hard-coded`)
})
