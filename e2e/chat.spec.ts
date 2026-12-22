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
  const photo = page.locator("img[src='/profile.png']")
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

test("reduced motion turns the composer glint off", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto("/chat")

  await expect(page.getByPlaceholder("Ask me anything")).toBeVisible()
  await expect(page.getByTestId("composer-glint")).toBeHidden()
})
