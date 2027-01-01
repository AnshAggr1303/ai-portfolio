// Browser edge cases for #66 (theme switch). Expected values come from evals/66/spec.md.
// Nothing here looks at how the light theme's screens are styled.
import AxeBuilder from "@axe-core/playwright"
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test"
import { MAX_MESSAGE_CHARS } from "../app/lib/chatLimits"

const BASE = "http://localhost:3100"
const routes = ["/", "/chat"]
const themes = ["dark", "light"] as const
type Theme = (typeof themes)[number]

const other = (theme: Theme): Theme => (theme === "dark" ? "light" : "dark")
const labelFor = (theme: Theme) => `Switch to ${other(theme)} theme`

// Software-rendered glass is slow on CI
test.beforeEach(() => {
  test.slow()
})

const switchOf = (page: Page) => page.getByTestId("theme-switch")

const setCookie = (context: BrowserContext, value: string) =>
  context.addCookies([{ name: "theme", value, url: BASE, sameSite: "Lax" }])

const themeCookie = async (context: BrowserContext) => (await context.cookies()).find((c) => c.name === "theme")

const mockChat = (page: Page, reply = "Mocked reply.") =>
  page.route("**/api/chat", (route) => route.fulfill({ json: { response: reply } }))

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

async function expectTheme(page: Page, theme: Theme) {
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme, { timeout: 10_000 })
  await expect(switchOf(page)).toHaveAttribute("aria-label", labelFor(theme), { timeout: 10_000 })
  await expect.poll(async () => (await themeCookie(page.context()))?.value).toBe(theme)
}

// Records each call, and the theme on <html> before and after the callback ran
async function stubViewTransition(page: Page, { rejectReady = false } = {}) {
  await page.addInitScript((reject) => {
    const calls: { before?: string; after?: string }[] = []
    Object.assign(window, { __transitions: calls })
    Object.assign(document, {
      startViewTransition(arg: (() => unknown) | { update: () => unknown }) {
        const update = typeof arg === "function" ? arg : arg.update
        const call: { before?: string; after?: string } = {}
        calls.push(call)
        const done = Promise.resolve().then(async () => {
          call.before = document.documentElement.dataset.theme
          await update()
          call.after = document.documentElement.dataset.theme
        })
        const ready = reject
          ? done.then(() => Promise.reject(new DOMException("Transition was skipped", "AbortError")))
          : done
        // A real browser marks a skipped transition's `ready` as handled, so the stub does too
        ready.catch(() => {})
        return { updateCallbackDone: done, ready, finished: done, skipTransition() {} }
      },
    })
  }, rejectReady)
}

const transitions = (page: Page) =>
  page.evaluate(() => (window as unknown as { __transitions: { before?: string; after?: string }[] }).__transitions)

async function box(locator: Locator) {
  const result = await locator.boundingBox()
  expect(result).not.toBeNull()
  return result!
}

// ---------- C3 ----------

test("C3: junk, unicode and max-length landing input survives flips in both directions", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await open(page, "/")
  const input = page.getByPlaceholder("Ask me anything…")
  const texts = ["   ", '<script>alert("x")</script> 👩‍💻 नमस्ते', "x".repeat(MAX_MESSAGE_CHARS)]
  let theme: Theme = "dark"
  for (const text of texts) {
    await input.fill(text)
    for (let i = 0; i < 2; i++) {
      await switchOf(page).click()
      theme = other(theme)
      await expectTheme(page, theme)
      await expect(input).toHaveValue(text)
      await expect(page).toHaveURL(`${BASE}/`)
    }
  }
})

test("C3: flipping while a reply is pending keeps the messages, the reply and sends nothing extra", async ({
  page,
}) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  let requests = 0
  await page.route("**/api/chat", async (route) => {
    requests++
    await held
    await route.fulfill({ json: { response: "Mocked reply. " + "long ".repeat(800) + "END-OF-REPLY" } })
  })
  await open(page, "/chat")
  const composer = page.getByPlaceholder("Ask me anything")
  await composer.fill("Zebra question 🦓")
  await composer.press("Enter")
  await expect.poll(() => requests).toBe(1)

  await switchOf(page).click()
  await expectTheme(page, "light")
  await expect(page.getByText("Zebra question 🦓")).toBeVisible()
  release()
  await expect(page.getByText("END-OF-REPLY")).toBeVisible({ timeout: 15_000 })

  await composer.fill("unsent draft")
  // A very long reply must not push the switch away or cover it: a real click still lands
  await switchOf(page).click()
  await expectTheme(page, "dark")
  await expect(composer).toHaveValue("unsent draft")
  await expect(page.getByText("Zebra question 🦓")).toBeVisible()
  await expect(page.getByText("END-OF-REPLY")).toBeVisible()
  expect(requests).toBe(1)
})

test("C3: a double click and a burst of clicks leave attribute, label and cookie agreeing after reload", async ({
  page,
  context,
}) => {
  await open(page, "/")
  const html = page.locator("html")

  const assertConsistent = async () => {
    // Longer than the 0.7 s reveal, so every queued change has landed
    await page.waitForTimeout(1500)
    const theme = (await html.getAttribute("data-theme")) as Theme
    expect(themes).toContain(theme)
    await expectTheme(page, theme)
    return theme
  }

  await switchOf(page).dblclick()
  await assertConsistent()
  for (let i = 0; i < 7; i++) await switchOf(page).click({ delay: 0 })
  const settled = await assertConsistent()

  await page.reload()
  await page.waitForLoadState("networkidle")
  await expectTheme(page, settled)
  expect((await context.cookies()).filter((c) => c.name === "theme")).toHaveLength(1)
})

test("C3: with reduce motion, five back-to-back clicks flip five times", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await open(page, "/")
  await switchOf(page).evaluate(async (button: HTMLButtonElement) => {
    for (let i = 0; i < 5; i++) {
      button.click()
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
  })
  await expectTheme(page, "light")
})

test("C3: a junk cookie is replaced by a one-year cookie, and reload, back and forward keep the choice", async ({
  page,
  context,
}) => {
  await setCookie(context, "%3Cscript%3E")
  await page.emulateMedia({ reducedMotion: "reduce" })
  await mockChat(page)
  await open(page, "/")

  await switchOf(page).click()
  await expectTheme(page, "light")
  const days = ((await themeCookie(context))!.expires - Date.now() / 1000) / 86_400
  expect(days).toBeGreaterThan(364)
  expect(days).toBeLessThan(367)

  await page.getByPlaceholder("Ask me anything…").fill("What are your skills?")
  await page.getByRole("button", { name: "Submit question" }).click()
  await expect(page).toHaveURL(/\/chat\?query=/)
  await expect(switchOf(page)).toBeVisible({ timeout: 20_000 })
  await expectTheme(page, "light")

  await page.reload()
  await page.waitForLoadState("networkidle")
  await expectTheme(page, "light")
  await switchOf(page).click()
  await expectTheme(page, "dark")

  // Going back must not bring the older theme back with the older page
  await page.goBack()
  await expect(page).toHaveURL(`${BASE}/`)
  await expectTheme(page, "dark")
  await page.goForward()
  await expect(page).toHaveURL(/\/chat\?query=/)
  await expectTheme(page, "dark")
})

// ---------- C4 ----------

test("C4: each click calls startViewTransition once and the theme changes inside the callback", async ({ page }) => {
  await stubViewTransition(page)
  await open(page, "/")
  expect(await transitions(page)).toEqual([])

  await switchOf(page).click()
  await expectTheme(page, "light")
  await switchOf(page).click()
  await expectTheme(page, "dark")
  expect(await transitions(page)).toEqual([
    { before: "dark", after: "light" },
    { before: "light", after: "dark" },
  ])
})

test("C4: reduce motion switched on after load swaps at once without a view transition", async ({ page }) => {
  await stubViewTransition(page)
  await open(page, "/")
  await page.emulateMedia({ reducedMotion: "reduce" })
  await switchOf(page).click()
  await expectTheme(page, "light")
  expect(await transitions(page)).toEqual([])
})

test("C4: without the View Transitions API both directions still work with no errors", async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(document, { startViewTransition: undefined })
  })
  const errors = watchErrors(page)
  await open(page, "/")
  await switchOf(page).click()
  await expectTheme(page, "light")
  await switchOf(page).click()
  await expectTheme(page, "dark")
  expect(errors).toEqual([])
})

test("C4: a transition the browser skips still changes the theme and throws nothing", async ({ page }) => {
  await stubViewTransition(page, { rejectReady: true })
  const errors = watchErrors(page)
  await open(page, "/")
  await switchOf(page).click()
  await expectTheme(page, "light")
  await page.waitForTimeout(500)
  expect(errors).toEqual([])
})

// ---------- C5 ----------

for (const path of routes) {
  test(`C5: keyboard only on ${path}: Tab reaches it, focus stays through Enter and Space, icons hidden`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await open(page, path)
    const button = switchOf(page)
    await expect(button).toHaveCount(1)

    const look = () =>
      button.evaluate((el) => {
        const style = getComputedStyle(el)
        return {
          outline: style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0,
          shadow: style.boxShadow,
        }
      })
    const resting = await look()

    const focused = () => button.evaluate((el) => el === document.activeElement)
    for (let i = 0; i < 30 && !(await focused()); i++) await page.keyboard.press("Tab")
    expect(await focused()).toBe(true)
    const ring = await look()
    expect(ring.outline || ring.shadow !== resting.shadow, "visible focus ring").toBe(true)

    let theme: Theme = "dark"
    for (const key of ["Enter", "Space", "Space", "Enter", "Enter"]) {
      await page.keyboard.press(key)
      theme = other(theme)
      await expectTheme(page, theme)
      expect(await focused(), `focus after ${key}`).toBe(true)
    }

    const exposed = await button.evaluate((el) =>
      [...el.querySelectorAll('svg, [data-testid="theme-switch-knob"]')]
        .filter((node) => !node.closest('[aria-hidden="true"]'))
        .map((node) => node.outerHTML.slice(0, 80)),
    )
    expect(exposed).toEqual([])
    await expect(button.getByTestId("theme-switch-knob")).toHaveCount(1)
  })
}

// ---------- C6 ----------

test.describe("touch phone", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  for (const path of routes) {
    test(`C6: on ${path} taps just above and below the pill flip it, in both themes`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" })
      await open(page, path)
      let theme: Theme = "dark"
      // Two passes reach both the 32 px dark pill and the 37 px light one from above and below.
      // 21 px from the centre is inside a 44 px target (and 5 px outside the dark pill).
      for (const offset of [-21, -21, 21, 21]) {
        const pill = await box(switchOf(page))
        await page.touchscreen.tap(pill.x + pill.width / 2, pill.y + pill.height / 2 + offset)
        theme = other(theme)
        await expectTheme(page, theme)
      }
    })
  }
})

// ---------- C7 ----------

for (const width of [375, 320]) {
  test(`C7: at ${width}px the switch fits, overlaps no neighbour and steals none of their taps`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width, height: 700 })
    await page.emulateMedia({ reducedMotion: "reduce" })
    await mockChat(page)

    for (const theme of themes) {
      await setCookie(context, theme)
      for (const path of routes) {
        const where = `${path} ${theme} ${width}px`
        await open(page, path)
        const pill = await box(switchOf(page))
        expect(pill.x, where).toBeGreaterThanOrEqual(0)
        expect(pill.y, where).toBeGreaterThanOrEqual(0)
        expect(pill.x + pill.width, where).toBeLessThanOrEqual(width)

        const neighbours =
          path === "/"
            ? [
                page.getByRole("link", { name: "GitHub Repo" }),
                page.getByRole("button", { name: "Looking for a talent?" }),
              ]
            : [page.getByRole("button", { name: "Back" })]
        if (path === "/") await expect(neighbours[0], where).toBeVisible()

        for (const neighbour of neighbours) {
          // A clone can turn the internship section off, and then that button is not there
          if ((await neighbour.count()) === 0) continue
          const next = await box(neighbour)
          const apart =
            pill.x + pill.width <= next.x ||
            next.x + next.width <= pill.x ||
            pill.y + pill.height <= next.y ||
            next.y + next.height <= pill.y
          expect(apart, `${where}: ${JSON.stringify({ pill, next })}`).toBe(true)
          // The invisible 44 px target must not cover the neighbour either
          const reachable = await neighbour.evaluate((el) => {
            const r = el.getBoundingClientRect()
            return [r.left + 3, r.left + r.width / 2, r.right - 3].every((x) =>
              el.contains(document.elementFromPoint(x, r.top + r.height / 2)),
            )
          })
          expect(reachable, `${where}: neighbour is covered`).toBe(true)
        }

        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        expect(overflow, where).toBeLessThanOrEqual(0)
      }
    }
  })
}

// ---------- C8 ----------

for (const theme of themes) {
  test(`C8: starting in ${theme}, no console or hydration errors and no axe violations on the switch`, async ({
    page,
    context,
  }) => {
    await setCookie(context, theme)
    await page.emulateMedia({ reducedMotion: "reduce" })
    await mockChat(page)
    const errors = watchErrors(page)

    for (const path of routes) {
      await setCookie(context, theme)
      await open(page, path)
      for (const current of [theme, other(theme)]) {
        await expectTheme(page, current)
        const { violations } = await new AxeBuilder({ page }).include('[data-testid="theme-switch"]').analyze()
        expect(
          violations.map((v) => v.id),
          `${path} ${current}`,
        ).toEqual([])
        await switchOf(page).click()
        await expectTheme(page, other(current))
      }
    }
    expect(errors).toEqual([])
  })
}

test("C8: no WebGL and a rate-limited chat API: the switch still works and nothing crashes", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type.includes("webgl")) return null
      return (original as (...args: unknown[]) => unknown).call(this, type, ...rest)
    } as typeof original
  })
  await page.route("**/api/chat", (route) => route.fulfill({ status: 429, json: { error: "Busy" } }))
  // The browser logs the failed request itself, so only crashes count here
  const crashes: string[] = []
  page.on("pageerror", (error) => crashes.push(error.message))

  const failed = page.waitForResponse("**/api/chat")
  await page.goto("/chat?query=Tell%20me%20about%20yourself")
  await failed
  await expect(switchOf(page)).toBeVisible({ timeout: 20_000 })
  await switchOf(page).click()
  await expectTheme(page, "light")
  await switchOf(page).click()
  await expectTheme(page, "dark")
  expect(crashes).toEqual([])
})
