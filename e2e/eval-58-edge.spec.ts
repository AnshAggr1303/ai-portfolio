import { expect, test, type Page } from "@playwright/test"
import { content } from "../generated/content"

// Browser edges for #58: a speed or score fix must not change what visitors get.

const REPLY = "Mocked reply."

const mockChat = (page: Page) => page.route("**/api/chat", (route) => route.fulfill({ json: { response: REPLY } }))

function collectErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  return errors
}

const overflow = (page: Page) =>
  page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll<HTMLElement>(".overflow-y-auto")]
      .filter((el) => el.scrollWidth > el.clientWidth)
      .map((el) => el.className),
  )

test("C5: an audit browser is sent the same markup as a visitor", async ({ request }) => {
  const visitor =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
  const audit =
    "Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/140.0.0.0 Mobile Safari/537.36 Chrome-Lighthouse"

  for (const path of ["/", "/chat"]) {
    const markup = async (agent: string) => {
      const response = await request.get(path, { headers: { "user-agent": agent } })
      expect(response.status()).toBe(200)
      // What is drawn must match. Scripts carry per-request data, and Next itself moves metadata between
      // head and body for some agents (Lighthouse is on its built-in list), so both are left out
      const html = await response.text()
      return html
        .slice(html.indexOf("<body"))
        .replace(/<script\b[\s\S]*?<\/script>|<title>[\s\S]*?<\/title>|<(meta|link)\b[^>]*>|<!--[\s\S]*?-->/g, "")
        .replace(/<div hidden=""><\/div>/g, "")
    }
    expect(await markup(audit), path).toBe(await markup(visitor))
  }
})

test("C6: at 375px the landing glass appears untouched and a double-tapped tile asks once", async ({ page }) => {
  test.slow()
  const errors = collectErrors(page)
  await page.setViewportSize({ width: 375, height: 812 })
  await mockChat(page)
  await page.goto("/")

  // No pointer or key has touched the page: glass must not wait for a first interaction
  await expect(page.locator('[data-glass="webgl"]')).toHaveCount(6)
  expect(await overflow(page)).toEqual([])

  await page.getByRole("button", { name: "Projects" }).dblclick()
  await expect(page).toHaveURL(/\/chat/)
  const cards = page.getByRole("button", { name: /^Open / })
  await expect(cards).toHaveCount(content.projects.length)
  await expect(page.getByText("What are your projects?")).toHaveCount(1)
  await expect(page.getByText(REPLY)).toBeVisible()
  await expect(page.getByTestId("composer")).toBeInViewport({ ratio: 1 })
  expect(await overflow(page)).toEqual([])
  expect(errors).toEqual([])
})

test("C6: slow scripts, reduced motion and back, forward and reload leave the site working", async ({ page }) => {
  test.slow()
  const errors = collectErrors(page)
  await page.emulateMedia({ reducedMotion: "reduce" })
  await mockChat(page)
  // Late chunks are where a lazy-loading fix would break
  await page.route("**/_next/static/**/*.js", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300))
    await route.continue()
  })

  await page.goto("/")
  await page.waitForLoadState("networkidle")
  const question = "Unicode 🚀 <b>not bold</b>"
  await page.getByPlaceholder("Ask me anything…").fill(question)
  await page.getByRole("button", { name: "Submit question" }).click()
  await expect(page).toHaveURL(/\/chat/)
  await expect(page.getByText(question)).toBeVisible()
  await expect(page.getByText(REPLY)).toBeVisible()
  await expect(page.locator('[data-glass="webgl"]')).toHaveCount(0)

  await page.goBack()
  await expect(page.getByRole("heading", { name: "AI Portfolio" })).toBeVisible()
  await expect(page.locator('[data-glass="fallback"]')).toHaveCount(6)
  await page.goForward()
  await expect(page.getByTestId("composer")).toBeVisible()
  await page.reload()
  await page.getByPlaceholder("Ask me anything").fill("Still there?")
  await page.getByRole("button", { name: "Send message" }).click()
  await expect(page.getByText("Still there?")).toBeVisible()
  expect(errors).toEqual([])
})
