import { expect, test, type Page } from "@playwright/test"

const REPLY = "Mocked reply."
const mockChat = (page: Page, status = 200) =>
  page.route("**/api/chat", (route) =>
    route.fulfill({ status, json: status === 200 ? { response: REPLY } : { error: "Something went wrong" } }),
  )

function pageErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  return errors
}

const composer = (page: Page) => page.getByPlaceholder("Ask me anything")
const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)

for (const width of [375, 1280]) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 812 } })

    test(`C3: / and /chat are served without script errors at ${width}px`, async ({ page }) => {
      const errors = pageErrors(page)
      await mockChat(page)
      for (const path of ["/", "/chat"]) {
        const response = await page.goto(path)
        expect(response?.status(), path).toBe(200)
        await expect(composer(page), path).toBeVisible()
        expect(await scrollsSideways(page), path).toBe(false)
      }
      expect(errors).toEqual([])
    })
  })
}

test.describe("on a 375px phone without WebGL or motion", () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test("C3: a question can still be sent by keyboard alone", async ({ page }) => {
    const errors = pageErrors(page)
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return type.startsWith("webgl") ? null : (original as Function).call(this, type, ...rest)
      } as typeof original
    })
    await page.emulateMedia({ reducedMotion: "reduce" })
    await mockChat(page)
    await page.goto("/chat")
    await composer(page).fill("Tell me something")
    await composer(page).press("Enter")
    await expect(page.getByText(REPLY)).toBeVisible()
    expect(errors).toEqual([])
  })
})

test("C3: /chat takes HTML, emoji and very long text from the address without running it", async ({ page }) => {
  const errors = pageErrors(page)
  const dialogs: string[] = []
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message())
    void dialog.dismiss()
  })
  await mockChat(page)
  const query = `<img src=x onerror=alert(1)><script>alert(2)</script> ünïcode 🚀 ${"long ".repeat(300)}`
  const response = await page.goto(`/chat?query=${encodeURIComponent(query)}`)
  expect(response?.status()).toBe(200)
  await expect(page.getByText(REPLY)).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText("<script>alert(2)</script>", { exact: false }).first()).toBeVisible()
  expect(dialogs).toEqual([])
  expect(errors).toEqual([])
})

for (const status of [429, 500]) {
  test(`C3: /chat stays usable when the chat API answers ${status}`, async ({ page }) => {
    const errors = pageErrors(page)
    await mockChat(page, status)
    await page.goto("/chat")
    await composer(page).fill("Tell me something")
    const answered = page.waitForResponse("**/api/chat")
    await composer(page).press("Enter")
    await answered
    await expect(page.getByText("Tell me something")).toBeVisible()
    await composer(page).fill("and again")
    await expect(composer(page)).toHaveValue("and again")
    expect(errors).toEqual([])
  })
}

test("C3: back, forward and reload keep both pages working", async ({ page }) => {
  const errors = pageErrors(page)
  await mockChat(page)
  await page.goto("/")
  await composer(page).fill("Tell me something")
  await composer(page).press("Enter")
  await expect(page).toHaveURL(/\/chat\?query=/)
  await expect(page.getByText(REPLY)).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/localhost:\d+\/$/)
  await expect(composer(page)).toBeVisible()
  await page.goForward()
  await expect(page).toHaveURL(/\/chat/)
  await page.reload()
  await expect(composer(page)).toBeVisible()
  expect(errors).toEqual([])
})

test("C5: every kind of response still sends the security headers", async ({ request }) => {
  const responses = {
    "/": await request.get("/"),
    "/chat with a query": await request.get("/chat?query=hello"),
    "a missing page": await request.get("/no-such-page"),
    "a static file": await request.get("/placeholder.webp"),
    // Rejected before any model call, so no key is needed
    "a bad chat request": await request.post("/api/chat", { data: {} }),
  }
  for (const [name, response] of Object.entries(responses)) {
    const headers = response.headers()
    expect(headers["content-security-policy"], name).toContain("default-src 'self'")
    expect(headers["content-security-policy"], name).toContain("frame-ancestors 'none'")
    expect(headers["content-security-policy"], name).not.toContain("unsafe-eval")
    expect(headers["strict-transport-security"], name).toBe("max-age=63072000")
    expect(headers["x-content-type-options"], name).toBe("nosniff")
    expect(headers["referrer-policy"], name).toBe("strict-origin-when-cross-origin")
    expect(headers["permissions-policy"], name).toBe(
      "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    )
  }
})

test("C5: the image optimizer still answers with AVIF or WebP as the browser accepts", async ({ request }) => {
  const url = `/_next/image?url=${encodeURIComponent("/placeholder.webp")}&w=640&q=75`
  for (const [accept, type] of [
    ["image/avif,image/webp,*/*", "image/avif"],
    ["image/webp,*/*", "image/webp"],
  ]) {
    const response = await request.get(url, { headers: { accept } })
    expect(response.status(), accept).toBe(200)
    expect(response.headers()["content-type"], accept).toBe(type)
  }
})
