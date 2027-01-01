// Correctness evals for issue #65 (evals/65/spec.md): C1, C2, C3 and C5.
// C4 and C6 need real pages, so the e2e suites cover them, together with the <html> the server sends.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import postcss, { type Rule } from "postcss"
import { act, createElement } from "react"
import config from "../portfolio.config"

// Loaded inside each test, so that a missing module fails the tests that need it and no others
const theme = () => import("../app/lib/theme")
const provider = () => import("../app/components/ThemeProvider")

/** Just enough of `document` to record what was written to the cookie and to <html> */
function fakeDocument() {
  const writes: string[] = []
  const dataset: Record<string, string> = {}
  const doc = {
    nodeType: 9,
    set cookie(value: string) {
      writes.push(value)
    },
    get cookie() {
      return writes.map((write) => write.split(";")[0]).join("; ")
    },
    documentElement: {
      dataset,
      setAttribute(name: string, value: string) {
        if (name.startsWith("data-")) dataset[name.slice(5)] = value
      },
      getAttribute: (name: string) => dataset[name.slice(5)] ?? null,
    },
    activeElement: null,
    addEventListener() {},
    removeEventListener() {},
  }
  return { doc, writes, dataset }
}

/** "a=b; Path=/; SameSite=Lax" as a lower-cased attribute map. Attribute order and case do not matter */
function parseCookie(assignment: string) {
  const [pair, ...attributes] = assignment.split(";").map((part) => part.trim()).filter(Boolean)
  return {
    pair,
    attributes: Object.fromEntries(
      attributes.map((attribute) => {
        const [name, value = ""] = attribute.split("=")
        return [name.toLowerCase(), value.toLowerCase()]
      }),
    ),
  }
}

function assertThemeCookie(assignment: string, expected: "light" | "dark") {
  const { pair, attributes } = parseCookie(assignment)
  assert.equal(pair, `theme=${expected}`)
  assert.equal(attributes.path, "/")
  assert.equal(attributes["max-age"], "31536000")
  assert.equal(attributes.samesite, "lax")
}

/**
 * Renders ThemeProvider with React itself. The only child renders nothing, so React never has to
 * create a DOM node and a stand-in container is enough.
 */
async function withProvider(
  initialTheme: "light" | "dark",
  run: (current: () => { theme: string; setTheme: (next: "light" | "dark") => void }, dom: ReturnType<typeof fakeDocument>) => Promise<void>,
) {
  const { ThemeProvider, useTheme } = await provider()
  const { createRoot } = await import("react-dom/client")
  const dom = fakeDocument()
  dom.dataset.theme = initialTheme // what the server rendered
  const globals = globalThis as Record<string, unknown>
  const names = ["document", "window", "IS_REACT_ACT_ENVIRONMENT"]
  const saved = names.map((name) => Object.getOwnPropertyDescriptor(globals, name))
  const values = [dom.doc, { document: dom.doc, HTMLIFrameElement: class {} }, true]
  names.forEach((name, i) => Object.defineProperty(globals, name, { value: values[i], configurable: true, writable: true }))

  let seen: ReturnType<typeof useTheme> | undefined
  function Probe() {
    seen = useTheme()
    return null
  }
  const container = { nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: dom.doc, addEventListener() {}, removeEventListener() {} }
  const root = createRoot(container as unknown as Element)
  try {
    await act(async () => {
      // A variable, because `children` is a required prop for the types and lint bans it inline
      const props = { initialTheme, children: createElement(Probe) }
      root.render(createElement(ThemeProvider, props))
    })
    await run(() => {
      assert.ok(seen, "the child of ThemeProvider was not rendered")
      return seen
    }, dom)
  } finally {
    await act(async () => root.unmount())
    names.forEach((name, i) => {
      const before = saved[i]
      if (before) Object.defineProperty(globals, name, before)
      else delete globals[name]
    })
  }
}

// C1

test('C1: this site\'s config has defaultTheme "dark"', () => {
  assert.equal(config.defaultTheme, "dark")
})

test('C1: themeSchema accepts "light" and "dark" and no third value', async () => {
  const { themeSchema } = await theme()
  assert.equal(themeSchema.parse("light"), "light")
  assert.equal(themeSchema.parse("dark"), "dark")
  assert.equal(themeSchema.safeParse("system").success, false)
})

test("C1: the configured defaultTheme passes themeSchema", async () => {
  const { themeSchema } = await theme()
  assert.equal(themeSchema.parse(config.defaultTheme), "dark")
})

// C2

test('C2: the cookie is named "theme"', async () => {
  const { THEME_COOKIE } = await theme()
  assert.equal(THEME_COOKIE, "theme")
})

test("C2: a light or dark cookie wins over the default", async () => {
  const { resolveTheme } = await theme()
  assert.equal(resolveTheme("light", "dark"), "light")
  assert.equal(resolveTheme("dark", "light"), "dark")
})

test("C2: with no cookie the default is used", async () => {
  const { resolveTheme } = await theme()
  assert.equal(resolveTheme(undefined, "dark"), "dark")
  assert.equal(resolveTheme(undefined, "light"), "light")
})

test("C2: any other cookie value gives the default", async () => {
  const { resolveTheme } = await theme()
  assert.equal(resolveTheme("blue", "dark"), "dark")
  assert.equal(resolveTheme("blue", "light"), "light")
})

// C3

test("C3: themeCookie lasts a year, covers the whole site and is SameSite=Lax", async () => {
  const { themeCookie } = await theme()
  assertThemeCookie(themeCookie("light"), "light")
  assertThemeCookie(themeCookie("dark"), "dark")
})

test("C3: applyTheme writes the cookie and data-theme on the given document", async () => {
  const { applyTheme, themeCookie } = await theme()
  const { doc, writes, dataset } = fakeDocument()
  applyTheme("light", doc as unknown as Document)
  assert.deepEqual(writes, [themeCookie("light")])
  assert.equal(dataset.theme, "light")
})

test("C3: applyTheme uses the global document when none is given", async () => {
  const { applyTheme, themeCookie } = await theme()
  const { doc, writes, dataset } = fakeDocument()
  const saved = Object.getOwnPropertyDescriptor(globalThis, "document")
  Object.defineProperty(globalThis, "document", { value: doc, configurable: true, writable: true })
  try {
    applyTheme("dark")
  } finally {
    if (saved) Object.defineProperty(globalThis, "document", saved)
    else delete (globalThis as { document?: unknown }).document
  }
  assert.deepEqual(writes, [themeCookie("dark")])
  assert.equal(dataset.theme, "dark")
})

test("C3: useTheme gives the initialTheme of the provider", async () => {
  for (const initial of ["light", "dark"] as const) {
    await withProvider(initial, async (current) => {
      assert.equal(current().theme, initial)
    })
  }
})

test("C3: setTheme changes theme, writes the cookie and updates data-theme, both ways", async () => {
  await withProvider("dark", async (current, { writes, dataset }) => {
    for (const next of ["light", "dark"] as const) {
      await act(async () => current().setTheme(next))
      assert.equal(current().theme, next)
      assert.equal(dataset.theme, next)
      assertThemeCookie(writes.at(-1) ?? "", next)
    }
  })
})

// C5

/** Custom properties that globals.css gives <html data-theme="dark" data-accent="..."> */
function darkTokens(accent: string) {
  const css = readFileSync(join(__dirname, "..", "app", "globals.css"), "utf8")
  const matching = [":root", "html", ".dark", '[data-theme="dark"]', `[data-accent="${accent}"]`]
  const parts = /:not\([^)]*\)|:root|html|\.[\w-]+|\[[^\]]*\]/g

  /** Specificity of the selector if it matches <html> in the dark theme, otherwise undefined */
  function specificity(selector: string): number | undefined {
    const compound = selector.replace(/'/g, '"').replace(/=([\w-]+)\]/g, '="$1"]').trim()
    const found = compound.match(parts) ?? []
    if (found.join("") !== compound) return undefined
    let score = 0
    for (const part of found) {
      const negated = /^:not\((.*)\)$/.exec(part)?.[1]
      if (negated ? matching.includes(negated) : !matching.includes(part)) return undefined
      score += part === "html" ? 1 : 10
    }
    return score
  }

  const declarations: { name: string; value: string; score: number }[] = []
  postcss.parse(css).walkRules((rule: Rule) => {
    // Rules under a media or feature query only apply some of the time
    for (let at = rule.parent; at && at.type !== "root"; at = at.parent) {
      if (at.type === "atrule" && "name" in at && at.name !== "layer") return
    }
    const scores = rule.selectors.map(specificity).filter((score) => score !== undefined)
    if (!scores.length) return
    rule.walkDecls((decl) => {
      declarations.push({ name: decl.prop, value: decl.value, score: Math.max(...scores) })
    })
  })

  // Stable sort: at equal specificity the later rule still wins
  const tokens = new Map(declarations.sort((a, b) => a.score - b.score).map((d) => [d.name, d.value]))
  const resolve = (value: string): string =>
    value.replace(/var\((--[\w-]+)\)/g, (whole, name) => (tokens.has(name) ? resolve(tokens.get(name)!) : whole))
  return (name: string) => {
    const value = tokens.get(name)
    return value === undefined ? undefined : resolve(value).toLowerCase().replace(/\s+/g, " ")
  }
}

test("C5: the dark theme keeps --page-bg #141517", () => {
  assert.equal(darkTokens("blue")("--page-bg"), "#141517")
})

test("C5: the dark theme keeps every other design token", () => {
  const token = darkTokens("blue")
  const expected = {
    "color-scheme": "dark",
    "--surface": "rgba(27, 30, 33, 0.88)",
    "--hairline": "rgba(255, 255, 255, 0.05)",
    "--surface-shadow": "inset 0 0 0 1px rgba(255, 255, 255, 0.05)",
    "--elevated": "rgba(255, 255, 255, 0.08)",
    "--text-primary": "#ffffff",
    "--text-secondary": "#9da0a6",
    "--text-muted": "#71757e",
    "--accent": "#0071e3",
    "--link": "#3b82f6",
    "--available": "#4ade80",
    "--available-bg": "rgba(34, 197, 94, 0.12)",
    "--destructive": "#dc2626",
    "--radius-8": "8px",
    "--radius-12": "12px",
    "--radius-16": "16px",
    "--radius-24": "24px",
    "--radius-28": "28px",
    "--radius-32": "32px",
  }
  assert.deepEqual(Object.fromEntries(Object.keys(expected).map((name) => [name, token(name)])), expected)
})

test("C5: the violet and teal accents still apply in the dark theme", () => {
  const violet = darkTokens("violet")
  const teal = darkTokens("teal")
  assert.deepEqual([violet("--accent"), violet("--link")], ["#7c3aed", "#a78bfa"])
  assert.deepEqual([teal("--accent"), teal("--link")], ["#0f766e", "#2dd4bf"])
})
