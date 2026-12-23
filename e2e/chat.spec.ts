import { expect, test, type Page } from "@playwright/test"

async function openProfile(page: Page) {
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
  await page.goto("/chat")
  await page.getByRole("button", { name: "About Me" }).click()
}

test("chat view follows the design spec", async ({ page }) => {
  await openProfile(page)

  const composer = page.getByTestId("composer")
  await expect.poll(async () => await composer.boundingBox()).toMatchObject({ width: 672, height: 54 })
  await expect(page.getByTestId("composer-glint")).toBeVisible()

  const bubble = page.getByText("Show me your profile").locator("xpath=ancestor::div[contains(@class,'bg-primary')]")
  await expect(bubble).toHaveCSS("background-color", /0 113 227|0, 113, 227|0 0\.443\d* 0\.890\d*/)
  await expect(bubble).toHaveCSS("color", /255, 255, 255|1 1 1/)

  // The photo is still: no animation on it or around it, and nothing changes on hover
  const photo = page.getByTestId("profile-card").getByRole("img")
  await expect.poll(async () => await photo.boundingBox()).toMatchObject({ width: 360, height: 360 })
  await photo.hover()
  const effects = await photo.evaluate((img) =>
    [img, img.parentElement!].map((el) => {
      const style = getComputedStyle(el)
      return [style.animationName, style.borderTopWidth, style.transform]
    }),
  )
  expect(effects).toEqual([
    ["none", "0px", "none"],
    ["none", "0px", "none"],
  ])
})

// Nothing may stick out sideways, neither the page nor the scrolling message list
async function expectNoHorizontalOverflow(page: Page) {
  const overflowing = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll<HTMLElement>(".overflow-y-auto")]
      .filter((el) => el.scrollWidth > el.clientWidth)
      .map((el) => el.className),
  )
  expect(overflowing).toEqual([])
}

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 375, height: 812 },
]) {
  test(`composer, chips and profile card fit at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
    await page.goto("/chat")

    const composer = page.getByTestId("composer")
    await expect(composer).toBeInViewport({ ratio: 1 })
    for (const name of ["About Me", "Projects", "Skills", "Contact", "More"]) {
      await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 })
    }
    await expectNoHorizontalOverflow(page)

    await page.getByRole("button", { name: "About Me" }).click()
    const card = page.getByTestId("profile-card")
    await expect(card.getByRole("heading", { level: 1 })).toBeVisible()
    await expect(card.getByRole("img")).toBeVisible()
    // The follow-up reply is the last thing to arrive
    await expect(page.getByText("Mocked reply.")).toBeVisible()
    await expect(composer).toBeInViewport({ ratio: 1 })
    await expectNoHorizontalOverflow(page)
  })
}

// The composer without WebGL glass: the CSS fallback, still able to send
async function expectFallbackComposerWorks(page: Page) {
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
  await page.goto("/chat")

  const composer = page.getByTestId("composer")
  await expect(composer).toBeVisible()
  await page.getByPlaceholder("Ask me anything").fill("Hello there")
  await page.getByRole("button", { name: "Send message" }).click()

  await expect(page.getByText("Hello there")).toBeVisible()
  await expect(page.getByText("Mocked reply.")).toBeVisible()
  // Checked after the reply, when the page has certainly hydrated and chosen glass or fallback
  await expect(composer.locator("[data-glass]")).toHaveAttribute("data-glass", "fallback")
  await expect(composer.locator("canvas")).toHaveCount(0)
}

test("reduced motion turns the glint and the WebGL glass off", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await expectFallbackComposerWorks(page)
  await expect(page.getByTestId("composer-glint")).toBeHidden()
})

test("without WebGL2 the composer falls back to CSS and still works", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === "webgl2" ? null : Reflect.apply(getContext, this, [type, ...rest])
    } as typeof getContext
  })

  await expectFallbackComposerWorks(page)
  expect(errors).toEqual([])
})

test("send waits for the answer to the question in the address", async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route("**/api/chat", async (route) => {
    await held
    await route.fulfill({ json: { response: "Mocked reply." } })
  })
  // A card question shows its card first, so the composer is on screen while the line is still coming
  await page.goto(`/chat?query=${encodeURIComponent("What are your projects?")}`)

  await page.getByPlaceholder("Ask me anything").fill("And another thing")
  const send = page.getByRole("button", { name: "Send message" })
  await expect(send).toBeDisabled()
  release()
  await expect(send).toBeEnabled()
})
