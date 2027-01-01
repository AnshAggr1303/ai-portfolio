// Correctness evals for issue #66 (evals/66/spec.md): C3, C4 and C5.
// C1 (the two looks) and C2 (where the switch sits) are layout and paint, so the e2e suite covers them.
// So are the parts of C3 and C5 that need a real browser: reload, chat messages, Tab, keys, focus ring.
//
// There is no DOM library here, so the switch is rendered by React itself into a small stand-in DOM
// and clicked with an event that travels the tree as a browser's would.
import assert from "node:assert/strict"
import { test } from "node:test"
import { act, createElement } from "react"

type Theme = "light" | "dark"
type Listener = { type: string; fn: (event: unknown) => void; capture: boolean }

// A stylesheet imported by the component means nothing to Node
;(require as unknown as { extensions: Record<string, (m: { exports: unknown }) => void> }).extensions[".css"] = (m) => {
  m.exports = new Proxy({}, { get: (_, name) => (name === "__esModule" ? false : String(name)) })
}

// --- stand-in DOM -----------------------------------------------------------------------------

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
  dataset: Record<string, string>
  offsetWidth = 64
  offsetHeight = 32
  offsetLeft = 900
  offsetTop = 24

  constructor(
    public nodeType: number,
    public nodeName: string,
  ) {
    const attributes = this.attributes
    const key = (name: string) => `data-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`
    this.dataset = new Proxy({} as Record<string, string>, {
      get: (_, name) => attributes.get(key(String(name))),
      set: (_, name, value) => {
        attributes.set(key(String(name)), String(value))
        return true
      },
    })
  }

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
    if (value) {
      const text = new FakeNode(3, "#text")
      text.nodeValue = value
      this.appendChild(text)
    }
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
  getBoundingClientRect() {
    return { x: 900, y: 24, left: 900, top: 24, width: 64, height: 32, right: 964, bottom: 56 }
  }
  animate() {
    return { finished: Promise.resolve(), ready: Promise.resolve(), cancel() {}, finish() {}, addEventListener() {} }
  }
  getAnimations() {
    return []
  }
  focus() {}
  blur() {}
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

const cookieWrites: string[] = []
const documentListeners = new FakeNode(9, "#document")
const html = new FakeNode(1, "HTML")
const body = new FakeNode(1, "BODY")
const head = new FakeNode(1, "HEAD")
html.appendChild(head)
html.appendChild(body)

function make(nodeType: number, name: string) {
  const node = new FakeNode(nodeType, name)
  node.ownerDocument = fakeDocument
  return node
}

const fakeDocument = {
  nodeType: 9,
  nodeName: "#document",
  documentElement: html,
  body,
  head,
  activeElement: body,
  startViewTransition: undefined as undefined | ((update: unknown) => unknown),
  set cookie(value: string) {
    cookieWrites.push(value)
  },
  get cookie() {
    return cookieWrites.map((write) => write.split(";")[0]).join("; ")
  },
  createElement: (tag: string) => make(1, tag.toUpperCase()),
  createElementNS: (namespace: string, tag: string) => Object.assign(make(1, tag), { namespaceURI: namespace }),
  createTextNode: (text: string) => Object.assign(make(3, "#text"), { nodeValue: text }),
  createComment: (text: string) => Object.assign(make(8, "#comment"), { nodeValue: text }),
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: documentListeners.addEventListener.bind(documentListeners),
  removeEventListener: documentListeners.removeEventListener.bind(documentListeners),
  defaultView: undefined as unknown,
}
for (const node of [html, body, head]) node.ownerDocument = fakeDocument

let reducedMotion = false
const motionListeners = new Set<(event: unknown) => void>()

function matchMedia(query: string) {
  const isMotion = query.includes("prefers-reduced-motion")
  const listen = (fn: (event: unknown) => void) => void (isMotion && motionListeners.add(fn))
  return {
    media: query,
    get matches() {
      // "(prefers-reduced-motion: no-preference)" is the opposite question
      return isMotion && (query.includes("no-preference") ? !reducedMotion : reducedMotion)
    },
    addEventListener: (_: string, fn: (event: unknown) => void) => listen(fn),
    removeEventListener: (_: string, fn: (event: unknown) => void) => void motionListeners.delete(fn),
    addListener: listen,
    removeListener: (fn: (event: unknown) => void) => void motionListeners.delete(fn),
  }
}

const browser = {
  document: fakeDocument,
  navigator: { userAgent: "node" },
  matchMedia,
  innerWidth: 1280,
  innerHeight: 800,
  devicePixelRatio: 1,
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  requestAnimationFrame: (fn: (time: number) => void) => setTimeout(() => fn(0), 0),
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
}
fakeDocument.defaultView = browser
// Set before react-dom is first loaded: it looks for a DOM once, at load
for (const [name, value] of Object.entries({ ...browser, window: browser, IS_REACT_ACT_ENVIRONMENT: true })) {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
}

// --- helpers ----------------------------------------------------------------------------------

function descendants(node: FakeNode): FakeNode[] {
  return node.childNodes.flatMap((child) => [child, ...descendants(child)])
}

const byTestId = (root: FakeNode, id: string) => descendants(root).filter((node) => node.getAttribute("data-testid") === id)

/** Capture from the document down to the target, then bubble back up */
function click(target: FakeNode) {
  const path: FakeNode[] = []
  for (let node: FakeNode | null = target; node; node = node.parentNode) path.push(node)
  path.push(documentListeners)
  let stopped = false
  const event = {
    type: "click",
    target,
    currentTarget: target as FakeNode,
    bubbles: true,
    cancelable: true,
    defaultPrevented: false,
    eventPhase: 2,
    timeStamp: Date.now(),
    button: 0,
    detail: 1,
    clientX: 932,
    clientY: 40,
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
}

interface Rendered {
  container: FakeNode
  button: () => FakeNode
  click: () => Promise<void>
}

/** <ThemeProvider initialTheme><ThemeSwitch /></ThemeProvider>, on a page the server rendered in that theme */
async function withSwitch(initialTheme: Theme, run: (page: Rendered) => Promise<void>) {
  const { default: ThemeSwitch } = await import("../app/components/ThemeSwitch")
  const { ThemeProvider } = await import("../app/components/ThemeProvider")
  const { createRoot } = await import("react-dom/client")

  cookieWrites.length = 0
  html.setAttribute("data-theme", initialTheme)
  const container = make(1, "DIV")
  body.appendChild(container)
  const root = createRoot(container as unknown as Element)
  const button = () => {
    const found = byTestId(container, "theme-switch")
    assert.equal(found.length, 1, 'expected one element with data-testid="theme-switch"')
    return found[0]
  }
  try {
    await act(async () => {
      // A variable, because `children` is a required prop for the types and lint bans it inline
      const props = { initialTheme, children: createElement(ThemeSwitch) }
      root.render(createElement(ThemeProvider, props))
    })
    await run({ container, button, click: () => act(async () => click(button())) })
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
}

function setReducedMotion(on: boolean) {
  reducedMotion = on
  for (const listener of motionListeners) listener({ matches: on })
}

/** A startViewTransition that holds the update back until the test runs it, as a browser does */
function stubViewTransition() {
  const calls: (() => unknown)[] = []
  let done = () => {}
  const finished = new Promise<void>((resolve) => (done = resolve))
  fakeDocument.startViewTransition = function (this: unknown, argument: unknown) {
    assert.equal(this, fakeDocument, "startViewTransition must be called on document, or a browser throws")
    const update = typeof argument === "function" ? argument : (argument as { update: () => unknown }).update
    calls.push(update as () => unknown)
    return { ready: finished, finished, updateCallbackDone: finished, skipTransition() {} }
  }
  return {
    calls,
    async runUpdate() {
      await act(async () => {
        await calls[0]()
        done()
      })
    },
  }
}

const theme = () => html.getAttribute("data-theme")

function assertThemeCookie(expected: Theme) {
  const [pair, ...attributes] = (cookieWrites.at(-1) ?? "").split(";").map((part) => part.trim())
  assert.equal(pair, `theme=${expected}`)
  assert.ok(
    attributes.some((a) => a.toLowerCase() === "max-age=31536000"),
    `the theme cookie should last one year, got: ${cookieWrites.at(-1)}`,
  )
}

test.beforeEach(() => {
  fakeDocument.startViewTransition = undefined
  setReducedMotion(false)
})

// --- C3 ---------------------------------------------------------------------------------------

test("C3: a click in dark sets data-theme to light and writes the theme cookie for a year", async () => {
  await withSwitch("dark", async (page) => {
    await page.click()
    assert.equal(theme(), "light")
    assertThemeCookie("light")
  })
})

test("C3: a click in light sets data-theme to dark and writes the theme cookie for a year", async () => {
  await withSwitch("light", async (page) => {
    await page.click()
    assert.equal(theme(), "dark")
    assertThemeCookie("dark")
  })
})

test("C3: four clicks alternate light, dark, light, dark, with the cookie in step", async () => {
  await withSwitch("dark", async (page) => {
    for (const expected of ["light", "dark", "light", "dark"] as const) {
      await page.click()
      assert.equal(theme(), expected)
      assertThemeCookie(expected)
    }
  })
})

test("C3: the cookie a click writes gives the same theme on the next load", async () => {
  const { resolveTheme } = await import("../app/lib/theme")
  await withSwitch("dark", async (page) => {
    await page.click()
    const value = /^theme=([^;]*)/.exec(cookieWrites.at(-1) ?? "")?.[1]
    assert.equal(resolveTheme(value, "dark"), "light")
  })
})

// --- C4 ---------------------------------------------------------------------------------------

test("C4: with startViewTransition, a click calls it once and changes the theme inside it", async () => {
  const transition = stubViewTransition()
  await withSwitch("dark", async (page) => {
    await page.click()
    assert.equal(transition.calls.length, 1)
    assert.equal(theme(), "dark", "the theme changed outside the view transition")
    await transition.runUpdate()
    assert.equal(theme(), "light")
    assert.equal(page.button().getAttribute("aria-label"), "Switch to dark theme")
    assertThemeCookie("light")
    assert.equal(transition.calls.length, 1)
  })
})

test("C4: without startViewTransition, the theme swaps at once", async () => {
  await withSwitch("dark", async (page) => {
    await page.click()
    assert.equal(theme(), "light")
  })
})

test("C4: with Reduce Motion, the theme swaps at once and startViewTransition is not called", async () => {
  const transition = stubViewTransition()
  setReducedMotion(true)
  await withSwitch("dark", async (page) => {
    await page.click()
    assert.equal(theme(), "light")
    assert.equal(transition.calls.length, 0)
  })
})

// --- C5 ---------------------------------------------------------------------------------------

test('C5: the switch is one <button type="button">', async () => {
  await withSwitch("dark", async (page) => {
    const buttons = descendants(page.container).filter((node) => node.nodeName === "BUTTON")
    assert.equal(buttons.length, 1)
    assert.equal(buttons[0], page.button())
    assert.equal(buttons[0].getAttribute("type"), "button")
  })
})

test('C5: in light the label is "Switch to dark theme"', async () => {
  await withSwitch("light", async (page) => {
    assert.equal(page.button().getAttribute("aria-label"), "Switch to dark theme")
  })
})

test('C5: in dark the label is "Switch to light theme"', async () => {
  await withSwitch("dark", async (page) => {
    assert.equal(page.button().getAttribute("aria-label"), "Switch to light theme")
  })
})

test("C5: the label updates after each click", async () => {
  await withSwitch("dark", async (page) => {
    await page.click()
    assert.equal(page.button().getAttribute("aria-label"), "Switch to dark theme")
    await page.click()
    assert.equal(page.button().getAttribute("aria-label"), "Switch to light theme")
  })
})

test("C5: the knob and the icons are hidden from assistive tech, in both themes", async () => {
  for (const initial of ["light", "dark"] as const) {
    await withSwitch(initial, async (page) => {
      const button = page.button()
      const hidden = (node: FakeNode) => {
        for (let at: FakeNode | null = node; at && at !== button; at = at.parentNode) {
          if (at.getAttribute("aria-hidden") === "true") return true
        }
        return false
      }
      const knobs = byTestId(button, "theme-switch-knob")
      assert.equal(knobs.length, 1, 'expected data-testid="theme-switch-knob" inside the button')
      assert.ok(hidden(knobs[0]), "the knob is not aria-hidden")
      for (const icon of descendants(button).filter((node) => ["svg", "IMG"].includes(node.nodeName))) {
        assert.ok(hidden(icon), `an icon (<${icon.localName}>) is not aria-hidden`)
      }
    })
  }
})
