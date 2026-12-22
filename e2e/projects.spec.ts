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

const glassCards = (page: Page) => page.locator(".tactile-credit-card")

// Every card is the CSS one, and it still opens
async function expectFallbackCards(page: Page) {
  await expect(cards(page).locator("[data-glass=fallback]")).toHaveCount(content.projects.length)
  await expect(glassCards(page)).toHaveCount(0)
  await cards(page).first().click()
  await expect(page.getByRole("dialog", { name: content.projects[0].title })).toBeVisible()
}

for (const width of [1280, 375]) {
  test(`at ${width}px no card text is clipped and nothing overflows sideways`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await showProjects(page)
    await expect(glassCards(page)).toHaveCount(content.projects.length)
    await page.evaluate(() => document.fonts.ready)

    const clipped = await cards(page).evaluateAll((all) =>
      all.flatMap((card) => {
        const box = card.getBoundingClientRect()
        return [...card.querySelectorAll<HTMLElement>("span, div")]
          .filter((el) => el.textContent)
          .filter((el) => {
            const rect = el.getBoundingClientRect()
            const outside =
              rect.left < box.left - 1 || rect.right > box.right + 1 ||
              rect.top < box.top - 1 || rect.bottom > box.bottom + 1
            // Only an element that hides its overflow can cut off its own text
            const cut =
              getComputedStyle(el).overflow !== "visible" &&
              (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
            return outside || cut
          })
          .map((el) => `${card.getAttribute("aria-label")}: ${el.textContent}`)
      }),
    )
    expect(clipped).toEqual([])

    // The card row scrolls on purpose; nothing around it may
    const overflowing = () =>
      cards(page).first().evaluate((card) => {
        const found: string[] = []
        const row = card.closest('[data-testid="project-row"]')!
        for (let el = row.parentElement; el; el = el.parentElement) {
          if (el.scrollWidth > el.clientWidth + 1) found.push(`${el.tagName} ${el.className}`)
        }
        return found
      })
    await expect.poll(overflowing).toEqual([])

    await cards(page).first().click()
    const sheet = page.getByRole("dialog")
    await expect(sheet).toBeVisible()
    expect(await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  })
}

test("reduced motion gets the CSS cards", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await showProjects(page)
  await cards(page).first().hover()
  await expect(cards(page).first().locator("[data-glass=fallback]")).toHaveCSS("transform", "none")
  await expectFallbackCards(page)
})

test("a browser without WebGL2 gets the CSS cards", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === "webgl2" ? null : Reflect.apply(getContext, this, [type, ...rest])
    } as typeof getContext
  })
  await showProjects(page)
  await expectFallbackCards(page)
  expect(errors).toEqual([])
})

test("asking for projects again and again leaves no card blank", async ({ page }) => {
  // Software WebGL draws every card on the page, which is slow on a CI runner
  test.slow()
  // Enough sets that one WebGL context per card would pass the browser's limit of 16
  const sets = 4
  await page.addInitScript(() => {
    const contexts = new Set<HTMLCanvasElement>()
    Object.assign(window, { webgl2Canvases: contexts })
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      const context = Reflect.apply(getContext, this, [type, ...rest])
      if (type === "webgl2" && context) contexts.add(this)
      return context
    } as typeof getContext
  })
  await showProjects(page)

  const input = page.getByPlaceholder("Ask me anything")
  const replies = page.getByText("Mocked reply.")
  const rows = page.getByRole("group", { name: "Filter projects" })
  for (let asked = 1; asked < sets; asked++) {
    await expect(replies).toHaveCount(asked)
    await input.fill("Show me your projects")
    await input.press("Enter")
    await expect(rows).toHaveCount(asked + 1)
  }
  await expect(replies).toHaveCount(sets)

  // Only the newest reply is glass, so the page total does not grow with the chat
  const projectReplies = page.getByTestId("projects-reply")
  const latest = projectReplies.last()
  const total = content.projects.length
  await expect(projectReplies).toHaveCount(sets)
  await expect(glassCards(page)).toHaveCount(total)
  await expect(latest.locator(".tactile-credit-card")).toHaveCount(total)
  await expect(rows.locator("[data-glass=webgl]")).toHaveCount(1)
  await expect(latest.locator("[data-glass=webgl]")).toHaveCount(1)

  for (let reply = 0; reply < sets - 1; reply++) {
    const earlier = projectReplies.nth(reply)
    await expect(earlier.locator("canvas")).toHaveCount(0)
    await expect(cards(page).locator("[data-glass=fallback]")).toHaveCount((sets - 1) * total)
    for (const [index, project] of content.projects.entries()) {
      const face = earlier.getByRole("button", { name: `Open ${project.title}` }).locator("[data-glass=fallback]")
      await face.scrollIntoViewIfNeeded()
      for (const text of [project.title, project.year]) {
        await expect(face.getByText(text, { exact: true }), `reply ${reply}, card ${index}`).toBeVisible()
      }
    }
  }

  // Each card paints the shared context's output onto its own 2D canvas
  for (let index = 0; index < total; index++) {
    const card = latest.locator(".tactile-credit-card").nth(index)
    await card.scrollIntoViewIfNeeded()
    await expect
      .poll(
        // Looked up in the page, so a missing canvas fails with the message below and not a test timeout
        () =>
          card.evaluate((el) => {
            const canvas = el.querySelector("canvas")
            if (!canvas || !canvas.width || !canvas.height) return false
            const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height)
            return data.some((value, i) => i % 4 === 3 && value > 0)
          }),
        { message: `card ${index} of the latest reply never painted`, timeout: 15_000 },
      )
      .toBe(true)
  }

  // An earlier reply still filters and opens
  const first = projectReplies.first()
  await first.getByRole("button", { name: "AI", exact: true }).click()
  const ai = content.projects.filter((p) => p.category === "ai")
  await expect(first.getByRole("button", { name: /^Open / })).toHaveCount(ai.length)
  await first.getByRole("button", { name: "All", exact: true }).click()
  await first.getByRole("button", { name: `Open ${content.projects[0].title}` }).click()
  await expect(page.getByRole("dialog", { name: content.projects[0].title })).toBeVisible()

  // The support probe and the library's shared renderer, however many cards there are
  const used = await page.evaluate(() => (window as unknown as { webgl2Canvases: Set<unknown> }).webgl2Canvases.size)
  expect(used).toBeLessThanOrEqual(2)
})
