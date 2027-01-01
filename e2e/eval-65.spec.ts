import { expect, test, type APIRequestContext, type Page } from "@playwright/test"
import config from "../portfolio.config"

// Visitor journeys for #65: the theme cookie decides <html data-theme>, from the first byte on.
// Nothing here says what the light theme looks like; that belongs to later issues.

type Theme = "light" | "dark"
const DEFAULT: Theme = (config as { defaultTheme?: Theme }).defaultTheme ?? "dark"

const SHOTS = "test-results/eval-65"
const SLOW = { timeout: 15_000 }
const PATHS = ["/", "/chat"]
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]

// What the visitor's browser holds, and the theme the page must then have
const COOKIES: { cookie: string | undefined; theme: Theme }[] = [
  { cookie: "light", theme: "light" },
  { cookie: "dark", theme: "dark" },
  { cookie: undefined, theme: DEFAULT },
  { cookie: "blue", theme: DEFAULT },
  { cookie: "LIGHT", theme: DEFAULT },
  { cookie: "", theme: DEFAULT },
]

const label = (cookie: string | undefined) => (cookie === undefined ? "no cookie" : `theme="${cookie}"`)

async function setThemeCookie(page: Page, baseURL: string, value: string | undefined) {
  await page.context().clearCookies()
  if (value !== undefined) await page.context().addCookies([{ name: "theme", value, url: baseURL }])
}

const mockChat = (page: Page) => {
  let calls = 0
  return page.route("**/api/chat", (route) => route.fulfill({ json: { response: `Mocked reply ${++calls}.` } }))
}

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${message.text()} ${message.location().url}`)
  })
  return errors
}

// Neither the page nor a vertically scrolling list may scroll sideways
const expectNoSideways = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(() =>
          [document.documentElement, ...document.body.querySelectorAll<HTMLElement>("*")]
            .filter(
              (el) =>
                (el === document.documentElement || ["auto", "scroll"].includes(getComputedStyle(el).overflowY)) &&
                !el.matches("pre, pre *") &&
                el.scrollWidth > el.clientWidth + 1,
            )
            .map((el) => `${el.tagName} ${el.scrollWidth}>${el.clientWidth}`),
        ),
      SLOW,
    )
    .toEqual([])

// data-theme on the <html> tag of the HTML as the server sent it
async function servedTheme(request: APIRequestContext, path: string, cookie: string | undefined) {
  const response = await request.get(path, {
    headers: cookie === undefined ? {} : { cookie: `theme=${cookie}` },
  })
  expect(response.status(), path).toBe(200)
  const tag = (await response.text()).match(/<html\b[^>]*>/i)?.[0] ?? ""
  return tag.match(/\sdata-theme="([^"]*)"/)?.[1]
}

for (const path of PATHS) {
  test(`C4: the first HTML of ${path} already has the right data-theme for each cookie`, async ({ request }) => {
    for (const { cookie, theme } of COOKIES) {
      expect.soft(await servedTheme(request, path, cookie), `${path} with ${label(cookie)}`).toBe(theme)
    }
  })
}

test("C4: without JavaScript both pages show the theme from the cookie", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL })
  const page = await context.newPage()
  for (const theme of ["light", "dark"] as const) {
    await context.addCookies([{ name: "theme", value: theme, url: baseURL! }])
    for (const path of PATHS) {
      await page.goto(path)
      await expect(page.locator("html"), `${path} ${theme}`).toHaveAttribute("data-theme", theme)
    }
  }
  await context.close()
})

test("C4: no flash, data-theme never holds another value while the page loads", async ({ page, baseURL }) => {
  test.slow()
  await mockChat(page)
  await page.addInitScript(() => {
    const seen: string[] = []
    ;(window as unknown as { seenThemes: string[] }).seenThemes = seen
    const note = (value: string | null) => seen.push(value ?? "(none)")
    new MutationObserver((records) => {
      for (const record of records) {
        const root = document.documentElement
        if (record.type === "attributes" && record.target === root) {
          if (record.oldValue !== null) note(record.oldValue)
          note(root.getAttribute("data-theme"))
        } else if (Array.from(record.addedNodes).includes(root)) note(root.getAttribute("data-theme"))
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ["data-theme"],
    })
  })

  for (const theme of ["light", "dark"] as const) {
    await setThemeCookie(page, baseURL!, theme)
    for (const path of PATHS) {
      await page.goto(path)
      // A working control shows the page has hydrated, so any client-side override has happened
      if (path === "/") {
        await page.getByPlaceholder("Ask me anything…").fill("x")
        await page.getByRole("button", { name: "Submit question" }).click()
        await expect(page.getByText(/Mocked reply \d+\./)).toBeVisible(SLOW)
      } else {
        await page.getByRole("button", { name: "About Me" }).click()
        await expect(page.getByTestId("profile-card")).toBeVisible(SLOW)
      }
      const seen = await page.evaluate(() => (window as unknown as { seenThemes: string[] }).seenThemes)
      expect([...new Set(seen)], `${path} ${theme}`).toEqual([theme])
    }
  }
})

test("C2: a visitor with no cookie or an unknown one keeps the default theme after the page starts", async ({
  page,
  baseURL,
}) => {
  test.slow()
  await mockChat(page)
  for (const cookie of [undefined, "blue"]) {
    await setThemeCookie(page, baseURL!, cookie)
    await page.goto("/chat")
    await page.getByRole("button", { name: "About Me" }).click()
    await expect(page.getByTestId("profile-card")).toBeVisible(SLOW)
    await expect(page.locator("html"), label(cookie)).toHaveAttribute("data-theme", DEFAULT)
  }
})

test("C2: the next visit follows the cookie when it has changed", async ({ page, baseURL }) => {
  await mockChat(page)
  for (const theme of ["light", "dark", "light"] as const) {
    await setThemeCookie(page, baseURL!, theme)
    await page.goto("/")
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme)
  }
  await page.reload()
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light")
})

test("C5: the dark theme keeps the #141517 page background on both pages", async ({ page, baseURL }) => {
  await mockChat(page)
  // A light OS setting must not change the dark theme
  await page.emulateMedia({ colorScheme: "light" })
  for (const cookie of ["dark", undefined]) {
    // Without a cookie this only says something about sites whose default is dark
    if (cookie === undefined && DEFAULT !== "dark") continue
    await setThemeCookie(page, baseURL!, cookie)
    for (const path of PATHS) {
      await page.goto(path)
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
      const colours = await page.evaluate(() => {
        // color-mix() does not compute to rgb(), so paint the colour to compare it as bytes
        const paint = (colour: string) => {
          const ctx = document.createElement("canvas").getContext("2d")!
          ctx.fillStyle = colour
          ctx.fillRect(0, 0, 1, 1)
          return Array.from(ctx.getImageData(0, 0, 1, 1).data)
        }
        const token = getComputedStyle(document.documentElement).getPropertyValue("--page-bg").trim()
        return { token: token.toLowerCase(), body: paint(getComputedStyle(document.body).backgroundColor) }
      })
      expect(colours, `${path} ${label(cookie)}`).toEqual({ token: "#141517", body: [20, 21, 23, 255] })
    }
  }
})

for (const viewport of VIEWPORTS) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport })

    for (const theme of ["light", "dark"] as const) {
      test(`C6: landing, question, answer with the ${theme} cookie, no errors (${viewport.width}px)`, async ({
        page,
        baseURL,
      }) => {
        test.slow()
        const errors = watchErrors(page)
        await mockChat(page)
        await setThemeCookie(page, baseURL!, theme)
        const html = page.locator("html")

        await page.goto("/")
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
        await expect(html).toHaveAttribute("data-theme", theme)
        await expectNoSideways(page)

        await page.getByPlaceholder("Ask me anything…").fill("Tell me something")
        await page.getByRole("button", { name: "Submit question" }).click()
        await expect(page).toHaveURL(/\/chat\?query=/)
        await expect(page.getByText("Mocked reply 1.")).toBeVisible(SLOW)
        await expect(html).toHaveAttribute("data-theme", theme)
        await expectNoSideways(page)

        // The page still takes a second question: nothing is stuck over the composer
        const composer = page.getByPlaceholder("Ask me anything")
        await composer.click()
        await expect(composer).toBeFocused()
        await composer.fill("And one more thing")
        await page.getByRole("button", { name: "Send message" }).click()
        await expect(page.getByText("Mocked reply 2.")).toBeVisible(SLOW)
        await expect(composer).toBeEditable()
        await expect(composer).toBeInViewport({ ratio: 1 })
        await expectNoSideways(page)
        await page.screenshot({ path: `${SHOTS}/journey-${theme}-${viewport.width}.png` })

        // A full load of /chat, as from a bookmark
        await page.goto("/chat")
        await expect(composer).toBeVisible()
        await expect(html).toHaveAttribute("data-theme", theme)
        await expectNoSideways(page)

        expect(errors).toEqual([])
      })
    }
  })
}
