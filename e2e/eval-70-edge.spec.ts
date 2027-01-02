// Browser edge cases for #70 (theme-aware screens and lazy glass). Expected values come from
// evals/70/spec.md. The chat API is always mocked.
import { expect, test, type Page } from "@playwright/test"
import { MAX_MESSAGE_CHARS } from "../app/lib/chatLimits"

type Theme = "light" | "dark"

const PHONE = { width: 375, height: 812 }
const SLOW = { timeout: 60_000 }
const PROJECTS = `/chat?query=${encodeURIComponent("Show me your projects")}`
// Strings of tactile-glass-ui that survive minification, and the fluid cursor's marker from the spec
const GLASS_MARKER = /u_refraction|tactile-glass-fx|tactile-credit-card/
const CURSOR_MARKER = /fluid-cursor-engine/

// Software WebGL on CI makes dark screens very slow
test.beforeEach(() => {
  test.setTimeout(240_000)
})

const html = (page: Page) => page.locator("html")
const switchOf = (page: Page) => page.getByTestId("theme-switch")
const bubbles = (page: Page) => page.getByTestId("user-bubble")
const composer = (page: Page) => page.getByPlaceholder("Ask me anything", { exact: true })
const landingInput = (page: Page) => page.getByRole("textbox", { name: "Ask me anything" })
const webgl = (page: Page) => page.locator('[data-glass="webgl"]')
const cursor = (page: Page) => page.locator('canvas[data-engine="fluid-cursor-engine"]')
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

const setTheme = (page: Page, baseURL: string, value: Theme) =>
  page.context().addCookies([{ name: "theme", value, url: baseURL }])

// Replies are numbered, so a repeated request shows up
async function mockChat(page: Page) {
  const sent: string[] = []
  await page.route("**/api/chat", (route) => {
    sent.push(route.request().postDataJSON().message)
    return route.fulfill({ json: { response: `Mocked reply ${sent.length}.` } })
  })
  return sent
}

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${message.text()} ${message.location().url}`)
  })
  return errors
}

// Reads every script the page receives from now on
function watchScripts(page: Page) {
  const pending: Promise<void>[] = []
  const seen = { scripts: 0, glass: [] as string[], cursor: [] as string[], unread: [] as string[] }
  page.on("response", (response) => {
    const url = response.url()
    const isScript =
      response.request().resourceType() === "script" ||
      (response.headers()["content-type"] ?? "").includes("javascript")
    if (!isScript || !response.ok()) return
    pending.push(
      (async () => {
        // A navigation can throw a body away; fetch it again so that nothing goes unchecked
        const body = await response
          .text()
          .catch(() => page.request.get(url).then((again) => again.text()))
          .catch(() => null)
        if (body === null) return void seen.unread.push(url)
        seen.scripts++
        if (GLASS_MARKER.test(body)) seen.glass.push(url)
        if (CURSOR_MARKER.test(body)) seen.cursor.push(url)
      })(),
    )
  })
  return async () => {
    await page.waitForLoadState("networkidle")
    await Promise.all(pending)
    return seen
  }
}

async function expectNoGlassCode(read: ReturnType<typeof watchScripts>, where: string) {
  const seen = await read()
  expect(seen.scripts, "no scripts were seen at all").toBeGreaterThan(0)
  expect(seen.unread, where).toEqual([])
  expect(seen.glass, `${where}: tactile-glass-ui was sent`).toEqual([])
  expect(seen.cursor, `${where}: the fluid cursor was sent`).toEqual([])
}

// A click before hydration does nothing, so wait for the scripts to arrive
async function open(page: Page, path: string) {
  await page.goto(path)
  await expect(switchOf(page)).toBeVisible(SLOW)
  await page.waitForLoadState("networkidle")
}

const markPage = (page: Page) => page.evaluate(() => void ((window as unknown as { __kept: boolean }).__kept = true))
const expectNoReload = async (page: Page) =>
  expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept), "the page reloaded").toBe(true)

async function switchTo(page: Page, theme: Theme) {
  await switchOf(page).click()
  await expect(html(page)).toHaveAttribute("data-theme", theme, SLOW)
}

async function noWebGL2(page: Page) {
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === "webgl2" ? null : (real as (...args: unknown[]) => unknown).call(this, type, ...rest)
    } as typeof real
  })
}

// ---------- chat helpers ----------

const CARDS = [
  ["Show me your profile", "profile-card"],
  ["Show me your projects", "projects-reply"],
  ["Show me your skills", "skills-card"],
  ["Show me your contact details", "contact-card"],
  ["Show me your resume", "resume-card"],
  ["Show me your adventure photos", "adventure-card"],
  ["Are you looking for an internship?", "internship-card"],
] as const

async function ask(page: Page, question: string, replies: number) {
  await composer(page).fill(question)
  await composer(page).press("Enter")
  await expect(page.getByText(`Mocked reply ${replies}.`)).toBeVisible(SLOW)
}

// Every card in one chat, including a More drawer that the visitor has already closed
async function showEveryCard(page: Page) {
  for (const [index, [question, testId]] of CARDS.entries()) {
    await ask(page, question, index + 1)
    await expect(page.getByTestId(testId).first()).toBeVisible(SLOW)
  }
  const show = page.getByRole("button", { name: "Show quick questions" })
  await show.click()
  await page.getByRole("button", { name: "More", exact: true }).click()
  await expect(page.getByRole("dialog")).toBeVisible(SLOW)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
}

async function snapshot(page: Page) {
  const cards: Record<string, number> = {}
  for (const [, testId] of CARDS) cards[testId] = await page.getByTestId(testId).count()
  return {
    asked: await bubbles(page).allInnerTexts(),
    replies: await page.getByText(/^Mocked reply \d+\.$/).allInnerTexts(),
    cards,
  }
}

// The box that scrolls the chat, found afresh each time because a switch may replace it
const scrollState = (page: Page) =>
  page.evaluate(() => {
    let node = document.querySelector('[data-testid="user-bubble"]')?.parentElement ?? null
    while (node && !(/auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight)) {
      node = node.parentElement
    }
    const box = node ?? document.documentElement
    return { top: box.scrollTop, height: box.scrollHeight, client: box.clientHeight }
  })

const scrollTo = (page: Page, top: number) =>
  page.evaluate((value) => {
    let node = document.querySelector('[data-testid="user-bubble"]')?.parentElement ?? null
    while (node && !(/auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight)) {
      node = node.parentElement
    }
    ;(node ?? document.documentElement).scrollTo({ top: value, behavior: "instant" })
  }, top)

// Where each message and card sits in the window, to see what the visitor is looking at
const landmarks = (page: Page) =>
  page.evaluate(
    (selector) => [...document.querySelectorAll(selector)].map((el) => el.getBoundingClientRect().top),
    ["user-bubble", ...CARDS.map(([, testId]) => testId)].map((id) => `[data-testid="${id}"]`).join(", "),
  )

// Waits until smooth scrolling, entrance motion and late chunks have stopped moving things
async function settled(page: Page) {
  let last = await scrollState(page)
  let still = 0
  await expect
    .poll(
      async () => {
        const now = await scrollState(page)
        const same = Math.abs(now.top - last.top) <= 1 && Math.abs(now.height - last.height) <= 1
        still = same ? still + 1 : 0
        last = now
        return still
      },
      { timeout: 60_000, intervals: [500] },
    )
    .toBeGreaterThanOrEqual(4)
  return last
}

// ---------- C2 ----------

test("C2: a dark load does receive both chunks (positive control for the markers)", async ({ page, baseURL }) => {
  await setTheme(page, baseURL!, "dark")
  await mockChat(page)
  const read = watchScripts(page)
  await open(page, "/")
  await expect(cursor(page)).toHaveCount(1, SLOW)
  await expect(webgl(page).first()).toBeAttached(SLOW)
  await page.goto(PROJECTS)
  await expect(page.getByTestId("projects-reply")).toBeVisible(SLOW)
  const seen = await read()
  expect(seen.glass.length, "no script carried the tactile-glass-ui marker").toBeGreaterThan(0)
  expect(seen.cursor.length, "no script carried fluid-cursor-engine").toBeGreaterThan(0)
})

for (const [name, prepare] of [
  ["at 375px", (page: Page) => page.setViewportSize(PHONE)],
  ["with reduced motion", (page: Page) => page.emulateMedia({ reducedMotion: "reduce" })],
  ["without WebGL2", noWebGL2],
] as const) {
  test(`C2: light ${name} receives neither chunk through submit, sheet, Back and Forward`, async ({
    page,
    baseURL,
  }) => {
    await prepare(page)
    await setTheme(page, baseURL!, "light")
    await mockChat(page)
    const read = watchScripts(page)
    await open(page, "/")
    await landingInput(page).fill("Show me your projects")
    await landingInput(page).press("Enter")
    await expect(page.getByTestId("projects-reply")).toBeVisible(SLOW)
    await page.getByRole("button", { name: /^Open / }).first().click()
    await expect(page.getByRole("dialog")).toBeVisible()
    await page.keyboard.press("Escape")
    await page.goBack()
    await expect(landingInput(page)).toBeVisible(SLOW)
    await page.goForward()
    await expect(composer(page)).toBeVisible(SLOW)
    await expectNoGlassCode(read, name)
  })
}

test("C2: light landing receives neither chunk when hovered, clicked around and tabbed through", async ({
  page,
  baseURL,
}) => {
  await setTheme(page, baseURL!, "light")
  await mockChat(page)
  const read = watchScripts(page)
  await open(page, "/")
  for (let i = 0; i < 20; i++) await page.mouse.move(40 + i * 60, 100 + i * 30, { steps: 3 })
  await page.getByRole("button", { name: "Skills", exact: true }).hover()
  await page.mouse.click(20, 500)
  for (let i = 0; i < 10; i++) await page.keyboard.press("Tab")
  await expect(cursor(page)).toHaveCount(0)
  await expectNoGlassCode(read, "idle landing")
})

test("C2: after dark to light, a reload mid-reply receives neither chunk", async ({ page, baseURL }) => {
  await setTheme(page, baseURL!, "dark")
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route("**/api/chat", async (route) => {
    await held
    await route.fulfill({ json: { response: "Late reply." } }).catch(() => {})
  })
  await open(page, "/")
  await switchTo(page, "light")
  await page.goto(PROJECTS)
  await page.waitForLoadState("domcontentloaded")

  const read = watchScripts(page)
  await page.reload()
  release()
  await expect(page.getByTestId("projects-reply")).toBeVisible(SLOW)
  await expect(html(page)).toHaveAttribute("data-theme", "light")
  await expectNoGlassCode(read, "reload after switching to light")
})

// ---------- C3 ----------

for (const start of ["light", "dark"] as const) {
  const other: Theme = start === "light" ? "dark" : "light"

  for (const where of ["bottom", "middle", "top"] as const) {
    test(`C3: ${start} to ${other} and back with every card, scrolled to the ${where}`, async ({ page, baseURL }) => {
      test.setTimeout(420_000)
      await setTheme(page, baseURL!, start)
      const sent = await mockChat(page)
      await open(page, "/chat")
      await showEveryCard(page)
      const bottom = await settled(page)
      expect(bottom.height, "the chat does not scroll, so this proves nothing").toBeGreaterThan(bottom.client + 600)
      if (where !== "bottom") {
        await scrollTo(page, where === "top" ? 0 : Math.round((bottom.height - bottom.client) / 2))
      }
      let before = await settled(page)
      if (where === "bottom") {
        await scrollTo(page, before.height)
        before = await settled(page)
      }
      const kept = await snapshot(page)
      let seenAt = await landmarks(page)
      const asked = sent.length
      await markPage(page)

      for (const theme of [other, start]) {
        await switchTo(page, theme)
        const after = await settled(page)
        if (where === "bottom") {
          expect(after.height - after.client - after.top, `${theme}: left the bottom`).toBeLessThanOrEqual(60)
        } else {
          // Cards differ in height between themes, so either reading of "position" will do: the
          // scroll offset stays, or the first thing in view stays where it was on screen
          const now = await landmarks(page)
          const anchor = seenAt.findIndex((y) => y >= 0)
          const drift = Math.min(Math.abs(after.top - before.top), Math.abs(now[anchor] - seenAt[anchor]))
          expect(drift, `${theme}: scroll moved`).toBeLessThanOrEqual(60)
          seenAt = now
        }
        expect(await snapshot(page), theme).toEqual(kept)
        await expect(page.getByRole("dialog"), "a closed drawer came back").toHaveCount(0)
        before = after
      }
      await expectNoReload(page)
      expect(sent).toHaveLength(asked)
    })
  }
}

test("C3: switching twice while a reply is still on its way keeps one card and one reply", async ({
  page,
  baseURL,
}) => {
  await setTheme(page, baseURL!, "light")
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  let calls = 0
  await page.route("**/api/chat", async (route) => {
    calls++
    await held
    await route.fulfill({ json: { response: "Late reply." } })
  })
  await open(page, "/chat")
  await composer(page).fill("Show me your skills")
  await composer(page).press("Enter")
  await expect(page.getByTestId("skills-card")).toBeVisible(SLOW)
  await expect.poll(() => calls, SLOW).toBe(1)
  await markPage(page)

  await switchTo(page, "dark")
  await switchTo(page, "light")
  await switchTo(page, "dark")
  release()

  await expect(page.getByText("Late reply.")).toHaveCount(1, SLOW)
  await expect(bubbles(page)).toHaveText(["Show me your skills"])
  await expect(page.getByTestId("skills-card")).toHaveCount(1)
  await expect(composer(page)).toBeEnabled()
  expect(calls).toBe(1)
  await expectNoReload(page)
})

test("C3: a double click and rapid clicks on the switch lose no message", async ({ page, baseURL }) => {
  await setTheme(page, baseURL!, "light")
  const sent = await mockChat(page)
  const errors = watchErrors(page)
  await open(page, "/chat")
  await ask(page, "Show me your profile", 1)
  await ask(page, "Show me your projects", 2)
  await markPage(page)

  // A click during the reveal animation may or may not register, so the final theme is not fixed
  await switchOf(page).dblclick()
  for (let i = 0; i < 7; i++) await switchOf(page).click()
  await page.waitForTimeout(1500)

  await expect(bubbles(page)).toHaveText(["Show me your profile", "Show me your projects"])
  await expect(page.getByTestId("profile-card")).toHaveCount(1)
  await expect(page.getByTestId("projects-reply")).toHaveCount(1)
  await expect(page.getByText(/^Mocked reply \d+\.$/)).toHaveCount(2)
  expect(sent).toHaveLength(2)
  await expectNoReload(page)
  expect(errors).toEqual([])
})

test("C3: keyboard only, switching both ways keeps odd messages exactly as typed", async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setTheme(page, baseURL!, "light")
  await mockChat(page)
  await open(page, "/chat")
  const odd = "Tell me 🚀 ünïcode <img src=x onerror=alert(1)> **bold?**"
  await ask(page, odd, 1)
  const shown = await bubbles(page).allInnerTexts()
  await markPage(page)

  for (const [key, theme] of [["Enter", "dark"], ["Space", "light"]] as const) {
    await switchOf(page).focus()
    await page.keyboard.press(key)
    await expect(html(page)).toHaveAttribute("data-theme", theme, SLOW)
    expect(await bubbles(page).allInnerTexts()).toEqual(shown)
    await expect(page.getByText("Mocked reply 1.")).toHaveCount(1)
  }
  await expectNoReload(page)
})

for (const status of [429, 500]) {
  test(`C3: the chat after an API ${status} looks the same after switching themes`, async ({ page, baseURL }) => {
    await setTheme(page, baseURL!, "light")
    await page.route("**/api/chat", (route) => route.fulfill({ status, json: { error: "Nope" } }))
    await open(page, "/chat")
    await composer(page).fill("Tell me something")
    await composer(page).press("Enter")
    await expect(bubbles(page)).toHaveCount(1)
    // The failure has been dealt with once the visitor can type again
    await page.waitForTimeout(1500)
    await expect(composer(page)).toBeEnabled(SLOW)
    const messages = () => bubbles(page).first().evaluate((el) => el.closest(".space-y-6")!.textContent)
    const before = await messages()
    await markPage(page)

    await switchTo(page, "dark")
    await expect.poll(messages).toBe(before)
    await switchTo(page, "light")
    await expect.poll(messages).toBe(before)
    await expectNoReload(page)
  })
}

for (const [name, text] of [
  ["emoji and HTML", "héllo 👩‍🚀 <script>alert(1)</script>"],
  ["whitespace only", "     "],
  ["text exactly at the length limit", "a".repeat(MAX_MESSAGE_CHARS)],
] as const) {
  test(`C3: the landing page keeps ${name} across both switches`, async ({ page, baseURL }) => {
    await setTheme(page, baseURL!, "light")
    await open(page, "/")
    await landingInput(page).fill(text)
    await markPage(page)
    for (const theme of ["dark", "light", "dark"] as const) {
      await switchTo(page, theme)
      await expect(landingInput(page)).toHaveValue(text)
    }
    const submit = page.getByRole("button", { name: "Submit question" })
    if (text.trim()) await expect(submit).toBeEnabled()
    else await expect(submit).toBeDisabled()
    await expectNoReload(page)
    expect(new URL(page.url()).pathname).toBe("/")
  })
}

// ---------- slow network (C3 and C5) ----------

// Once `hold()` is called, glass and cursor scripts wait until `release()`
async function gateGlass(page: Page) {
  let holding = false
  let release = () => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  const held: string[] = []
  await page.route("**/_next/static/**/*.js", async (route) => {
    const response = await route.fetch()
    const body = await response.text()
    if (holding && (GLASS_MARKER.test(body) || CURSOR_MARKER.test(body))) {
      held.push(route.request().url())
      await gate
    }
    await route.fulfill({ response, body }).catch(() => {})
  })
  return { held, hold: () => void (holding = true), release: () => release() }
}

test("C3: the landing page keeps typed text while the dark code is still downloading", async ({ page, baseURL }) => {
  await setTheme(page, baseURL!, "light")
  const network = await gateGlass(page)
  await open(page, "/")
  await landingInput(page).fill("still here")
  await markPage(page)
  network.hold()

  await switchTo(page, "dark")
  await expect.poll(() => network.held.length, { message: "dark code was not fetched on demand", ...SLOW }).toBeGreaterThan(0)
  await expect(landingInput(page)).toHaveValue("still here")
  await landingInput(page).pressSequentially(", and editable")
  network.release()

  await expect(cursor(page)).toHaveCount(1, SLOW)
  await expect(webgl(page).first()).toBeAttached(SLOW)
  await expect(landingInput(page)).toHaveValue("still here, and editable")
  await expectNoReload(page)
})

test("C5: going back to light before the dark code arrives leaves no glass and no errors", async ({
  page,
  baseURL,
}) => {
  await setTheme(page, baseURL!, "light")
  const network = await gateGlass(page)
  await mockChat(page)
  const errors = watchErrors(page)
  await open(page, "/chat")
  await ask(page, "Show me your projects", 1)
  network.hold()

  await switchTo(page, "dark")
  await expect.poll(() => network.held.length, { message: "dark code was not fetched on demand", ...SLOW }).toBeGreaterThan(0)
  // The chat stays usable while it waits
  await expect(page.getByTestId("projects-reply")).toBeVisible()
  await expect(bubbles(page)).toHaveCount(1)
  await switchTo(page, "light")
  network.release()
  await page.waitForLoadState("networkidle")
  await page.waitForTimeout(1500)

  await expect(webgl(page)).toHaveCount(0)
  await expect(page.locator("canvas")).toHaveCount(0)
  await expect(page.getByTestId("projects-reply")).toHaveCount(1)
  expect(errors).toEqual([])
})

// ---------- C5 ----------

test("C5: repeated switching on the landing page leaves one working fluid cursor in dark", async ({
  page,
  baseURL,
}) => {
  await setTheme(page, baseURL!, "light")
  const errors = watchErrors(page)
  await open(page, "/")
  for (const theme of ["dark", "light", "dark", "light", "dark"] as const) {
    await switchTo(page, theme)
    await expect(cursor(page)).toHaveCount(theme === "dark" ? 1 : 0, SLOW)
  }
  await expect(webgl(page).first()).toBeAttached(SLOW)

  let x = 100
  await expect
    .poll(async () => {
      x = x > 900 ? 100 : x + 150
      await page.mouse.move(x, 300, { steps: 8 })
      return cursor(page).evaluate((canvas: HTMLCanvasElement) => {
        const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height)
        for (let i = 3; i < data.length; i += 4) if (data[i] > 0) return true
        return false
      })
    }, SLOW)
    .toBe(true)
  expect(errors).toEqual([])
})

for (const [name, prepare] of [
  ["without WebGL2", noWebGL2],
  ["with reduced motion", (page: Page) => page.emulateMedia({ reducedMotion: "reduce" })],
] as const) {
  test(`C5: ${name}, switching light to dark shows the fallbacks with no errors`, async ({ page, baseURL }) => {
    await prepare(page)
    await setTheme(page, baseURL!, "light")
    await mockChat(page)
    const errors = watchErrors(page)
    await open(page, "/chat")
    await ask(page, "Show me your projects", 1)
    await ask(page, "Show me your skills", 2)
    await switchTo(page, "dark")

    await expect(page.locator('[data-glass="fallback"]').first()).toBeAttached(SLOW)
    await expect(webgl(page)).toHaveCount(0)
    await expect(page.getByRole("group", { name: "Filter projects" })).toBeVisible(SLOW)
    await expect(page.getByRole("button", { name: /^Open / }).first()).toBeVisible(SLOW)
    await expect(page.getByTestId("skills-card")).toBeVisible()
    await page.getByRole("button", { name: /^Open / }).first().click()
    await expect(page.getByRole("dialog")).toBeVisible()
    await page.keyboard.press("Escape")

    await page.getByRole("button", { name: "Back" }).click()
    await expect(landingInput(page)).toBeVisible(SLOW)
    if (name === "with reduced motion") await expect(page.getByTestId("fluid-cursor")).toBeHidden()
    expect(errors).toEqual([])
  })
}

test("C5: at 375px, switching to dark shows glass with no sideways overflow or errors", async ({ page, baseURL }) => {
  await page.setViewportSize(PHONE)
  await setTheme(page, baseURL!, "light")
  await mockChat(page)
  const errors = watchErrors(page)
  await open(page, "/chat")
  await ask(page, "Show me your profile", 1)
  await ask(page, "Show me your projects", 2)
  await switchTo(page, "dark")

  await expect(webgl(page).first()).toBeAttached(SLOW)
  await expect(page.locator(".tactile-credit-card").first()).toBeAttached(SLOW)
  await expect(bubbles(page)).toHaveCount(2)
  await expect.poll(() => overflow(page)).toBeLessThanOrEqual(0)
  expect(errors).toEqual([])
})
