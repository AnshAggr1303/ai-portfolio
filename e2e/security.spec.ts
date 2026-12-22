import { expect, test, type Page } from "@playwright/test"
import { content } from "../generated/content"

// Collects every CSP violation the browser reports, from the first byte of each page
async function watchViolations(page: Page) {
  const violations: string[] = []
  await page.exposeFunction("reportViolation", (v: string) => violations.push(v))
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      // @ts-expect-error injected by exposeFunction
      window.reportViolation(`${e.violatedDirective} ${e.blockedURI}`)
    })
  })
  return violations
}

test("pages send the security headers", async ({ request }) => {
  for (const path of ["/", "/chat"]) {
    const headers = (await request.get(path)).headers()
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'")
    expect(headers["content-security-policy"]).not.toContain("unsafe-eval")
    expect(headers["strict-transport-security"]).toContain("max-age=")
    expect(headers["x-content-type-options"]).toBe("nosniff")
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin")
    expect(headers["permissions-policy"]).toContain("camera=()")
  }
})

const loaded = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0

// A silent listener also reports nothing, so prove the policy refuses a host it doesn't list
test("an unlisted host is blocked", async ({ page }) => {
  const violations = await watchViolations(page)
  await page.goto("/")
  await page.evaluate(() => {
    new Image().src = "https://example.com/x.png"
  })
  await expect.poll(() => violations).toContain("img-src https://example.com/x.png")
})

test("the landing logo loads", async ({ page }) => {
  await page.goto("/")
  await expect.poll(() => page.getByAltText(`${content.profile.firstName} Logo`).evaluate(loaded)).toBe(true)
})

test("project detail modal shows its images under the CSP", async ({ page }) => {
  const violations = await watchViolations(page)
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))

  await page.goto(`/chat?query=${encodeURIComponent("What are your projects?")}`)
  const [project] = content.projects
  const [image] = project.media.images
  await page.getByRole("button", { name: `Open ${project.title}` }).click()
  const screenshot = page.getByRole("dialog").getByAltText(image.alt)
  await screenshot.scrollIntoViewIfNeeded()
  await expect.poll(() => screenshot.evaluate(loaded)).toBe(true)
  // Served resized by the image optimizer, not as the raw file from public/ (which SVGs are)
  await expect(screenshot).toHaveAttribute("src", image.src.endsWith(".svg") ? image.src : /^\/_next\/image\?/)
  expect(violations).toEqual([])
})

test("landing and chat components load without CSP violations",async ({ page }) => {
  // Loads eight pages, several drawing WebGL glass, which is slow without a GPU (as on CI)
  test.slow()
  const violations = await watchViolations(page)
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))

  await page.goto("/")
  await page.mouse.move(200, 200)
  await page.mouse.move(600, 400, { steps: 10 })
  await page.waitForLoadState("networkidle")
  expect(violations).toEqual([])

  // Each question renders a different component, which pulls its own images and fonts
  const questions = ["Who are you?", "What are your projects?", "What are your skills?",
    "What's the craziest thing you've ever done?", "How can I contact you?", "Show me your resume",
    "Are you looking for an internship?"]
  for (const question of questions) {
    await page.goto(`/chat?query=${encodeURIComponent(question)}`)
    await expect(page.getByText("Mocked reply.").first()).toBeVisible({ timeout: 20_000 })
    await page.waitForLoadState("networkidle")
    expect(violations, question).toEqual([])
  }
})
