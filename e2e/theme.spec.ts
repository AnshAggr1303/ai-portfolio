import { expect, test } from "@playwright/test"
import { content } from "../generated/content"
import config from "../portfolio.config"

test("the accent preset recolours bubbles, buttons and links", async ({ page }) => {
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
  await page.goto("/chat")
  const root = page.locator("html")
  await expect(root).toHaveAttribute("data-accent", config.accentPreset)

  await page.getByRole("button", { name: "Contact", exact: true }).click()
  const bubble = page.locator("div.bg-primary").first()
  const send = page.getByRole("button", { name: "Send message" })
  const link = page.getByTestId("contact-card").getByText(content.profile.email)

  // Set by hand, so that all three presets are checked from one build
  for (const [preset, accent, linkColour] of [
    ["blue", [0, 113, 227], [59, 130, 246]],
    ["violet", [124, 58, 237], [167, 139, 250]],
    ["teal", [15, 118, 110], [45, 212, 191]],
  ] as const) {
    await root.evaluate((html, value) => html.setAttribute("data-accent", value), preset)
    for (const [target, property, expected] of [
      [bubble, "background-color", accent],
      [send, "background-color", accent],
      [link, "color", linkColour],
    ] as const) {
      // color-mix() does not compute to rgb(), so paint the colour to compare it as bytes
      await expect
        .poll(() =>
          target.evaluate((el, name) => {
            const ctx = document.createElement("canvas").getContext("2d")!
            ctx.fillStyle = getComputedStyle(el).getPropertyValue(name)
            ctx.fillRect(0, 0, 1, 1)
            return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3))
          }, property),
          { message: `${preset} ${property}` },
        )
        .toEqual(expected)
    }
  }
})

test("the theme switch flips data-theme on a phone, and the choice survives a reload", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto("/")
  await page.waitForLoadState("networkidle")
  const root = page.locator("html")
  const start = config.defaultTheme
  const next = start === "dark" ? "light" : "dark"
  await expect(root).toHaveAttribute("data-theme", start)

  await page.getByRole("button", { name: `Switch to ${next} theme` }).click()
  await expect(root).toHaveAttribute("data-theme", next)

  await page.reload()
  await expect(root).toHaveAttribute("data-theme", next)
  await expect(page.getByRole("button", { name: `Switch to ${start} theme` })).toBeVisible()
})

test("a click on the theme switch leaves the visitor typing where they were", async ({ page }) => {
  await page.goto("/")
  await page.waitForLoadState("networkidle")
  const input = page.getByRole("textbox", { name: "Ask me anything" })
  await input.fill("half a question")
  await page.getByTestId("theme-switch").click()
  await expect(input).toBeFocused()
  await page.keyboard.type(", finished")
  await expect(input).toHaveValue("half a question, finished")
})

test("a reply with code is highlighted once the highlighter has downloaded", async ({ page }) => {
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "```js\nconst answer = 42\n```" } }))
  await page.goto("/chat")
  const input = page.getByPlaceholder("Ask me anything")
  await page.waitForLoadState("networkidle")
  await input.fill("Tell me something")
  await input.press("Enter")
  // The highlighter wraps each token in a span of its own
  await expect(page.locator("code span", { hasText: /^const$/ })).toBeVisible()
})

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
