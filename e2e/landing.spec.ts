import { expect, test, type Page } from "@playwright/test"

// True once the fluid cursor has put any pixel on its canvas
const drawn = (page: Page) =>
  page.getByTestId("fluid-cursor").evaluate((canvas: HTMLCanvasElement) =>
    canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data.some((byte) => byte > 0),
  )

const size = async (page: Page, name: string, role: "link" | "button" = "button") => {
  const box = (await page.getByRole(role, { name, exact: true }).boundingBox())!
  return [Math.round(box.width), Math.round(box.height)]
}

test("sizes follow the design spec on a desktop screen", async ({ page }) => {
  // Without the slide-in, boxes are final as soon as they exist
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: 1280, height: 820 })
  await page.goto("/")

  expect(await size(page, "Looking for a talent?")).toEqual([186, 34])
  expect(await size(page, "GitHub Repo", "link")).toEqual([130, 32])
  for (const tile of ["Me", "Projects", "Skills", "Fun", "Contact"]) {
    expect(await size(page, tile), tile).toEqual([125, 82])
  }
  const logo = (await page.getByAltText(/Logo$/).boundingBox())!
  expect([logo.width, logo.height]).toEqual([132, 85])
  const input = (await page.locator("form").boundingBox())!
  expect([input.width, input.height]).toEqual([512, 62])
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("font-size", "72px")
})

test("nothing sticks out of a phone screen", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto("/")

  for (const name of ["Looking for a talent?", "Me", "Contact"]) {
    const box = (await page.getByRole("button", { name, exact: true }).boundingBox())!
    expect(box.x, name).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width, name).toBeLessThanOrEqual(375)
  }
  const heading = await page.getByRole("heading", { level: 1 }).boundingBox()
  expect(heading!.width).toBeLessThanOrEqual(343)
})

test("the cursor draws only when the pointer moves, then fades away", async ({ page }) => {
  await page.goto("/")
  await page.waitForLoadState("networkidle")
  expect(await drawn(page)).toBe(false)

  // Moves again on each try, in case the page was not listening yet
  let x = 100
  await expect
    .poll(async () => {
      await page.mouse.move((x += 40), 200, { steps: 4 })
      return drawn(page)
    })
    .toBe(true)
  await expect.poll(() => drawn(page)).toBe(false)
})

test("without WebGL2 the input and tiles fall back to CSS and still work", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, options?: unknown) {
      return type === "webgl2" ? null : original.call(this, type, options)
    } as typeof original
  })
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
  await page.goto("/")
  await page.waitForLoadState("networkidle")

  // An enabled button shows the page is live; the server's HTML is the fallback either way
  await page.getByPlaceholder("Ask me anything…").fill("What are your skills?")
  const submit = page.getByRole("button", { name: "Submit question" })
  await expect(submit).toBeEnabled()
  // The input and the five tiles
  await expect(page.locator('[data-glass="fallback"]')).toHaveCount(6)
  await expect(page.locator('[data-glass="webgl"]')).toHaveCount(0)

  await submit.click()
  await expect(page).toHaveURL(/\/chat\?query=What/)

  await page.goto("/")
  await page.waitForLoadState("networkidle")
  await page.getByRole("button", { name: "Projects", exact: true }).click()
  await expect(page).toHaveURL(/\/chat\?query=/)
})

test("reduced motion gets no cursor trail", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto("/")
  await page.waitForLoadState("networkidle")
  await page.mouse.move(100, 200)
  await page.mouse.move(600, 400, { steps: 10 })

  expect(await drawn(page)).toBe(false)
  await expect(page.getByTestId("fluid-cursor")).toBeHidden()
})
