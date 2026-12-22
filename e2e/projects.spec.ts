import { expect, test, type Page } from "@playwright/test"
import { content } from "../generated/content"

const cards = (page: Page) => page.getByRole("button", { name: /^Open / })

async function showProjects(page: Page) {
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
  await page.goto(`/chat?query=${encodeURIComponent("What are your projects?")}`)
  await expect(cards(page)).toHaveCount(content.projects.length)
}

test("the tabs filter the cards", async ({ page }) => {
  await showProjects(page)
  for (const [tab, category] of [["AI", "ai"], ["Data", "data"], ["SaaS", "saas"]] as const) {
    await page.getByRole("button", { name: tab, exact: true }).click()
    await expect(cards(page)).toHaveCount(content.projects.filter((p) => p.category === category).length)
  }
  await page.getByRole("button", { name: "All", exact: true }).click()
  await expect(cards(page)).toHaveCount(content.projects.length)
})

test("a card opens the detail sheet, closed by its button, Escape or a click outside", async ({ page }) => {
  await showProjects(page)
  const [project] = content.projects
  const card = page.getByRole("button", { name: `Open ${project.title}` })
  const sheet = page.getByRole("dialog", { name: project.title })
  const close = sheet.getByRole("button", { name: "Close" })

  await card.click()
  await expect(close).toBeVisible()
  expect(await close.boundingBox()).toMatchObject({ width: 40, height: 40 })
  await close.click()
  await expect(sheet).toHaveCount(0)

  await card.press("Enter")
  await expect(sheet).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(sheet).toHaveCount(0)
  await expect(card).toBeFocused()

  await card.click()
  await page.mouse.click(5, 300)
  await expect(sheet).toHaveCount(0)
})

test("reduced motion gets the CSS cards", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await showProjects(page)
  await expect(cards(page).first().locator("[data-glass=fallback]")).toBeVisible()
  await expect(page.locator(".tactile-credit-card")).toHaveCount(0)
})
