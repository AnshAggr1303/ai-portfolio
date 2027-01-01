// Correctness evals for issue #69 (evals/69/spec.md): C1, C2, C3, C6 and C7.
//
// What can be checked without a browser is the markup of a chat reply: React renders the message list,
// in the light theme, to a string with no DOM. Sizes, colours, scrolling and clicking need a browser,
// so the e2e suite covers them, and with them all of C4 (opening the sheet) and C5 (closing it).
import assert from "node:assert/strict"
import { test } from "node:test"
import { createElement, type ComponentType } from "react"
import { content } from "../generated/content"

// A stylesheet imported by a component means nothing to Node
;(require as unknown as { extensions: Record<string, (m: { exports: unknown }) => void> }).extensions[".css"] = (m) => {
  m.exports = new Proxy({}, { get: (_, name) => (name === "__esModule" ? false : String(name)) })
}

// --- the markup, as a small tree ----------------------------------------------------------------

interface Element {
  tag: string
  attributes: Record<string, string>
  children: (Element | string)[]
}

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"])

const decode = (text: string) =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")

/** Enough of an HTML parser for React's output, which is always well formed */
function parse(html: string): Element {
  const top: Element = { tag: "#root", attributes: {}, children: [] }
  const open = [top]
  for (const [token] of html.matchAll(/<!--[\s\S]*?-->|<\/?[a-zA-Z][^\s/>]*(?:\s+[^\s=/>]+(?:="[^"]*")?)*\s*\/?>|[^<]+/g)) {
    if (token.startsWith("<!--")) continue
    if (token.startsWith("</")) {
      open.pop()
    } else if (token.startsWith("<")) {
      const [, tag, rest] = /^<([^\s/>]+)([\s\S]*?)\/?>$/.exec(token)!
      const attributes: Record<string, string> = {}
      for (const [, name, value = ""] of rest.matchAll(/([^\s=/>]+)(?:="([^"]*)")?/g)) {
        attributes[name.toLowerCase()] = decode(value)
      }
      const element: Element = { tag: tag.toLowerCase(), attributes, children: [] }
      open[open.length - 1].children.push(element)
      if (!VOID.has(element.tag) && !token.endsWith("/>")) open.push(element)
    } else {
      open[open.length - 1].children.push(decode(token))
    }
  }
  return top
}

/** Every element, in document order */
const elements = (node: Element): Element[] =>
  node.children.flatMap((child) => (typeof child === "string" ? [] : [child, ...elements(child)]))

const textOf = (node: Element): string =>
  node.children.map((child) => (typeof child === "string" ? child : textOf(child))).join("")

const nameOf = (node: Element) => (node.attributes["aria-label"] ?? textOf(node)).trim()

const isButton = (node: Element) => node.tag === "button" || node.attributes.role === "button"

const buttons = (node: Element) => elements(node).filter(isButton)

function one(page: Element, what: string, matches: (node: Element) => boolean): Element {
  const found = elements(page).filter(matches)
  assert.equal(found.length, 1, `expected exactly one ${what}, found ${found.length}`)
  return found[0]
}

const byTestId = (page: Element, id: string) =>
  one(page, `data-testid="${id}"`, (node) => node.attributes["data-testid"] === id)

/** A chat holding one reply of this kind, as a visitor in the light theme gets it */
async function lightReply(type: "projects" | "more"): Promise<Element> {
  const { renderToStaticMarkup } = await import("react-dom/server")
  const { ThemeProvider } = await import("../app/components/ThemeProvider")
  const { default: MessagesArea } = await import("../app/components/chat/MessagesArea")

  const area = createElement(MessagesArea as unknown as ComponentType<Record<string, unknown>>, {
    messages: [{ id: "reply", role: "assistant", type, content: "", timestamp: new Date(0) }],
    isLoading: false,
    messagesEndRef: { current: null },
    onSendMessage: () => {},
  })
  const themed = createElement(
    ThemeProvider as ComponentType<Record<string, unknown>>,
    { initialTheme: "light" },
    area,
  )

  // The message list logs every render, which would drown the test report
  const log = console.log
  console.log = () => {}
  try {
    return parse(renderToStaticMarkup(themed))
  } finally {
    console.log = log
  }
}

/** The card of each project, found the way a visitor's screen reader names it */
async function lightCards() {
  const row = byTestId(await lightReply("projects"), "project-row")
  assert.ok(content.projects.length > 0)
  return content.projects.map((project) => {
    const name = `Open ${project.title}`
    const card = one(row, `"${name}" card in the row`, (node) => isButton(node) && nameOf(node) === name)
    return { project, card }
  })
}

// --- C1 -----------------------------------------------------------------------------------------

test('C1: the light projects reply is headed "My Projects"', async () => {
  const reply = byTestId(await lightReply("projects"), "projects-reply")
  one(reply, '"My Projects" heading', (node) => /^h[1-6]$/.test(node.tag) && textOf(node).trim() === "My Projects")
})

test("C1: the light carousel has no category filter chips", async () => {
  const reply = byTestId(await lightReply("projects"), "projects-reply")
  const chips = buttons(reply)
    .map(nameOf)
    .filter((name) => ["All", "AI", "Data", "SaaS"].includes(name))

  assert.deepEqual(chips, [])
})

test("C1: every project is a card in the row, in content order, with its label and title as real text", async () => {
  const cards = await lightCards()
  const row = byTestId(await lightReply("projects"), "project-row")
  assert.deepEqual(
    buttons(row).map(nameOf),
    content.projects.map(({ title }) => `Open ${title}`),
  )

  for (const { project, card } of cards) {
    const texts = elements(card).map((node) => textOf(node).trim())
    assert.ok(texts.includes(project.label), `${project.slug}: no label "${project.label}"`)
    assert.ok(texts.includes(project.title), `${project.slug}: no title "${project.title}"`)
  }
})

// --- C2 -----------------------------------------------------------------------------------------

test("C2: each light card shows one image, the project's dark art", async () => {
  for (const { project, card } of await lightCards()) {
    const art = (project as typeof project & { art?: { dark: string } }).art
    if (!art) continue
    const image = one(card, `art image on ${project.slug}`, (node) => node.attributes["data-testid"] === "project-art")
    assert.equal(image.tag, "img")
    // next/image may send it through its optimiser: /_next/image?url=<encoded path>
    const src = new URL(image.attributes.src, "http://localhost")
    assert.equal(src.searchParams.get("url") ?? src.pathname, art.dark, project.slug)
  }
})

// --- C3 -----------------------------------------------------------------------------------------

test('C3: "Scroll left" and "Scroll right" come after the row, and left starts disabled', async () => {
  const all = elements(byTestId(await lightReply("projects"), "projects-reply"))
  const row = all.findIndex((node) => node.attributes["data-testid"] === "project-row")
  assert.ok(row >= 0, 'no data-testid="project-row"')

  for (const name of ["Scroll left", "Scroll right"]) {
    const found = all.filter((node) => node.tag === "button" && nameOf(node) === name)
    assert.equal(found.length, 1, `expected one "${name}" button`)
    assert.ok(all.indexOf(found[0]) > row, `"${name}" is before the row`)
    if (name === "Scroll left") assert.ok("disabled" in found[0].attributes, '"Scroll left" is enabled at the start')
  }
})

// --- C6 -----------------------------------------------------------------------------------------

test('C6: the light drawer is the "More options" dialog with its heading, line, close button and footer', async () => {
  const page = await lightReply("more")
  const dialog = one(
    page,
    '"More options" dialog',
    (node) => (node.tag === "dialog" || node.attributes.role === "dialog") && node.attributes["aria-label"] === "More options",
  )
  byTestId(dialog, "more-overlay")
  const sheet = byTestId(dialog, "more-sheet")

  const texts = elements(sheet).map((node) => textOf(node).trim())
  for (const text of ["More Options", "Choose what you'd like to explore", "Drag down or tap outside to close"]) {
    assert.ok(texts.includes(text), `missing "${text}"`)
  }
  one(sheet, '"Close" button', (node) => node.tag === "button" && nameOf(node) === "Close")
})

test("C6: each category has its header above its own questions", async () => {
  const { moreQuestions } = await import("../app/constants/quickQuestions")
  const all = elements(byTestId(await lightReply("more"), "more-list"))

  let previous = -1
  for (const group of moreQuestions) {
    const header = all.findIndex(
      (node, index) => index > previous && !isButton(node) && textOf(node).trim() === group.category,
    )
    assert.ok(header >= 0, `no header "${group.category}"`)

    for (const { label } of group.questions) {
      const row = all.findIndex((node, index) => index > header && isButton(node) && nameOf(node) === label)
      assert.ok(row >= 0, `no row "${label}" under "${group.category}"`)
      previous = Math.max(previous, row)
    }
  }
})

// --- C7 -----------------------------------------------------------------------------------------

test("C7: the light drawer lists every question as a button named by its label, in order", async () => {
  const { moreQuestions } = await import("../app/constants/quickQuestions")
  const labels = moreQuestions.flatMap((group) => group.questions.map(({ label }) => label))
  assert.ok(labels.length > 0)

  const list = byTestId(await lightReply("more"), "more-list")
  assert.deepEqual(buttons(list).map(nameOf), labels)
})
