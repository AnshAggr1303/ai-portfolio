import { expect, test, type Page } from "@playwright/test"

// Browser edges for #59. It changes no page, so this only proves the new config field breaks nothing.

const REPLY = "Mocked reply."

function collectErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  return errors
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

for (const width of [1280, 375]) {
  test(`C1: at ${width}px the site survives reload and back, with no link to the old address`, async ({ page }) => {
    test.slow()
    const errors = collectErrors(page)
    await page.setViewportSize({ width, height: 812 })
    await page.route("**/api/chat", (route) => route.fulfill({ json: { response: REPLY } }))
    const staleLinks = page.locator('a[href*="ai-portfolio-main.netlify" i]')

    await page.goto("/")
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    await expect(staleLinks).toHaveCount(0)
    expect(await sideways(page)).toBeLessThanOrEqual(0)

    await page.getByPlaceholder("Ask me anything…").fill("Tell me something ✨ <b>bold</b>")
    await page.getByRole("button", { name: "Submit question" }).click()
    await expect(page).toHaveURL(/\/chat/)
    await expect(page.getByText(REPLY).first()).toBeVisible({ timeout: 15_000 })

    await page.reload()
    await expect(page.getByPlaceholder("Ask me anything")).toBeVisible()
    await expect(staleLinks).toHaveCount(0)
    expect(await sideways(page)).toBeLessThanOrEqual(0)

    await page.goBack()
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    expect(errors).toEqual([])
  })
}
