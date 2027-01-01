// Edge cases for #65 (theme cookie, data-theme, useTheme). Expected values come from evals/65/spec.md.
// Modules are imported inside each test, so a missing one fails that test and not the whole file.
import assert from "node:assert/strict"
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { PassThrough } from "node:stream"
import { test, type TestContext } from "node:test"
import { pathToFileURL } from "node:url"
import { createElement, type ComponentProps } from "react"
import { renderToStaticMarkup } from "react-dom/server"

const root = join(__dirname, "..")
const themes = ["light", "dark"] as const

// Near misses of the two valid values, plus the usual hostile input
const junk = [
  "",
  " ",
  "Light",
  "DARK",
  " light",
  "dark ",
  "light\n",
  "lightdark",
  "light,dark",
  '"light"',
  "system",
  "auto",
  "undefined",
  "null",
  "__proto__",
  "constructor",
  "toString",
  "🌙",
  "dàrk",
  "<script>alert(1)</script>",
  "light; Domain=evil.example",
  "x".repeat(10_000),
]

const lib = () => import("../app/lib/theme")

// A stand-in for `document` that remembers every cookie assignment
function fakeDocument() {
  const writes: string[] = []
  const dataset: Record<string, string> = {}
  const doc = {
    documentElement: { dataset },
    set cookie(value: string) {
      writes.push(value)
    },
    get cookie() {
      return ""
    },
  }
  return { doc: doc as unknown as Document, writes, dataset }
}

function useGlobalDocument(t: TestContext, doc: Document) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document")
  Object.defineProperty(globalThis, "document", { value: doc, configurable: true, writable: true })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "document", previous)
    else Reflect.deleteProperty(globalThis, "document")
  })
}

function assertThemeCookie(cookie: string, theme: string) {
  const [pair, ...attributes] = cookie.split(";").map((part) => part.trim())
  assert.equal(pair, `theme=${theme}`)
  const lower = attributes.filter(Boolean).map((part) => part.toLowerCase())
  for (const wanted of ["path=/", "max-age=31536000", "samesite=lax"]) {
    assert.ok(lower.includes(wanted), `"${cookie}" lacks ${wanted}`)
  }
  // Whole site on this host only; HttpOnly would stop the browser storing it from script
  assert.ok(!lower.some((part) => part.startsWith("domain=") || part === "httponly"), cookie)
}

// Renders the provider once on the server and hands back what useTheme() returned
async function readContext(initialTheme: "light" | "dark") {
  const { ThemeProvider, useTheme } = await import("../app/components/ThemeProvider")
  type Value = ReturnType<typeof useTheme>
  const seen: Value[] = []
  function Probe({ onRead }: { onRead: (value: Value) => void }) {
    const value = useTheme()
    onRead(value)
    return createElement("span", null, value.theme)
  }
  // The child goes in as the third argument, which the props type alone does not account for
  const props = { initialTheme } as ComponentProps<typeof ThemeProvider>
  const probe = createElement(Probe, { onRead: (value) => seen.push(value) })
  const html = renderToStaticMarkup(createElement(ThemeProvider, props, probe))
  assert.ok(seen[0], "useTheme() was never called")
  return { html, value: seen[0] }
}

test("C1: themeSchema rejects near misses, hostile strings and non-strings", async () => {
  const { themeSchema } = await lib()
  for (const value of [...junk, undefined, null, 0, 1, true, {}, [], ["dark"]]) {
    assert.equal(themeSchema.safeParse(value).success, false, `accepted ${JSON.stringify(value)?.slice(0, 60)}`)
  }
})

test("C1: themeSchema returns light and dark unchanged, and the configured default passes it", async () => {
  const { themeSchema } = await lib()
  for (const theme of themes) assert.equal(themeSchema.parse(theme), theme)

  const config = (await import("../portfolio.config")).default as { defaultTheme?: unknown }
  assert.equal(themeSchema.parse(config.defaultTheme), "dark")
})

test("C2: resolveTheme falls back for a missing or invalid cookie, whichever the default is", async () => {
  const { resolveTheme } = await lib()
  for (const fallback of themes) {
    for (const value of [undefined, ...junk]) {
      assert.equal(resolveTheme(value, fallback), fallback, `value ${JSON.stringify(value)?.slice(0, 60)}`)
    }
  }
})

test("C2: resolveTheme lets a valid cookie beat the opposite default", async () => {
  const { resolveTheme } = await lib()
  assert.equal(resolveTheme("light", "dark"), "light")
  assert.equal(resolveTheme("dark", "light"), "dark")
})

test("C3: the cookie string is theme, whole site, one year, SameSite=Lax", async () => {
  const { THEME_COOKIE, themeCookie } = await lib()
  assert.equal(THEME_COOKIE, "theme")
  for (const theme of themes) assertThemeCookie(themeCookie(theme), theme)
})

test("C3: rapid repeated applyTheme calls leave the last choice in both the cookie and data-theme", async () => {
  const { applyTheme } = await lib()
  const { doc, writes, dataset } = fakeDocument()
  const clicks = Array.from({ length: 51 }, (_, i) => themes[i % 2])
  for (const theme of clicks) applyTheme(theme, doc)

  assert.equal(writes.length, clicks.length)
  assertThemeCookie(writes.at(-1)!, "light")
  assert.equal(dataset.theme, "light")
})

test("C3: applyTheme twice with the same theme stays put and still refreshes the cookie", async () => {
  const { applyTheme } = await lib()
  const { doc, writes, dataset } = fakeDocument()
  applyTheme("light", doc)
  applyTheme("light", doc)

  assert.equal(dataset.theme, "light")
  assert.equal(writes.length, 2)
  for (const cookie of writes) assertThemeCookie(cookie, "light")
})

test("C3: applyTheme writes to the document it is given, not the global one", async (t) => {
  const { applyTheme } = await lib()
  const page = fakeDocument()
  const other = fakeDocument()
  useGlobalDocument(t, page.doc)

  applyTheme("light", other.doc)

  assert.equal(other.dataset.theme, "light")
  assert.deepEqual(page.writes, [])
  assert.equal(page.dataset.theme, undefined)
})

test("C3: ThemeProvider renders on the server, without a document, with the initial theme", async () => {
  assert.equal(typeof document, "undefined")
  for (const theme of themes) {
    const { html, value } = await readContext(theme)
    assert.match(html, new RegExp(`>${theme}<`))
    assert.equal(value.theme, theme)
    assert.equal(typeof value.setTheme, "function")
  }
})

test("C3: setTheme from useTheme writes the cookie and data-theme, also when called repeatedly", async (t) => {
  const { value } = await readContext("dark")
  const { doc, writes, dataset } = fakeDocument()
  useGlobalDocument(t, doc)

  value.setTheme("light")
  assert.equal(dataset.theme, "light")
  assertThemeCookie(writes.at(-1)!, "light")

  value.setTheme("light")
  value.setTheme("dark")
  assert.equal(dataset.theme, "dark")
  assertThemeCookie(writes.at(-1)!, "dark")
})

// The clone is loaded rather than searched as text, so defaultTheme may be defined any way
test("C6: setup on a starter-content clone keeps the configured, valid defaultTheme", async (t) => {
  const { runSetup } = await import("../scripts/setup.mjs")
  const { themeSchema } = await lib()
  const original = (await import("../portfolio.config")).default as { defaultTheme?: unknown }

  const dir = mkdtempSync(join(tmpdir(), "eval65-setup-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  cpSync(join(root, "examples", "starter-content"), join(dir, "examples", "starter-content"), { recursive: true })
  cpSync(join(root, "portfolio.config.ts"), join(dir, "portfolio.config.ts"))
  // Whatever the config imports has to resolve from the clone as well
  cpSync(join(root, "app"), join(dir, "app"), { recursive: true })
  symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), "dir")
  mkdirSync(join(dir, "content"))

  const input = new PassThrough()
  const output = new PassThrough()
  output.resume()
  // replace content, name, role, no email or links, a dummy key
  input.end(["y", "Zoë 🌙 <b>", "Engineer", "", "", "", "", "dummy-key-for-tests"].join("\n") + "\n")
  await runSetup({ root: dir, input, output })

  const written = await import(pathToFileURL(join(dir, "portfolio.config.ts")).href)
  const config = written.default?.default ?? written.default
  assert.equal(themeSchema.parse(config.defaultTheme), original.defaultTheme)
})
