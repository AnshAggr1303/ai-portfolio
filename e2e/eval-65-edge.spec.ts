// Browser edge cases for #65 (theme cookie, data-theme). Expected values come from evals/65/spec.md.
// Nothing here looks at how the light theme is styled.
import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test"

const BASE = "http://localhost:3100"
const routes = ["/", "/chat"]

// The attribute as the server sent it, before any script has run
async function serverTheme(request: APIRequestContext, path: string, cookie: string) {
  const response = await request.get(path, { headers: { cookie } })
  expect(response.status(), `${path} with ${cookie.slice(0, 60)}`).toBe(200)
  const html = await response.text()
  const tag = /<html\b[^>]*>/.exec(html)?.[0] ?? ""
  return { html, theme: /\sdata-theme="([^"]*)"/.exec(tag)?.[1] }
}

const setCookie = (context: BrowserContext, value: string) =>
  context.addCookies([{ name: "theme", value, url: BASE, sameSite: "Lax" }])

const mockChat = (page: Page, status = 200) =>
  page.route("**/api/chat", (route) =>
    route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(status === 200 ? { response: "Mocked reply." } : { error: "Something went wrong" }),
    }),
  )

// Uncaught exceptions and console errors, which is where React reports hydration mismatches
function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  return errors
}

// The composer or landing input only answers once the page has hydrated; typing proves it has
async function waitForApp(page: Page) {
  const input = page.getByPlaceholder("Ask me anything").first()
  await expect(input).toBeVisible()
  await page.waitForLoadState("networkidle")
}

test("C2: an invalid theme cookie renders the default theme on both routes", async ({ request }) => {
  const values = [
    "",
    "Light",
    "LIGHT",
    "lightdark",
    "light%20",
    "system",
    "__proto__",
    "constructor",
    "%F0%9F%8C%99",
    "%E0%A4%A",
    "x".repeat(3000),
  ]
  for (const path of routes) {
    for (const value of values) {
      const { theme } = await serverTheme(request, path, `theme=${value}`)
      expect(theme, `${path} theme=${value.slice(0, 30)}`).toBe("dark")
    }
  }
})

test("C2: script text in the theme cookie is neither used nor echoed into the page", async ({ request }) => {
  const payload = '"><script>window.__eval65=1</script>'
  for (const path of routes) {
    for (const value of [payload, encodeURIComponent(payload)]) {
      const { html, theme } = await serverTheme(request, path, `theme=${value}`)
      expect(theme).toBe("dark")
      expect(html).not.toContain(payload)
    }
  }
})

test("C2: only the cookie named theme counts, wherever it sits among others", async ({ request }) => {
  for (const path of routes) {
    expect((await serverTheme(request, path, "a=1; theme=light; b=2")).theme).toBe("light")
    expect((await serverTheme(request, path, "mytheme=light; themex=light; Theme=light")).theme).toBe("dark")
  }
})

test("C2: one visitor's cookie does not leak into the next response", async ({ request }) => {
  for (const path of routes) {
    for (const [cookie, expected] of [
      ["theme=light", "light"],
      ["other=1", "dark"],
      ["theme=light", "light"],
      ["theme=dark", "dark"],
    ]) {
      expect((await serverTheme(request, path, cookie)).theme, `${path} ${cookie}`).toBe(expected)
    }
  }
})

test("C2: a cookie changed in the browser takes effect on reload, and again when changed back", async ({ page }) => {
  await mockChat(page)
  await page.goto("/chat")
  const html = page.locator("html")
  await expect(html).toHaveAttribute("data-theme", "dark")

  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => (document.cookie = `theme=${value}; Path=/; SameSite=Lax`), theme)
    await page.reload()
    await expect(html).toHaveAttribute("data-theme", theme)
  }
})

test("C6: going from the landing page to the chat, reloading and going back keeps the light theme", async ({
  page,
  context,
}) => {
  await setCookie(context, "light")
  await mockChat(page)
  const errors = watchErrors(page)
  const html = page.locator("html")

  await page.goto("/")
  await waitForApp(page)
  await page.getByPlaceholder("Ask me anything…").fill("What are your skills?")
  await page.getByRole("button", { name: "Submit question" }).click()
  await expect(page).toHaveURL(/\/chat\?query=/)
  await expect(html).toHaveAttribute("data-theme", "light")

  await page.reload()
  await waitForApp(page)
  await expect(html).toHaveAttribute("data-theme", "light")

  await page.goBack()
  await expect(page).toHaveURL(`${BASE}/`)
  await expect(html).toHaveAttribute("data-theme", "light")
  expect(errors).toEqual([])
})

test("C6: 375px, reduced motion, no WebGL, keyboard only: light cookie loads both routes cleanly", async ({
  page,
  context,
}) => {
  await setCookie(context, "light")
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type.includes("webgl")) return null
      return (original as (...args: unknown[]) => unknown).call(this, type, ...rest)
    } as typeof original
  })
  await mockChat(page)
  const errors = watchErrors(page)

  for (const path of routes) {
    await page.goto(path)
    await waitForApp(page)
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light")
    await page.keyboard.press("Tab")
    await expect(page.locator(":focus")).toHaveCount(1)
  }
  expect(errors).toEqual([])
})

test("C6: a junk cookie at 375px loads both routes in the default theme with no errors", async ({
  page,
  context,
}) => {
  await setCookie(context, "%3Cscript%3E")
  await page.setViewportSize({ width: 375, height: 812 })
  await mockChat(page)
  const errors = watchErrors(page)

  for (const path of routes) {
    await page.goto(path)
    await waitForApp(page)
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
  }
  expect(errors).toEqual([])
})

for (const status of [429, 500]) {
  test(`C6: the chat API answering ${status} in the light theme causes no crash and keeps the theme`, async ({
    page,
    context,
  }) => {
    await setCookie(context, "light")
    await mockChat(page, status)
    // The failed request itself is logged by the browser and the app, so only crashes count here
    const crashes: string[] = []
    page.on("pageerror", (error) => crashes.push(error.message))

    const failed = page.waitForResponse("**/api/chat")
    await page.goto("/chat?query=Tell%20me%20about%20yourself%20%F0%9F%91%8B")
    await failed

    await expect(page.getByPlaceholder("Ask me anything")).toBeEnabled()
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light")
    expect(crashes).toEqual([])
  })
}
