import { expect, test, type Page } from "@playwright/test"
import { content } from "../generated/content"

// Text a model can send that has no room to wrap on a phone
const LONG_REPLY = [
  `A link: https://example.com/${"averylongpathsegment".repeat(6)}`,
  "",
  `Inline \`${"identifier_".repeat(10)}\``,
  "",
  "```js",
  `const value = "${"x".repeat(120)}"`,
  "```",
].join("\n")

async function mockChat(page: Page, response = "Mocked reply.") {
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response } }))
}

async function ask(page: Page, question: string, response?: string) {
  await mockChat(page, response)
  await page.goto("/chat")
  await page.getByPlaceholder("Ask me anything").fill(question)
  await page.getByRole("button", { name: "Send message" }).click()
  await expect(page.getByTestId("composer")).toBeVisible()
}

// Anything that scrolls sideways or sticks out of the screen. The project card row and code blocks
// are meant to scroll inside their own box, so their contents are left out.
const sideways = (page: Page) =>
  page.evaluate(() => {
    const OWN_SCROLLER = '[data-testid="project-row"], pre, pre > div'
    const width = document.documentElement.clientWidth
    const found: string[] = []
    const name = (el: Element) => `${el.tagName} ${el.getAttribute("class") ?? ""}`.slice(0, 90)
    if (document.documentElement.scrollWidth > width) found.push("the page scrolls")
    for (const el of document.body.querySelectorAll<HTMLElement>("*")) {
      // Decoration that is clipped on purpose, and things that are not on screen at all
      if (el.closest('[aria-hidden="true"], canvas, dialog:not([open]), nextjs-portal')) continue
      if (el.parentElement?.closest(OWN_SCROLLER)) continue
      const { overflowX } = getComputedStyle(el)
      const scrolls = (overflowX === "auto" || overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1
      if (scrolls && !el.matches(OWN_SCROLLER)) found.push(`scrolls: ${name(el)}`)
      const box = el.getBoundingClientRect()
      if (box.width > 1 && (box.right > width + 1 || box.left < -1)) found.push(`sticks out: ${name(el)}`)
    }
    return found
  })

// Polled, because replies slide in and the glass sizes itself after its first frame
const expectNoSideways = (page: Page) => expect.poll(() => sideways(page), { timeout: 15_000 }).toEqual([])

test.describe("at 375px", () => {
  test.use({ viewport: { width: 375, height: 812 } })

  for (const path of ["/", "/no-such-page", "/chat"]) {
    test(`${path} has no horizontal scroll`, async ({ page }) => {
      await page.goto(path)
      await page.evaluate(() => document.fonts.ready)
      await expectNoSideways(page)
    })
  }

  // One question for each kind of reply
  for (const question of [
    "Who are you?",
    "What are your projects?",
    "What are your skills?",
    "How can I contact you?",
    "Can I see your resume?",
    "Show me your adventure photos",
    "Are you available for internships?",
  ]) {
    test(`"${question}" has no horizontal scroll`, async ({ page }) => {
      test.slow()
      await ask(page, question)
      await expect(page.getByText("Mocked reply.")).toBeVisible()
      await expectNoSideways(page)
    })
  }

  test("a reply with long links and code has no horizontal scroll", async ({ page }) => {
    await ask(page, "Tell me something", LONG_REPLY)
    await expect(page.getByText("A link:")).toBeVisible()
    await expectNoSideways(page)
  })

  test("a long unbroken question has no horizontal scroll", async ({ page }) => {
    await ask(page, `https://example.com/${"averylongpathsegment".repeat(6)}`)
    await expect(page.getByText("Mocked reply.")).toBeVisible()
    await expectNoSideways(page)
  })

  test("the More drawer and a project sheet have no horizontal scroll", async ({ page }) => {
    test.slow()
    await mockChat(page)
    await page.goto("/chat")
    await page.getByRole("button", { name: "More" }).click()
    await expect(page.getByTestId("more-sheet")).toBeVisible()
    await expectNoSideways(page)
    await page.keyboard.press("Escape")
    await expect(page.getByTestId("more-sheet")).toBeHidden()

    await ask(page, "What are your projects?")
    await page.getByRole("button", { name: `Open ${content.projects[0].title}` }).click()
    await expect(page.getByRole("dialog", { name: content.projects[0].title })).toBeVisible()
    await expectNoSideways(page)
  })

  test("the project cards scroll sideways and snap", async ({ page }) => {
    await ask(page, "What are your projects?")
    await expect(page.getByText("Mocked reply.")).toBeVisible()
    const row = page.getByTestId("project-row")
    await expect(row).toHaveCSS("scroll-snap-type", "x mandatory")
    expect(await row.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0)

    // Let go between two cards and the row comes to rest with one of them in the middle
    // Worked out from the second card, which can be centred however many projects there are
    await row.evaluate((el) => {
      const card = el.querySelectorAll('[role="button"]')[1].getBoundingClientRect()
      el.scrollBy({ left: card.left + card.width / 2 - el.getBoundingClientRect().left - el.clientWidth / 2 - 60 })
    })
    const offCentre = () =>
      row.evaluate((el) => {
        const middle = el.getBoundingClientRect().left + el.clientWidth / 2
        const gaps = [...el.querySelectorAll('[role="button"]')].map((card) => {
          const box = card.getBoundingClientRect()
          return Math.abs(box.left + box.width / 2 - middle)
        })
        return Math.min(...gaps)
      })
    await expect.poll(offCentre).toBeLessThan(2)
  })
})

test("with reduced motion no page has a cursor trail, tilt or sheen", async ({ page }) => {
  test.slow()
  await page.emulateMedia({ reducedMotion: "reduce" })

  const expectStill = async () => {
    await expect(page.locator("[data-glass=webgl], .tactile-credit-card")).toHaveCount(0)
    await expect(page.getByTestId("composer-glint").filter({ visible: true })).toHaveCount(0)
    // Every tilting thing moves itself with an inline transform
    for (const target of await page.locator("[data-max-tilt], [role=button][aria-label^='Open ']").all()) {
      await target.hover({ position: { x: 24, y: 24 } })
      await page.waitForTimeout(300)
      expect(await target.evaluate((el) => (el as HTMLElement).style.transform)).toBe("")
    }
  }

  await page.goto("/")
  await page.mouse.move(100, 100)
  await page.mouse.move(600, 400, { steps: 10 })
  await expect(page.locator("canvas").filter({ visible: true })).toHaveCount(0)
  await expectStill()

  for (const question of ["What are your projects?", "How can I contact you?", "Are you available for internships?"]) {
    await ask(page, question)
    await expect(page.getByText("Mocked reply.")).toBeVisible()
    await expectStill()
  }
})
