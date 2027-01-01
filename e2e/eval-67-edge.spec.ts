// Browser edge cases for #67 (classic landing and chat shell). Expected values come from
// evals/67/spec.md. The chat API is always mocked.
import AxeBuilder from "@axe-core/playwright"
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test"
import { content } from "../generated/content"
import config from "../portfolio.config"
import { MAX_MESSAGE_CHARS } from "../app/lib/chatLimits"

const BASE = "http://localhost:3100"
const REPLY = "Mocked reply."
const ERRORISH = /sorry|try again|trouble|too many|went wrong/i

// A light screen that still draws glass is very slow on CI
test.beforeEach(() => {
  test.slow()
})

const setTheme = (context: BrowserContext, value: string) =>
  context.addCookies([{ name: "theme", value, url: BASE, sameSite: "Lax" }])

const switchOf = (page: Page) => page.getByTestId("theme-switch")
const landingInput = (page: Page) => page.getByRole("textbox", { name: "Ask me anything" })
const composerInput = (page: Page) => page.getByPlaceholder("Ask me anything", { exact: true })
const send = (page: Page) => page.getByRole("button", { name: "Send message" })
const bubbles = (page: Page) => page.getByTestId("user-bubble")
const webgl = (page: Page) => page.locator('[data-glass="webgl"]')

const tiles = (["Me", "Projects", "Skills", "Fun", "Contact"] as const).filter(
  (name) =>
    config.sections[({ Me: "profile", Projects: "projects", Skills: "skills", Fun: "fun", Contact: "contact" } as const)[name]],
)
const tile = (page: Page, name: string) => page.getByRole("button", { name, exact: true })

// Records the message of every request the page sends
async function mockChat(page: Page, reply = REPLY) {
  const sent: string[] = []
  await page.route("**/api/chat", (route) => {
    sent.push(route.request().postDataJSON().message)
    return route.fulfill({ json: { response: reply } })
  })
  return sent
}

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  return errors
}

// A click before hydration does nothing, so wait for the scripts to arrive
async function open(page: Page, path: string) {
  await page.goto(path)
  await expect(switchOf(page)).toBeVisible({ timeout: 20_000 })
  await page.waitForLoadState("networkidle")
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

async function box(locator: Locator) {
  const result = await locator.boundingBox()
  expect(result).not.toBeNull()
  return result!
}

async function expectInside(page: Page, locator: Locator, what: string) {
  const { x, width } = await box(locator)
  expect(x, what).toBeGreaterThanOrEqual(0)
  expect(x + width, what).toBeLessThanOrEqual(page.viewportSize()!.width + 0.5)
}

// The first colour behind an element, as 0-255 channels whatever CSS syntax it was written in
const backdrop = (locator: Locator) =>
  locator.evaluate((element) => {
    const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!
    for (let node: Element | null = element; node; node = node.parentElement) {
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = getComputedStyle(node).backgroundColor
      context.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data
      if (a > 200) return [r, g, b]
    }
    return [255, 255, 255]
  })

async function expectNoSerious(page: Page, where: string, rules?: string[]) {
  await page.evaluate(() => document.fonts.ready)
  // Entrance fades would be measured as low contrast, so let them finish
  await page.waitForTimeout(1500)
  const axe = new AxeBuilder({ page })
  const { violations } = await (rules ? axe.withRules(rules) : axe).analyze()
  const serious = violations
    .filter(({ impact }) => impact === "serious" || impact === "critical")
    .map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`)
  expect(serious, where).toEqual([])
}

// ---------- C2 ----------

for (const width of [1280, 320]) {
  test(`C2: at ${width}px the logo tile is a loaded, white 80-96px square above the greeting`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width, height: 700 })
    await setTheme(context, "light")
    await open(page, "/")

    const logoTile = page.getByTestId("logo-tile")
    await expect(logoTile).toBeVisible()
    const image = logoTile.locator("img")
    await expect(image).toHaveCount(1)
    expect(decodeURIComponent((await image.getAttribute("src"))!)).toContain(config.logo.light)
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)

    // Polled: the hero slides in
    await expect
      .poll(async () => {
        const [t, h] = [await box(logoTile), await box(page.getByRole("heading", { level: 1 }))]
        return t.y + t.height <= h.y
      })
      .toBe(true)
    const size = await box(logoTile)
    expect(size.width).toBeGreaterThanOrEqual(79)
    expect(size.width).toBeLessThanOrEqual(97)
    expect(Math.abs(size.width - size.height)).toBeLessThanOrEqual(1)
    await expectInside(page, logoTile, "logo tile")
    for (const channel of await backdrop(logoTile)) expect(channel).toBeGreaterThanOrEqual(250)
    await expect(logoTile).not.toHaveCSS("box-shadow", "none")
  })
}

test("C2: no page asks for the old Avengers image", async ({ page, context }) => {
  await setTheme(context, "light")
  await mockChat(page)
  const asked: string[] = []
  page.on("request", (request) => {
    const url = decodeURIComponent(request.url())
    if (/ansh-logo|vecteezy|vercel-storage/i.test(url)) asked.push(url)
  })
  await open(page, "/")
  await open(page, "/chat?query=Zebra%20question")
  await expect(page.getByText(REPLY)).toBeVisible()
  expect(asked).toEqual([])
})

// ---------- C4 ----------

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]) {
  test(`C4: at ${viewport.width}px the light landing and chat shell draw no glass, with motion on`, async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000)
    await page.setViewportSize(viewport)
    await setTheme(context, "light")
    await mockChat(page)

    await open(page, "/")
    await page.mouse.move(20, 200)
    await page.mouse.move(300, 400, { steps: 5 })
    await page.waitForTimeout(500)
    await expect(page.locator("canvas")).toHaveCount(0)
    await expect(webgl(page)).toHaveCount(0)

    await open(page, "/chat")
    await expect(page.getByRole("button", { name: "Hide quick questions" })).toBeVisible()
    await expect(webgl(page)).toHaveCount(0)
    await composerInput(page).fill("Zebra question")
    await composerInput(page).press("Enter")
    await expect(page.getByText(REPLY)).toBeVisible()
    await page.getByRole("button", { name: "Show quick questions" }).click()
    await expect(bubbles(page)).toHaveCount(1)
    await expect(webgl(page)).toHaveCount(0)
  })
}

// ---------- C7 (and C4 across a live switch) ----------

test("C7: dark to light and back on the landing removes the glass, then restores the dark design", async ({ page }) => {
  test.setTimeout(180_000)
  await open(page, "/")
  const dotGrid = () => page.evaluate(() => getComputedStyle(document.body, "::before").backgroundImage)

  const expectDark = async () => {
    await expect(page.getByTestId("fluid-cursor")).toHaveCount(1)
    await expect.poll(() => webgl(page).count(), { timeout: 60_000 }).toBeGreaterThan(0)
    await expect(page.getByTestId("logo-tile")).toHaveCount(0)
    expect(await dotGrid()).toContain("radial-gradient")
    const logo = page.getByRole("img", { name: `${content.profile.firstName} Logo` })
    expect(decodeURIComponent((await logo.getAttribute("src"))!)).toContain(config.logo.dark)
    for (const channel of await backdrop(page.getByRole("heading", { level: 1 }))) expect(channel).toBeLessThan(60)
    // Channels, not the CSS string: Chromium may report the same white as color(srgb 1 1 1)
    const ink = await page.getByRole("heading", { level: 1 }).evaluate((element) => {
      const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!
      context.fillStyle = getComputedStyle(element).color
      context.fillRect(0, 0, 1, 1)
      return Array.from(context.getImageData(0, 0, 1, 1).data)
    })
    expect(ink).toEqual([255, 255, 255, 255])
  }

  await expectDark()
  await landingInput(page).fill("unsent draft")
  await switchOf(page).click()
  await expect(page.getByTestId("logo-tile")).toBeVisible({ timeout: 60_000 })
  await expect(page.locator("canvas")).toHaveCount(0)
  await expect(webgl(page)).toHaveCount(0)
  await expect(landingInput(page)).toHaveValue("unsent draft")

  await switchOf(page).click()
  await expectDark()
  await expect(landingInput(page)).toHaveValue("unsent draft")
})

test("C5: switching theme mid-chat both ways keeps the messages, the draft and the request count", async ({ page }) => {
  test.setTimeout(180_000)
  const sent = await mockChat(page)
  await open(page, "/chat")
  await composerInput(page).fill("Zebra question")
  await composerInput(page).press("Enter")
  await expect(page.getByText(REPLY)).toBeVisible({ timeout: 30_000 })
  await composerInput(page).fill("unsent draft 🦓")

  for (const theme of ["light", "dark"]) {
    await switchOf(page).click()
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme, { timeout: 30_000 })
    await expect(bubbles(page)).toHaveText(["Zebra question"])
    await expect(page.getByText(REPLY)).toBeVisible()
    await expect(composerInput(page)).toHaveValue("unsent draft 🦓")
    if (theme === "light") await expect(webgl(page)).toHaveCount(0)
  }
  expect(sent).toEqual(["Zebra question"])
})

// ---------- C5 ----------

test("C5: each tile and the talent pill ask the same question in light as in dark", async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await mockChat(page)
  const names: string[] = [...tiles]
  if (config.sections.internship) names.push("Looking for a talent?")

  for (const name of names) {
    const asked: Record<string, string> = {}
    for (const theme of ["dark", "light"]) {
      await setTheme(context, theme)
      await open(page, "/")
      await tile(page, name).click()
      await expect(page).toHaveURL(/\/chat\?query=/)
      asked[theme] = new URL(page.url()).searchParams.get("query")!.trim()
    }
    expect(asked.light, name).toBeTruthy()
    expect(asked.light, name).toBe(asked.dark)
  }
})

test("C5: empty and whitespace input submits nothing on the landing or in the chat", async ({ page, context }) => {
  await setTheme(context, "light")
  const sent = await mockChat(page)
  await open(page, "/")
  for (const text of ["", "     "]) {
    await landingInput(page).fill(text)
    await expect(page.getByRole("button", { name: "Submit question" })).toBeDisabled()
    await landingInput(page).press("Enter")
  }
  await page.waitForTimeout(800)
  await expect(page).toHaveURL(`${BASE}/`)

  await open(page, "/chat")
  for (const text of ["", "     "]) {
    await composerInput(page).fill(text)
    await expect(send(page)).toBeDisabled()
    await composerInput(page).press("Enter")
  }
  await page.waitForTimeout(500)
  await expect(bubbles(page)).toHaveCount(0)
  expect(sent).toEqual([])
})

test("C5: the 1,000-character cap holds on the landing, in the composer and for a hand-written URL", async ({
  page,
  context,
}) => {
  await setTheme(context, "light")
  const sent = await mockChat(page)

  await open(page, "/")
  await landingInput(page).fill("a".repeat(MAX_MESSAGE_CHARS - 1))
  await landingInput(page).pressSequentially("bc")
  await expect(landingInput(page)).toHaveValue("a".repeat(MAX_MESSAGE_CHARS - 1) + "b")
  await page.getByRole("button", { name: "Submit question" }).click()
  await expect.poll(() => sent.length).toBe(1)
  expect(sent[0]).toHaveLength(MAX_MESSAGE_CHARS)

  await expect(page.getByText(REPLY)).toBeVisible()
  await composerInput(page).fill("d".repeat(MAX_MESSAGE_CHARS + 1))
  await expect(composerInput(page)).toHaveValue("d".repeat(MAX_MESSAGE_CHARS))

  await open(page, `/chat?query=${"e".repeat(MAX_MESSAGE_CHARS + 100)}`)
  await expect.poll(() => sent.length).toBe(2)
  expect(sent[1]).toHaveLength(MAX_MESSAGE_CHARS)
})

test("C5: HTML, script and a very long emoji word stay literal text inside a 320px screen", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await setTheme(context, "light")
  await mockChat(page)
  const dialogs: string[] = []
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message())
    void dialog.dismiss()
  })
  await open(page, "/chat")

  const hostile = '<img src=x onerror="alert(1)"><script>alert(2)</script> नमस्ते'
  const long = "🦓".repeat(60) + "z".repeat(300)
  for (const [index, text] of [hostile, long].entries()) {
    await composerInput(page).fill(text)
    await send(page).click()
    await expect(bubbles(page)).toHaveCount(index + 1)
    await expect(page.getByText(REPLY)).toHaveCount(index + 1)
  }
  // The markdown renderer drops raw HTML; what matters is that none of it became an element
  await expect(bubbles(page).locator("img, script")).toHaveCount(0)
  await expect(page.locator('img[src="x"]')).toHaveCount(0)
  expect(dialogs).toEqual([])
  for (const bubble of await bubbles(page).all()) await expectInside(page, bubble, "user bubble")
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  await expectInside(page, send(page), "send button")
})

test("C5: double clicking a tile and hammering Enter while waiting each send exactly once", async ({
  page,
  context,
}) => {
  await setTheme(context, "light")
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  const sent: string[] = []
  await page.route("**/api/chat", async (route) => {
    sent.push(route.request().postDataJSON().message)
    await held
    await route.fulfill({ json: { response: REPLY } })
  })

  await open(page, "/chat")
  await composerInput(page).fill("Zebra question")
  for (let i = 0; i < 5; i++) await page.keyboard.press("Enter")
  await expect.poll(() => sent.length).toBe(1)
  // Loading: nothing else can be sent until the reply is in
  await composerInput(page).press("Enter", { timeout: 1000 }).catch(() => {})
  await expect(send(page)).toBeDisabled()
  await expect(bubbles(page)).toHaveCount(1)
  release()
  await expect(page.getByText(REPLY)).toBeVisible()
  expect(sent).toHaveLength(1)

  if (tiles.length === 0) return
  sent.length = 0
  await open(page, "/")
  await tile(page, tiles[0]).dblclick()
  await expect(page).toHaveURL(/\/chat\?query=/)
  await expect(page.getByText(REPLY)).toBeVisible({ timeout: 15_000 })
  await page.waitForTimeout(1500)
  await expect(bubbles(page)).toHaveCount(1)
  expect(sent).toHaveLength(1)
})

test("C5: a real-shaped 429 and a dropped connection show a message and the composer recovers", async ({
  page,
  context,
}) => {
  await setTheme(context, "light")
  const crashes: string[] = []
  page.on("pageerror", (error) => crashes.push(error.message))
  let mode: "429" | "abort" | "ok" = "429"
  await page.route("**/api/chat", (route) => {
    if (mode === "429")
      return route.fulfill({ status: 429, headers: { "Retry-After": "30" }, json: { error: "Too many requests" } })
    if (mode === "abort") return route.abort()
    return route.fulfill({ json: { response: REPLY } })
  })
  await open(page, "/chat")

  const ask = async (text: string) => {
    await composerInput(page).fill(text)
    await send(page).click()
  }
  await ask("Zebra one")
  await expect(page.getByText(ERRORISH)).toHaveCount(1)
  mode = "abort"
  await ask("Zebra two")
  await expect(page.getByText(ERRORISH)).toHaveCount(2)
  mode = "ok"
  await ask("Zebra three")
  await expect(page.getByText(REPLY)).toBeVisible()
  await expect(bubbles(page)).toHaveCount(3)
  expect(crashes).toEqual([])
})

test("C5: in light, reload mid-reply and then back and forward leave a working chat", async ({ page, context }) => {
  await setTheme(context, "light")
  let calls = 0
  await page.route("**/api/chat", async (route) => {
    // The first request is never answered: the reload abandons it
    if (++calls === 1) return
    await route.fulfill({ json: { response: REPLY } })
  })
  await open(page, "/")
  await landingInput(page).fill("Zebra question")
  await landingInput(page).press("Enter")
  await expect.poll(() => calls).toBe(1)

  await page.reload()
  await expect(page.getByText(REPLY)).toBeVisible({ timeout: 15_000 })
  await expect(bubbles(page)).toHaveText(["Zebra question"])

  await page.getByRole("button", { name: "Back" }).click()
  await expect(page).toHaveURL(`${BASE}/`)
  await expect(page.getByTestId("logo-tile")).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/chat\?query=/)
  await expect(bubbles(page)).toHaveText(["Zebra question"])
  await expect(composerInput(page)).toBeEnabled({ timeout: 15_000 })
  await page.goForward()
  await expect(page).toHaveURL(`${BASE}/`)
  await expect(page.getByTestId("logo-tile")).toBeVisible()
})

test("C5: keyboard only in light: ask, toggle quick questions, open and close More", async ({ page, context }) => {
  await setTheme(context, "light")
  const sent = await mockChat(page)
  await open(page, "/")

  const tabTo = async (target: Locator) => {
    const focused = () => target.evaluate((el) => el === document.activeElement)
    for (let i = 0; i < 40 && !(await focused()); i++) await page.keyboard.press("Tab")
    expect(await focused()).toBe(true)
  }

  await tabTo(landingInput(page))
  await page.keyboard.type("Zebra question")
  await page.keyboard.press("Enter")
  await expect(page.getByText(REPLY)).toBeVisible({ timeout: 15_000 })
  expect(sent).toEqual(["Zebra question"])

  await tabTo(page.getByRole("button", { name: "Show quick questions" }))
  await page.keyboard.press("Enter")
  await expect(page.getByRole("button", { name: "Hide quick questions" })).toBeVisible()

  if (!config.sections.more) return
  await tabTo(page.getByRole("button", { name: "More", exact: true }))
  await page.keyboard.press("Enter")
  const dialog = page.getByRole("dialog", { name: "More options" })
  await expect(dialog).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
})

// ---------- C6 ----------

const cards = [
  { section: "profile", query: "Show me your profile", shows: (p: Page) => p.getByTestId("profile-card") },
  { section: "projects", query: "Show me your projects", shows: (p: Page) => p.getByRole("button", { name: /^Open / }).first() },
  { section: "skills", query: "Show me your skills", shows: (p: Page) => p.getByTestId("skill-chip").first() },
  { section: "contact", query: "Show me your contact details", shows: (p: Page) => p.getByTestId("contact-card") },
  { section: "resume", query: "Show me your resume", shows: (p: Page) => p.getByTestId("resume-card") },
  { section: "fun", query: "Show me your adventure photos", shows: (p: Page) => p.getByRole("heading", { name: content.fun.title }) },
  { section: "internship", query: "Are you looking for an internship?", shows: (p: Page) => p.getByTestId("internship-card") },
] as const

for (const { section, query, shows } of cards) {
  test(`C6: the ${section} card appears in light with readable text and no console errors`, async ({
    page,
    context,
  }) => {
    test.skip(!config.sections[section], "section is turned off")
    await setTheme(context, "light")
    await page.emulateMedia({ reducedMotion: "reduce" })
    await mockChat(page)
    const errors = watchErrors(page)
    await open(page, `/chat?query=${encodeURIComponent(query)}`)
    await expect(page.getByText(REPLY)).toBeVisible({ timeout: 15_000 })
    await expect(shows(page)).toBeVisible()
    await expectNoSerious(page, section, ["color-contrast"])
    expect(errors).toEqual([])
  })
}

test("C6: the More card appears in light with readable text and no console errors", async ({ page, context }) => {
  test.skip(!config.sections.more, "section is turned off")
  await setTheme(context, "light")
  await page.emulateMedia({ reducedMotion: "reduce" })
  const errors = watchErrors(page)
  await open(page, "/chat")
  await page.getByRole("button", { name: "More", exact: true }).click()
  await expect(page.getByRole("dialog", { name: "More options" })).toBeVisible()
  await expectNoSerious(page, "more", ["color-contrast"])
  expect(errors).toEqual([])
})

// ---------- C8 ----------

for (const theme of ["light", "dark", "%3Cscript%3E"]) {
  test(`C8: the server's first HTML for cookie theme=${theme} is already the right design`, async ({ request }) => {
    const expected = theme === "light" || theme === "dark" ? theme : config.defaultTheme
    for (const path of ["/", "/chat"]) {
      const response = await request.get(path, { headers: { cookie: `theme=${theme}` } })
      expect(response.status()).toBe(200)
      const html = await response.text()
      expect(html.match(/<html[^>]*>/)![0]).toContain(`data-theme="${expected}"`)
      if (path !== "/") continue
      if (expected === "light") {
        expect(html).toContain('data-testid="logo-tile"')
        expect(html).toContain('data-testid="watermark"')
        expect(html).not.toContain("<canvas")
        expect(html).not.toContain('data-glass="webgl"')
      } else {
        expect(html).not.toContain('data-testid="logo-tile"')
      }
    }
  })
}

test.describe("without scripts", () => {
  test.use({ javaScriptEnabled: false })

  test("C8: the first paint for theme=light is light, with no dot grid behind it", async ({ page, context }) => {
    await setTheme(context, "light")
    for (const path of ["/", "/chat"]) {
      await page.goto(path)
      for (const channel of await backdrop(page.locator("body"))) expect(channel, path).toBeGreaterThan(235)
      const behind = await page.evaluate(() => {
        const style = getComputedStyle(document.body, "::before")
        return style.content === "none" || style.display === "none" ? "none" : style.backgroundImage
      })
      expect(behind, path).not.toContain("radial-gradient")
    }
  })
})

for (const width of [320, 375, 1280]) {
  test(`C8: light at ${width}px: nothing scrolls sideways, overlaps or logs an error`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 640 })
    await setTheme(context, "light")
    await mockChat(page, `A long link https://example.com/${"x".repeat(200)}`)
    const errors = watchErrors(page)

    await open(page, "/")
    // Let the slide-ins finish before measuring
    await page.waitForTimeout(1500)
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    const top = [switchOf(page), page.getByRole("link", { name: "GitHub Repo" })]
    if (config.sections.internship) top.push(tile(page, "Looking for a talent?"))
    const boxes = await Promise.all(top.map(box))
    for (const [i, a] of boxes.entries()) {
      await expectInside(page, top[i], `top control ${i}`)
      for (const b of boxes.slice(i + 1)) {
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y
        expect(apart, JSON.stringify({ a, b })).toBe(true)
      }
    }
    // The watermark sits behind: every tile still takes its own clicks
    await expect(page.getByTestId("watermark")).toHaveCount(1)
    for (const name of tiles) {
      await expectInside(page, tile(page, name), name)
      await tile(page, name).click({ trial: true, timeout: 5000 })
    }

    await open(page, "/chat?query=Zebra%20question")
    await expect(page.getByText(/A long link/)).toBeVisible({ timeout: 15_000 })
    await page.getByRole("button", { name: "Show quick questions" }).click()
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    for (const control of [page.getByRole("button", { name: "Back" }), switchOf(page), send(page)]) {
      await expectInside(page, control, "chat control")
    }
    expect(errors).toEqual([])
  })
}

test("C8: axe finds nothing serious on a 375px light landing or a chat full of markdown", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await setTheme(context, "light")
  const markdown = [
    "## Heading",
    "Some `inline code` and a [link](https://example.com).",
    "> A quote",
    "| a | b |\n| - | - |\n| 1 | 2 |",
    "- one\n- two",
  ].join("\n\n")
  await mockChat(page, markdown)

  await open(page, "/")
  await expectNoSerious(page, "landing")

  await open(page, "/chat?query=Zebra%20question")
  await expect(page.getByRole("heading", { name: "Heading" })).toBeVisible({ timeout: 15_000 })
  await page.getByRole("button", { name: "Show quick questions" }).click()
  await expectNoSerious(page, "chat")
})

test("C8: with reduced motion the light landing has no endless animation and nothing slides in", async ({
  page,
  context,
}) => {
  await setTheme(context, "light")
  await page.emulateMedia({ reducedMotion: "reduce" })
  await open(page, "/")
  const logoTile = page.getByTestId("logo-tile")
  await expect(logoTile).toBeVisible()
  const first = await box(logoTile)
  await page.waitForTimeout(600)
  expect(await box(logoTile)).toEqual(first)
  const endless = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === "running" && a.effect?.getTiming().iterations === Infinity)
      .map((a) => (a as CSSAnimation).animationName ?? "animation"),
  )
  expect(endless).toEqual([])
})
