import { expect, test, type Page } from "@playwright/test"

// Visitor journeys for #54 (strict production builds), run against the real `next build` output
// that playwright.config.ts serves with a placeholder Gemini key.

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]

// "Unchanged" (C5): the values the site sent before strict builds were turned on
const SECURITY_HEADERS = {
  "content-security-policy": [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; "),
  "strict-transport-security": "max-age=63072000",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
}

// Numbered replies, so a second answer cannot be mistaken for the first
async function mockChat(page: Page) {
  let calls = 0
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: `Mocked reply ${++calls}.` } }))
}

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${message.text()} ${message.location().url}`)
  })
  return errors
}

// Neither the page nor a vertically scrolling list may scroll sideways. The project row is meant to.
const expectNoSideways = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(() =>
          [document.documentElement, ...document.body.querySelectorAll<HTMLElement>("*")]
            .filter((el) => {
              const scroller =
                el === document.documentElement ||
                (["auto", "scroll"].includes(getComputedStyle(el).overflowY) &&
                  !el.matches('[data-testid="project-row"], pre, pre *'))
              return scroller && el.scrollWidth > el.clientWidth + 1
            })
            .map((el) => `${el.tagName} ${el.getAttribute("data-testid") ?? ""} ${el.scrollWidth}>${el.clientWidth}`),
        ),
      // Replies slide in and the glass sizes itself after its first frame
      { timeout: 15_000 },
    )
    .toEqual([])

const loaded = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0

for (const viewport of VIEWPORTS) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport })

    test(`C3: a visitor asks from the landing page and keeps chatting (${viewport.width}px)`, async ({ page }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)

      const landing = await page.goto("/")
      expect(landing?.status()).toBe(200)
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      await expectNoSideways(page)

      await page.getByPlaceholder("Ask me anything…").fill("Who are you?")
      await page.getByRole("button", { name: "Submit question" }).click()

      await expect(page).toHaveURL(/\/chat\?query=/)
      const card = page.getByTestId("profile-card")
      await expect(card.getByRole("heading", { level: 1 })).toBeVisible()
      await expect.poll(() => card.getByRole("img").evaluate(loaded)).toBe(true)
      await expect(page.getByText("Mocked reply 1.")).toBeVisible()
      await expectNoSideways(page)

      // The page still works afterwards: no overlay in the way of the composer
      const input = page.getByPlaceholder("Ask me anything")
      await input.click()
      await input.fill("Tell me something")
      await page.getByRole("button", { name: "Send message" }).click()
      await expect(page.getByText("Mocked reply 2.")).toBeVisible()
      await expect(input).toHaveValue("")
      await expect(page.getByTestId("composer")).toBeInViewport({ ratio: 1 })
      await expectNoSideways(page)

      await page.screenshot({ path: `test-results/eval-54/landing-to-chat-${viewport.width}.png` })
      expect(errors).toEqual([])
    })

    test(`C5: a visitor gets the same security headers and modern images (${viewport.width}px)`, async ({ page }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)

      const landing = await page.goto("/")
      expect(await landing!.allHeaders()).toMatchObject(SECURITY_HEADERS)

      const chat = await page.goto("/chat")
      expect(chat?.status()).toBe(200)
      expect(await chat!.allHeaders()).toMatchObject(SECURITY_HEADERS)

      await page.getByRole("button", { name: "About Me" }).click()
      const photo = page.getByTestId("profile-card").getByRole("img")
      await expect.poll(() => photo.evaluate(loaded)).toBe(true)
      await expect(page.getByText("Mocked reply 1.")).toBeVisible()
      await expectNoSideways(page)

      // images.formats: the optimizer answers in the best format the browser accepts
      const src = (await photo.getAttribute("src"))!
      // An SVG is served as is; raster pictures go through the optimizer
      if (!src.endsWith(".svg")) {
        expect(new URL(src, page.url()).pathname).toBe("/_next/image")
        for (const format of ["image/avif", "image/webp"]) {
          const image = await page.request.get(src, { headers: { accept: `${format},*/*` } })
          expect(image.status()).toBe(200)
          expect(image.headers()["content-type"]).toBe(format)
        }
      }

      await page.screenshot({ path: `test-results/eval-54/headers-and-images-${viewport.width}.png` })
      expect(errors).toEqual([])
    })
  })
}
