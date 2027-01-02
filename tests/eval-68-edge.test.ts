// Logic edges for #68 (classic cards): content variants, a starter-content clone and server renders of
// the card messages. Browser behaviour is in e2e/eval-68-edge.spec.ts. Expected values come from
// evals/68/spec.md.
import assert from "node:assert/strict"
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, sep } from "node:path"
import test from "node:test"
import { createElement, type ComponentType, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { content } from "../generated/content"
import { loadContent } from "../scripts/load-content.mjs"

const root = join(__dirname, "..")
const STARTER = join(root, "examples/starter-content/content")
type Content = typeof content
type Card = "profile" | "skills" | "contact" | "resume" | "fun"
type Theme = "light" | "dark"
const CARDS: Card[] = ["profile", "skills", "contact", "resume", "fun"]
const THEMES: Theme[] = ["light", "dark"]

const original = structuredClone(content) as Content
const starter = () => structuredClone(loadContent(STARTER).content) as Content

/* eslint-disable @typescript-eslint/no-require-imports -- the app is loaded afresh for each content */

// Node cannot read stylesheets
require.extensions[".css"] = (module) => {
  module.exports = new Proxy({}, { get: (_, key) => String(key) })
}

// Renders the chat's message list holding one card, with `value` standing in for content/.
// The app modules are loaded afresh because some read content when they are imported.
function render(value: Content, card: Card, theme: Theme): string {
  Object.assign(content, structuredClone(value))
  const appDir = join(root, "app") + sep
  for (const key of Object.keys(require.cache)) if (key.startsWith(appDir)) delete require.cache[key]
  const { ThemeProvider } = require("../app/components/ThemeProvider") as {
    ThemeProvider: ComponentType<{ initialTheme: Theme; children?: ReactNode }>
  }
  const MessagesArea = require("../app/components/chat/MessagesArea").default as ComponentType<Record<string, unknown>>
  const messages = [{ id: "1", role: "assistant", content: "", type: card, timestamp: new Date(0) }]
  const log = console.log
  console.log = () => {}
  try {
    return renderToStaticMarkup(
      createElement(
        ThemeProvider,
        { initialTheme: theme },
        createElement(MessagesArea, {
          messages,
          isLoading: false,
          messagesEndRef: { current: null },
          onSendMessage: () => {},
        }),
      ),
    )
  } finally {
    console.log = log
    Object.assign(content, structuredClone(original))
  }
}

const decode = (html: string) =>
  html
    .replace(/<!-- -->/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
const text = (html: string) => decode(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ")

// A copy of the starter content with one file rewritten
function withFile(file: string, edit: (source: string) => string): Content {
  const dir = mkdtempSync(join(tmpdir(), "eval68-"))
  try {
    cpSync(STARTER, dir, { recursive: true })
    const source = readFileSync(join(dir, file), "utf8").replace(/\r\n/g, "\n")
    const edited = edit(source)
    assert.notEqual(edited, source, `the edit to ${file} changed nothing`)
    writeFileSync(join(dir, file), edited)
    return structuredClone(loadContent(dir).content) as Content
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test("C6: every starter-content card renders in both themes, with none of the demo owner's details", () => {
  const owner = [original.profile.name, original.profile.email, original.profile.handle, original.fun.title]
  for (const theme of THEMES) {
    for (const card of CARDS) {
      const html = decode(render(starter(), card, theme))
      for (const value of owner) assert.ok(!html.includes(value), `${theme} ${card} shows "${value}"`)
      assert.doesNotMatch(text(html), /\bundefined\b|\bNaN\b|\[object Object\]/, `${theme} ${card}`)
    }
  }
})

test("C6: each card shows the starter values it was given, in both themes", () => {
  const value = starter()
  const { profile, skills, fun } = value
  const expected: Record<Card, string[]> = {
    profile: [profile.name, profile.location, profile.role, ...profile.tags],
    skills: skills.flatMap((group) => [group.title, ...group.items.map((item) => item.name)]),
    contact: [profile.handle, profile.email, ...Object.keys(profile.links)],
    resume: [
      `${profile.name}'s Resume`,
      profile.resume.description,
      profile.resume.lastUpdated,
      profile.resume.fileSize,
    ],
    fun: [fun.title],
  }
  for (const theme of THEMES) {
    for (const card of CARDS) {
      const shown = text(render(value, card, theme))
      for (const item of expected[card]) assert.ok(shown.includes(item), `${theme} ${card} is missing "${item}"`)
    }
  }
})

test("C1: the light profile card shows the tagline, taken from content", () => {
  const value = starter()
  value.profile.tagline = "Zebra tagline 🦓"
  assert.ok(text(render(value, "profile", "light")).includes("Zebra tagline 🦓"))
})

test("C6: a profile with no age renders without an age line", () => {
  const value = starter()
  assert.equal(value.profile.age, undefined, "starter content is expected to have no age")
  for (const theme of THEMES) assert.doesNotMatch(text(render(value, "profile", theme)), /years old|undefined/)
})

test("C6: adding an age shows it in both themes", () => {
  const value = withFile("profile.md", (source) => source.replace("\nlocation:", "\nage: 47\nlocation:"))
  for (const theme of THEMES) assert.match(text(render(value, "profile", theme)), /47 years old/, theme)
})

test("C6: a single link gives a contact card with the email and that one social button", () => {
  const value = withFile("profile.md", (source) =>
    source.replace(/\nlinks:\n(?: {2}.*\n)+/, "\nlinks:\n  Mastodon: https://example.com/@jordan\n"),
  )
  assert.deepEqual(Object.keys(value.profile.links), ["Mastodon"])
  for (const theme of THEMES) {
    const html = render(value, "contact", theme)
    assert.equal(html.match(/<button\b/g)?.length, 2, theme)
    assert.match(text(html), /Mastodon/)
  }
})

test("C6: a photo without a caption renders, with no stray caption text", () => {
  const value = withFile("fun.md", (source) => source.replace(/\n {4}caption:.*/, ""))
  assert.equal(value.fun.photos[0].caption, undefined)
  for (const theme of THEMES) {
    const html = render(value, "fun", theme)
    assert.ok(decode(html).includes(`alt="${value.fun.photos[0].alt}"`), theme)
    assert.doesNotMatch(text(html), /undefined|Swap in one/, theme)
  }
})

test("C6: an unknown skill icon still draws the chip with some icon", () => {
  const value = withFile("skills.yml", (source) =>
    source.replace("{ name: TypeScript, icon: terminal }", "{ name: TypeScript, icon: no-such-icon }"),
  )
  value.skills = [{ title: "Only group", icon: "also-unknown", items: [value.skills[0].items[0]] }]
  for (const theme of THEMES) {
    const html = render(value, "skills", theme)
    assert.match(text(html), /Only group.*TypeScript/, theme)
    assert.equal(html.match(/<svg\b/g)?.length, 2, `${theme}: one icon for the group, one for the chip`)
  }
})

test("C6: empty skills, photos and tags do not break the cards", () => {
  const value = starter()
  value.skills = []
  value.fun.photos = []
  value.profile.tags = []
  value.profile.links = {}
  for (const theme of THEMES) {
    for (const card of CARDS) assert.doesNotThrow(() => render(value, card, theme), `${theme} ${card}`)
  }
})

test("C7: HTML, script and emoji in content stay literal text on every card", () => {
  const hostile = `<script>alert(1)</script> 🦓 नमस्ते`
  const value = starter()
  Object.assign(value.profile, { name: hostile, tagline: hostile, handle: hostile, bio: hostile })
  value.profile.resume.description = hostile
  value.skills[0].items[0].name = hostile
  value.fun.title = hostile
  for (const theme of THEMES) {
    for (const card of CARDS) {
      const html = render(value, card, theme)
      assert.doesNotMatch(html, /<script/i, `${theme} ${card}`)
      assert.ok(text(html).includes("🦓"), `${theme} ${card} lost the text`)
    }
  }
})

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sources(join(dir, entry.name))
      : /\.(tsx?|css)$/.test(entry.name)
        ? [join(dir, entry.name)]
        : [],
  )

test("C6: no component hard-codes a personal value from content/", () => {
  const { profile, fun } = original
  const personal = [
    profile.name,
    profile.email,
    profile.handle,
    profile.location,
    profile.tagline,
    profile.photo,
    ...Object.values(profile.links),
    profile.resume.description,
    profile.resume.lastUpdated,
    profile.resume.fileSize,
    profile.resume.preview,
    profile.resume.file,
    fun.title,
    ...fun.photos.flatMap((photo) => [photo.src, photo.caption ?? photo.alt]),
  ]
  const offenders = sources(join(root, "app/components")).flatMap((file) => {
    const code = readFileSync(file, "utf8")
    return personal.filter((value) => code.includes(value)).map((value) => `${file}: ${value}`)
  })
  assert.deepEqual(offenders, [])
})

test("C6: every file the starter cards point at exists in the starter's public folder", () => {
  const { profile, fun } = starter()
  const paths = [profile.photo, profile.resume.preview, profile.resume.file, ...fun.photos.map((photo) => photo.src)]
  for (const path of paths) {
    assert.match(path, /^\/me\//)
    assert.ok(existsSync(join(root, "examples/starter-content/public-me", path.slice("/me/".length))), path)
  }
})
