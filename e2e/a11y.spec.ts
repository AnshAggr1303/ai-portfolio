import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Page } from "@playwright/test"
import { content } from "../generated/content"

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]

async function expectNoSeriousViolations(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  // Entrance fades would be measured as low contrast, so let them finish
  await page.waitForTimeout(1500)
  const { violations } = await new AxeBuilder({ page }).analyze()
  const serious = violations
    .filter(({ impact }) => impact === "serious" || impact === "critical")
    .map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`)
  expect(serious).toEqual([])
}

for (const viewport of VIEWPORTS) {
  test.describe(`axe at ${viewport.width}px`, () => {
    test.use({ viewport })

    test("landing page", async ({ page }) => {
      await page.goto("/")
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      await expectNoSeriousViolations(page)
    })

    test("chat with the projects card", async ({ page }) => {
      // Software WebGL draws every card, which is slow on a CI runner
      test.slow()
      await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
      await page.goto(`/chat?query=${encodeURIComponent("What are your projects?")}`)
      await expect(page.getByRole("button", { name: /^Open / })).toHaveCount(content.projects.length)
      await expect(page.getByText("Mocked reply.")).toBeVisible()
      await expectNoSeriousViolations(page)
    })

    test("404 page", async ({ page }) => {
      await page.goto("/no-such-page")
      await expect(page.getByRole("heading", { name: "404" })).toBeVisible()
      await expectNoSeriousViolations(page)
    })
  })
}
