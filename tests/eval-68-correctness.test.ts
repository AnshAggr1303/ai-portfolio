// Correctness evals for issue #68 (evals/68/spec.md): C1 to C6.
// Sizes, colours, stacking, tilt and glass are paint and layout, so the e2e suite covers them. What is
// checked here is what each card says, in which order, and what its buttons open.
//
// Each card is reached the way the chat reaches it: <MessagesArea> with one message of that type,
// rendered by React into a small stand-in DOM, as there is no DOM library here.
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { join, sep } from "node:path"
import { test } from "node:test"
import { act, createElement, type ComponentType } from "react"
import { content } from "../generated/content"

type Theme = "light" | "dark"
type Card = "profile" | "skills" | "contact" | "resume" | "fun"
type Listener = { type: string; fn: (event: unknown) => void; capture: boolean }

const root = join(__dirname, "..")
const requireHere = createRequire(__filename)
const load = <T>(id: string) => requireHere(id) as T

// A stylesheet imported by a component means nothing to Node
;(require as unknown as { extensions: Record<string, (m: { exports: unknown }) => void> }).extensions[".css"] = (m) => {
  m.exports = new Proxy({}, { get: (_, name) => (name === "__esModule" ? false : String(name)) })
}

// --- stand-in DOM -------------------------------------------------------------------------------

/** Every address the page was asked to open or download, in order */
const opened: string[] = []

class FakeNode {
  parentNode: FakeNode | null = null
  childNodes: FakeNode[] = []
  attributes = new Map<string, string>()
  listeners: Listener[] = []
  nodeValue = ""
  ownerDocument: unknown
  namespaceURI = "http://www.w3.org/1999/xhtml"
  style: Record<string, unknown> = {
    setProperty(name: string, value: string) {
      ;(this as Record<string, unknown>)[name] = value
    },
    removeProperty(name: string) {
      delete (this as Record<string, unknown>)[name]
    },
    getPropertyValue(name: string) {
      return ((this as Record<string, unknown>)[name] as string) ?? ""
    },
  }
  classList = { add() {}, remove() {}, toggle() {}, contains: () => false }
  dataset: Record<string, string> = {}
  offsetWidth = 600
  offsetHeight = 400
  offsetLeft = 0
  offsetTop = 0
  href?: string

  constructor(
    public nodeType: number,
    public nodeName: string,
  ) {}

  get tagName() {
    return this.nodeName
  }
  get localName() {
    return this.nodeName.toLowerCase()
  }
  get parentElement() {
    return this.parentNode
  }
  get firstChild() {
    return this.childNodes[0] ?? null
  }
  get lastChild(): FakeNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null
  }
  get nextSibling(): FakeNode | null {
    const siblings = this.parentNode?.childNodes ?? []
    return siblings[siblings.indexOf(this) + 1] ?? null
  }
  get textContent(): string {
    return this.nodeType === 3 ? this.nodeValue : this.childNodes.map((child) => child.textContent).join("")
  }
  set textContent(value: string) {
    this.childNodes = []
    if (value) this.appendChild(Object.assign(make(3, "#text"), { nodeValue: value }))
  }
  appendChild(child: FakeNode) {
    return this.insertBefore(child, null)
  }
  insertBefore(child: FakeNode, before: FakeNode | null) {
    child.parentNode?.removeChild(child)
    child.parentNode = this
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length
    this.childNodes.splice(at, 0, child)
    return child
  }
  removeChild(child: FakeNode) {
    this.childNodes = this.childNodes.filter((other) => other !== child)
    child.parentNode = null
    return child
  }
  remove() {
    this.parentNode?.removeChild(this)
  }
  contains(other: FakeNode | null): boolean {
    return other === this || this.childNodes.some((child) => child.contains(other))
  }
  /** Document order, which framer-motion sorts staggered children by: 4 "follows", 2 "precedes" */
  compareDocumentPosition(other: FakeNode) {
    let top: FakeNode = this.parentNode ?? this
    while (top.parentNode) top = top.parentNode
    const all = elements(top)
    return all.indexOf(other) > all.indexOf(this) ? 4 : 2
  }
  setAttribute(name: string, value: unknown) {
    this.attributes.set(name, String(value))
  }
  setAttributeNS(_: string | null, name: string, value: unknown) {
    this.setAttribute(name, value)
  }
  getAttribute(name: string) {
    return this.attributes.get(name) ?? null
  }
  hasAttribute(name: string) {
    return this.attributes.has(name)
  }
  removeAttribute(name: string) {
    this.attributes.delete(name)
  }
  removeAttributeNS(_: string | null, name: string) {
    this.removeAttribute(name)
  }
  addEventListener(type: string, fn: Listener["fn"], options?: boolean | { capture?: boolean }) {
    const capture = typeof options === "boolean" ? options : !!options?.capture
    this.listeners.push({ type, fn, capture })
  }
  removeEventListener(type: string, fn: Listener["fn"]) {
    this.listeners = this.listeners.filter((l) => l.type !== type || l.fn !== fn)
  }
  dispatchEvent() {
    return true
  }
  getBoundingClientRect() {
    return { x: 0, y: 0, left: 0, top: 0, width: 600, height: 400, right: 600, bottom: 400 }
  }
  getContext() {
    return null // no WebGL here
  }
  animate() {
    return { finished: Promise.resolve(), ready: Promise.resolve(), cancel() {}, finish() {}, addEventListener() {} }
  }
  getAnimations() {
    return []
  }
  /** element.click() on a link the code made itself, as a download does */
  click() {
    click(this)
  }
  focus() {}
  blur() {}
  scrollIntoView() {}
  querySelector() {
    return null
  }
  querySelectorAll() {
    return []
  }
  closest() {
    return null
  }
  matches() {
    return false
  }
}

function make(nodeType: number, name: string) {
  const node = new FakeNode(nodeType, name)
  node.ownerDocument = fakeDocument
  return node
}

const documentListeners = new FakeNode(9, "#document")
const html = new FakeNode(1, "HTML")
const body = new FakeNode(1, "BODY")
const head = new FakeNode(1, "HEAD")
html.appendChild(head)
html.appendChild(body)

const fakeDocument = {
  nodeType: 9,
  nodeName: "#document",
  documentElement: html,
  body,
  head,
  activeElement: body,
  cookie: "",
  createElement: (tag: string) => make(1, tag.toUpperCase()),
  createElementNS: (namespace: string, tag: string) => Object.assign(make(1, tag), { namespaceURI: namespace }),
  createTextNode: (text: string) => Object.assign(make(3, "#text"), { nodeValue: text }),
  createComment: (text: string) => Object.assign(make(8, "#comment"), { nodeValue: text }),
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementsByTagName: () => [], // the code highlighter looks for its own <script>
  addEventListener: documentListeners.addEventListener.bind(documentListeners),
  removeEventListener: documentListeners.removeEventListener.bind(documentListeners),
  defaultView: undefined as unknown,
}
for (const node of [html, body, head]) node.ownerDocument = fakeDocument

const location = {
  origin: "http://localhost",
  protocol: "http:",
  host: "localhost",
  pathname: "/chat",
  search: "",
  hash: "",
  get href() {
    return "http://localhost/chat"
  },
  set href(url: string) {
    opened.push(url)
  },
  assign: (url: string) => void opened.push(url),
}

const browser = {
  document: fakeDocument,
  navigator: { userAgent: "node" },
  location,
  open: (url: string) => void opened.push(String(url)),
  matchMedia: (media: string) => ({
    media,
    matches: false,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }),
  innerWidth: 1280,
  innerHeight: 800,
  devicePixelRatio: 1,
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  requestAnimationFrame: (fn: (time: number) => void) => setTimeout(() => fn(performance.now()), 4),
  cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  addEventListener() {},
  removeEventListener() {},
  HTMLElement: FakeNode,
  Element: FakeNode,
  Node: FakeNode,
  HTMLIFrameElement: class {},
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
  IntersectionObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
}
fakeDocument.defaultView = browser
// Set before react-dom is first loaded: it looks for a DOM once, at load
for (const [name, value] of Object.entries({ ...browser, window: browser, IS_REACT_ACT_ENVIRONMENT: true })) {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
}

// --- helpers ------------------------------------------------------------------------------------

const elements = (node: FakeNode): FakeNode[] =>
  node.childNodes.flatMap((child) => (child.nodeType === 1 ? [child, ...elements(child)] : []))

const tag = (node: FakeNode) => node.nodeName.toLowerCase()
const text = (node: FakeNode) => node.textContent.replace(/\s+/g, " ").trim()
const nameOf = (node: FakeNode) => (node.getAttribute("aria-label") ?? text(node)).trim()
const images = (node: FakeNode) => elements(node).filter((child) => tag(child) === "img")
/** next/image may send a file through its optimiser: /_next/image?url=<encoded path> */
const source = (image: FakeNode) => {
  const url = new URL(image.getAttribute("src") ?? "", "http://localhost")
  return url.searchParams.get("url") ?? url.pathname
}

function one(scope: FakeNode, what: string, matches: (node: FakeNode) => boolean): FakeNode {
  const found = elements(scope).filter(matches)
  assert.equal(found.length, 1, `expected exactly one ${what}, found ${found.length}`)
  return found[0]
}

const byTestId = (scope: FakeNode, id: string) =>
  one(scope, `data-testid="${id}"`, (node) => node.getAttribute("data-testid") === id)
const button = (scope: FakeNode, name: string) =>
  one(scope, `"${name}" button`, (node) => tag(node) === "button" && nameOf(node) === name)
const heading = (scope: FakeNode, name: string) =>
  one(scope, `"${name}" heading`, (node) => /^h[1-6]$/.test(tag(node)) && text(node) === name)

/** Each of these words is on the card, one after the other */
function assertInOrder(scope: FakeNode, words: string[]) {
  const all = text(scope)
  let from = 0
  for (const word of words) {
    const at = all.indexOf(word, from)
    assert.ok(at >= 0, `"${word}" is missing, or out of order, in: ${all}`)
    from = at + word.length
  }
}

/** A visitor's click: React hears it, and then a link does what a link does */
function click(target: FakeNode) {
  const path: FakeNode[] = []
  for (let node: FakeNode | null = target; node; node = node.parentNode) path.push(node)
  path.push(documentListeners)
  let stopped = false
  const event = {
    type: "click",
    target,
    currentTarget: target,
    bubbles: true,
    cancelable: true,
    defaultPrevented: false,
    eventPhase: 2,
    timeStamp: Date.now(),
    button: 0,
    detail: 1,
    clientX: 10,
    clientY: 10,
    preventDefault() {
      this.defaultPrevented = true
    },
    stopPropagation() {
      stopped = true
    },
  }
  const run = (node: FakeNode, capture: boolean) => {
    if (stopped) return
    event.currentTarget = node
    for (const listener of [...node.listeners]) {
      if (listener.type === "click" && listener.capture === capture) listener.fn.call(node, event)
    }
  }
  for (const node of [...path].reverse()) run(node, true)
  for (const node of path) run(node, false)

  const link = path.find((node) => node.nodeName === "A")
  const href = link?.href ?? link?.getAttribute("href")
  if (href && !event.defaultPrevented) opened.push(href)
}

const press = (node: FakeNode) => act(async () => click(node))

const pause = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)))

/** One chat reply of this type, in this theme, with the app modules loaded afresh so they read `content` */
async function withCard(theme: Theme, type: Card, run: (page: FakeNode) => void | Promise<void>) {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(join(root, "app") + sep)) delete require.cache[key]
  }
  // require, not import(): the app is loaded as CommonJS here, and must get these same copies
  const { MotionGlobalConfig } = load<typeof import("framer-motion")>("framer-motion")
  MotionGlobalConfig.skipAnimations = true
  const { createRoot } = load<typeof import("react-dom/client")>("react-dom/client")
  const { ThemeProvider } = load<typeof import("../app/components/ThemeProvider")>("../app/components/ThemeProvider")
  const { default: MessagesArea } = load<{ default: unknown }>("../app/components/chat/MessagesArea")

  const messages = [
    {
      id: "1",
      role: "assistant",
      content: "",
      timestamp: new Date(0),
      type,
      componentContext: { type, shown: true, userQuery: "q" },
    },
  ]
  const area = createElement(MessagesArea as unknown as ComponentType<Record<string, unknown>>, {
    messages,
    isLoading: false,
    messagesEndRef: { current: null },
    onSendMessage() {},
  })

  html.setAttribute("data-theme", theme)
  const container = make(1, "DIV")
  body.appendChild(container)
  const reactRoot = createRoot(container as unknown as Element)
  const log = console.log
  console.log = () => {} // MessagesArea logs every render
  opened.length = 0
  try {
    await act(async () => {
      const props = { initialTheme: theme, children: area }
      reactRoot.render(createElement(ThemeProvider, props))
    })
    await run(container)
  } finally {
    await act(async () => reactRoot.unmount())
    container.remove()
    console.log = log
  }
}

// --- stand-in content ---------------------------------------------------------------------------

// Values no component could have typed in by hand, so finding them proves they were read from content
const sample = {
  profile: {
    ...content.profile,
    name: "Zyxquill Vantablum",
    firstName: "Zyxquill",
    role: "Chief Kite Wrangler",
    tagline: "Quorvex tagline for the light card",
    age: 37,
    location: "Brindlemoor, Nowhere",
    email: "zyx@eval68.example",
    handle: "@zyxquill_68",
    photo: "/eval68/portrait.webp",
    tags: ["tagalpha", "tagbravo", "tagcharlie"],
    links: { Website: "https://eval68.example/site", GitHub: "https://eval68.example/git" },
    bio: "Vellichor bio first paragraph.\n\nVellichor bio second paragraph.",
    resume: {
      description: "Kites, strings and quorum",
      fileType: "DOCX",
      lastUpdated: "Mar 1999",
      fileSize: "4.2 MB",
      preview: "/eval68/preview.webp",
      file: "/eval68/zyxquill-cv.pdf",
    },
  },
  skills: [
    {
      title: "Kitecraft",
      icon: "code",
      items: [
        { name: "Bridling", icon: "terminal" },
        { name: "Spooling", icon: "database" },
      ],
    },
    { title: "Weather Lore", icon: "cloud", items: [{ name: "Cloud Reading", icon: "eye" }] },
  ],
  fun: {
    title: "Quorvex Expedition",
    photos: [
      { src: "/eval68/one.webp", alt: "Kite over the ridge", caption: "Wind at the summit" },
      { src: "/eval68/two.webp", alt: "Camp at dusk", caption: "Soup and string" },
    ],
  },
}

const useSample = () => void Object.assign(content, structuredClone(sample))

// --- C1 -----------------------------------------------------------------------------------------

test("C1: the light profile card has the photo, with the profile name as its alt", async () => {
  useSample()
  await withCard("light", "profile", (page) => {
    const card = byTestId(page, "profile-card")
    const photos = images(card)
    assert.equal(photos.length, 1, "expected one photo")
    assert.equal(photos[0].getAttribute("alt"), sample.profile.name)
    assert.equal(source(photos[0]), sample.profile.photo)
  })
})

test("C1: the light profile card reads name, age, location, role, tagline, bio, tags, in that order", async () => {
  useSample()
  await withCard("light", "profile", (page) => {
    const card = byTestId(page, "profile-card")
    const { name, location, role, tagline, tags } = sample.profile
    heading(card, name)
    assertInOrder(card, [
      name,
      "37 years old",
      location,
      role,
      tagline,
      "Vellichor bio first paragraph.",
      "Vellichor bio second paragraph.",
      ...tags,
    ])
    for (const tagName of tags) one(card, `"${tagName}" tag`, (node) => text(node) === tagName)
  })
})

// --- C2 -----------------------------------------------------------------------------------------

test('C2: the light skills card has the "Skills & Expertise" heading and each group with its icon', async () => {
  useSample()
  await withCard("light", "skills", (page) => {
    const card = byTestId(page, "skills-card")
    // A title, though not necessarily an <h*> element: match the innermost element that says it
    one(
      card,
      '"Skills & Expertise" title',
      (node) =>
        text(node) === "Skills & Expertise" && !elements(node).some((child) => text(child) === "Skills & Expertise"),
    )
    for (const group of sample.skills) {
      const title = heading(card, group.title)
      assert.ok(
        elements(title.parentNode!).some((node) => tag(node) === "svg"),
        `no icon beside "${group.title}"`,
      )
    }
  })
})

test("C2: every skill on the light card is a skill-chip with its name and an icon", async () => {
  useSample()
  await withCard("light", "skills", (page) => {
    const chips = elements(byTestId(page, "skills-card")).filter(
      (node) => node.getAttribute("data-testid") === "skill-chip",
    )
    assert.deepEqual(chips.map(text), ["Bridling", "Spooling", "Cloud Reading"])
    for (const chip of chips) {
      assert.equal(elements(chip).filter((node) => tag(node) === "svg").length, 1, `one icon in "${text(chip)}"`)
    }
  })
})

// --- C3 -----------------------------------------------------------------------------------------

test('C3: the light contact card has "Contacts", the handle, the email, then the social links in order', async () => {
  useSample()
  await withCard("light", "contact", (page) => {
    const card = byTestId(page, "contact-card")
    heading(card, "Contacts")
    assertInOrder(card, ["Contacts", sample.profile.handle, sample.profile.email, "Website", "GitHub"])
    const buttons = elements(card).filter((node) => tag(node) === "button")
    assert.deepEqual(buttons.map(nameOf), [sample.profile.email, "Website", "GitHub"])
  })
})

test("C3: on the light contact card the email opens mailto: and each link opens its address", async () => {
  useSample()
  await withCard("light", "contact", async (page) => {
    const card = byTestId(page, "contact-card")
    for (const [name, target] of [
      [sample.profile.email, `mailto:${sample.profile.email}`],
      ["Website", sample.profile.links.Website],
      ["GitHub", sample.profile.links.GitHub],
    ]) {
      opened.length = 0
      await press(button(card, name))
      assert.deepEqual(opened, [target], `what "${name}" opened`)
    }
  })
})

// --- C4 -----------------------------------------------------------------------------------------

test("C4: the light resume card has the preview, then title, description and file details", async () => {
  useSample()
  await withCard("light", "resume", (page) => {
    const card = byTestId(page, "resume-card")
    const previews = images(card)
    assert.equal(previews.length, 1, "expected one preview image")
    assert.equal(previews[0].getAttribute("alt"), "Resume Preview")
    assert.equal(source(previews[0]), sample.profile.resume.preview)

    const title = `${sample.profile.name}'s Resume`
    heading(card, title)
    assertInOrder(card, [title, sample.profile.resume.description, "DOCX"])
    // The spacing round the bullets may be margins, so spaces are left out of the comparison
    assert.ok(
      text(card).replace(/\s/g, "").includes("DOCX•UpdatedMar1999•4.2MB"),
      `no "DOCX • Updated Mar 1999 • 4.2 MB" in: ${text(card)}`,
    )
  })
})

test('C4: "Download resume" on the light card downloads the resume file, once', async () => {
  useSample()
  await withCard("light", "resume", async (page) => {
    await press(button(byTestId(page, "resume-card"), "Download resume"))
    assert.deepEqual(opened, [sample.profile.resume.file])
  })
})

test("C4: a click on the light resume card itself downloads the same file", async () => {
  useSample()
  await withCard("light", "resume", async (page) => {
    await press(images(byTestId(page, "resume-card"))[0])
    assert.deepEqual(opened, [sample.profile.resume.file])
  })
})

// --- C5 -----------------------------------------------------------------------------------------

test("C5: the light fun card has the title heading, then the panel with the photos", async () => {
  useSample()
  await withCard("light", "fun", (page) => {
    const title = heading(page, sample.fun.title)
    const panel = byTestId(page, "adventure-card")
    const all = elements(page)
    assert.ok(all.indexOf(title) < all.indexOf(panel), "the title comes after the panel")
    assert.deepEqual(
      images(panel).map((image) => [image.getAttribute("alt"), source(image)]),
      sample.fun.photos.map((photo) => [photo.alt, photo.src]),
    )
  })
})

test('C5: clicking a light photo opens the full-size view and "Close photo" closes it', async () => {
  useSample()
  await withCard("light", "fun", async (page) => {
    const second = sample.fun.photos[1]
    const closers = () => elements(page).filter((node) => nameOf(node) === "Close photo")
    const showing = () => images(page).filter((image) => image.getAttribute("alt") === second.alt).length
    assert.equal(closers().length, 0, "the full-size view is open before any click")

    await press(images(byTestId(page, "adventure-card"))[1])
    assert.equal(closers().length, 1, 'no "Close photo" button after clicking a photo')
    assert.equal(showing(), 2, "the clicked photo is not shown full size")

    await press(closers()[0])
    for (let tries = 0; closers().length > 0 && tries < 50; tries++) await pause()
    assert.equal(closers().length, 0, "the full-size view is still open")
    assert.equal(showing(), 1)
  })
})

// --- C6 -----------------------------------------------------------------------------------------

const ROOTS: Record<Card, string> = {
  profile: "profile-card",
  skills: "skills-card",
  contact: "contact-card",
  resume: "resume-card",
  fun: "adventure-card",
}

for (const theme of ["light", "dark"] as const) {
  test(`C6: in ${theme} all five cards render examples/starter-content`, async () => {
    const { loadContent } = (await import("../scripts/load-content.mjs" as string)) as {
      loadContent: (dir: string) => { content: typeof content }
    }
    const starter = loadContent(join(root, "examples/starter-content/content")).content
    Object.assign(content, starter)
    const { profile, skills, fun } = starter

    const wanted: Record<Card, string[]> = {
      profile: [profile.name, profile.location, profile.role],
      skills: skills.flatMap((group) => [group.title, ...group.items.map((item) => item.name)]),
      contact: [profile.handle, profile.email, ...Object.keys(profile.links)],
      resume: [`${profile.name}'s Resume`, profile.resume.description, profile.resume.lastUpdated],
      fun: [fun.photos[0].caption!],
    }
    for (const type of Object.keys(ROOTS) as Card[]) {
      await withCard(theme, type, (page) => {
        const card = byTestId(page, ROOTS[type])
        for (const word of wanted[type]) assert.ok(text(card).includes(word), `${type}: "${word}" is missing`)
        if (type === "profile") assert.ok(!text(card).includes("years old"), "an age is shown, but content has none")
        if (type === "fun") heading(page, fun.title)
      })
    }
  })
}
