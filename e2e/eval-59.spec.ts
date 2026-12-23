import { expect, test, type Page } from "@playwright/test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import config from "../portfolio.config"

// Visitor journey for #59. The change has no page of its own, so this proves the live address the
// README sends people to is the configured one, and that the site behind it still works.

const SITE = "https://anshagrawal.netlify.app"
const SHOTS = "test-results/eval-59"
const SLOW = { timeout: 15_000 }
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]

const noSlash = (url?: string) => url?.replace(/\/$/, "")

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

for (const viewport of VIEWPORTS) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport })

    test(`C1: the live demo address is the configured one and the visit works (${viewport.width}px)`, async ({
      page,
    }) => {
      test.slow()

      // Soft, so a wrong address still lets the visit itself be checked
      const readme = readFileSync(join(__dirname, "..", "README.md"), "utf8")
      const liveDemo = readme.match(/\[Live demo\]\(\s*([^)\s]+)/i)?.[1]
      const siteUrl = (config as { siteUrl?: string }).siteUrl
      expect.soft(noSlash(siteUrl), "siteUrl in portfolio.config.ts").toBe(SITE)
      expect.soft(noSlash(liveDemo), 'the "Live demo" link in README.md').toBe(SITE)
      expect.soft(liveDemo, "README link and siteUrl are the same value").toBe(siteUrl)

      const errors = watchErrors(page)
      let calls = 0
      await page.route("**/api/chat", (route) => route.fulfill({ json: { response: `Mocked reply ${++calls}.` } }))

      await page.goto("/")
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      await expectNoSideways(page)

      await page.getByPlaceholder("Ask me anything…").fill("Tell me something")
      await page.getByRole("button", { name: "Submit question" }).click()
      await expect(page).toHaveURL(/\/chat\?query=/)
      await expect(page.getByText("Mocked reply 1.")).toBeVisible(SLOW)
      await expectNoSideways(page)

      // The page still takes a second question: nothing is stuck over the composer
      const composer = page.getByPlaceholder("Ask me anything")
      await composer.fill("And one more thing")
      await page.getByRole("button", { name: "Send message" }).click()
      await expect(page.getByText("Mocked reply 2.")).toBeVisible(SLOW)
      await expect(composer).toBeEditable()
      await expect(composer).toBeInViewport({ ratio: 1 })
      await composer.click()
      await expect(composer).toBeFocused()
      await expectNoSideways(page)
      await page.screenshot({ path: `${SHOTS}/visit-${viewport.width}.png` })

      expect(errors).toEqual([])
    })
  })
}
