import { expect, test, type Page } from "@playwright/test"

async function openChat(page: Page, button: string) {
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
  await page.goto("/chat")
  await page.getByRole("button", { name: button }).click()
}

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 375, height: 812 },
]) {
  test(`More drawer is a dark sheet with grouped rows at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await openChat(page, "More")

    const sheet = page.getByTestId("more-sheet")
    const height = viewport.height * 0.85
    // Polled: the sheet slides up from the bottom
    await expect
      .poll(async () => {
        const box = await sheet.boundingBox()
        return box && [Math.round(box.width), Math.round(box.height), Math.round(box.y + box.height)]
      })
      .toEqual([Math.min(viewport.width, 512), Math.round(height), viewport.height])
    await expect(sheet).toHaveCSS("border-radius", "24px 24px 0px 0px")

    // The list scrolls inside the sheet, and touch is left free to scroll it
    const list = page.getByTestId("more-list")
    expect(await sheet.evaluate((el) => getComputedStyle(el).touchAction)).toBe("auto")
    // The owner's questions overflow but a short list doesn't, so pad it until any list must
    await list.evaluate((el) => {
      const rows = [...el.children]
      while (el.scrollHeight <= window.innerHeight * 2) el.append(...rows.map((row) => row.cloneNode(true)))
    })
    const [listBox, sheetBox] = [await list.boundingBox(), await sheet.boundingBox()]
    expect(listBox!.y + listBox!.height).toBeLessThanOrEqual(sheetBox!.y + sheetBox!.height + 1)
    await list.hover()
    await page.mouse.wheel(0, 400)
    await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)

    // Stretch the 600ms close delay, or a busy machine can miss the selected row
    await page.evaluate(() => {
      const real = window.setTimeout.bind(window)
      window.setTimeout = ((handler: TimerHandler, ms?: number) =>
        real(handler, ms === 600 ? 3000 : ms)) as typeof window.setTimeout
    })
    const row = list.getByRole("button").first()
    await row.click()
    await expect(row).toHaveCSS("background-color", /0 113 227|0, 113, 227|0 0\.443\d* 0\.890\d*/)
    await expect(sheet).toBeHidden()
    await expect(page.getByRole("dialog")).toBeHidden()
  })
}

test("More drawer closes with Escape, the close button and a tap outside", async ({ page }) => {
  await openChat(page, "More")
  const dialog = page.getByRole("dialog", { name: "More options" })

  await expect(dialog).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()

  await page.getByRole("button", { name: "More" }).click()
  await dialog.getByRole("button", { name: "Close" }).click()
  await expect(dialog).toBeHidden()

  await page.getByRole("button", { name: "More" }).click()
  await page.getByTestId("more-overlay").click({ position: { x: 10, y: 10 } })
  await expect(dialog).toBeHidden()
})

test("skills are dark gradient chips without WebGL", async ({ page }) => {
  await openChat(page, "Skills")

  const chip = page.getByTestId("skill-chip").first()
  await expect(chip).toHaveCSS("background-image", "linear-gradient(rgb(37, 40, 46), rgb(23, 25, 29))")
  await expect(chip.locator("svg")).toBeVisible()
  await expect(chip.locator("xpath=..").locator("canvas, [data-glass]")).toHaveCount(0)
})
