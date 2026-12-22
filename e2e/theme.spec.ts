import { expect, test } from "@playwright/test"

test("every page has the dark background and self-hosted fonts", async ({ page }) => {
  // A light OS setting must not switch the site to light
  await page.emulateMedia({ colorScheme: "light" })
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))

  for (const path of ["/", "/chat", "/no-such-page"]) {
    await page.goto(path)
    const theme = await page.evaluate(async () => {
      await document.fonts.ready
      const body = getComputedStyle(document.body)
      const layers = getComputedStyle(document.body, "::before")
      // Only the first family: the next one is next/font's fallback, local(Arial), and asking for it
      // fails with a NetworkError on machines without Arial, such as the CI runner
      const mono = getComputedStyle(document.documentElement)
        .getPropertyValue("--font-jetbrains-mono")
        .split(",")[0]
      // color-mix() does not compute to rgb(), so paint the colour to compare it as bytes
      const ctx = document.createElement("canvas").getContext("2d")!
      ctx.fillStyle = body.backgroundColor
      ctx.fillRect(0, 0, 1, 1)
      return {
        background: Array.from(ctx.getImageData(0, 0, 1, 1).data),
        position: layers.position,
        animation: layers.animationName,
        gradients: layers.backgroundImage.match(/gradient\(/g)?.length,
        font: body.fontFamily,
        monoLoads: (await document.fonts.load(`500 16px ${mono}`)).length > 0,
      }
    })
    expect(theme, path).toMatchObject({
      background: [20, 21, 23, 255],
      position: "fixed",
      animation: "none",
      gradients: 5,
      monoLoads: true,
    })
    expect(theme.font, path).toMatch(/Inter/)
  }
})
