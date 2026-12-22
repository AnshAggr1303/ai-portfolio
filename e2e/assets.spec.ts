import { expect, test, type Page } from "@playwright/test"
import { content } from "../generated/content"

// Every picture and file the pages point at has to be there. CI's template job runs this with the
// owner's files deleted, which catches paths that only exist once the code runs (`/${slug}.webp`).
async function missingFiles(page: Page) {
  const urls = await page.evaluate(() => {
    const found = [...document.querySelectorAll("img, video, source, a, link[rel*=icon]")].flatMap((el) =>
      ["src", "poster", "href"].map((name) => el.getAttribute(name)),
    )
    // This site's own files only: pages and other people's links are not our business
    return found.filter((url): url is string => !!url && /^\/(?!\/)/.test(url) && /[.?]/.test(url))
  })
  const missing: string[] = []
  for (const url of new Set(urls)) {
    const response = await page.request.get(url)
    if (!response.ok()) missing.push(`${response.status()} ${url}`)
  }
  return missing
}

test("no page or card points at a missing file", async ({ page }) => {
  // Draws WebGL glass on every page, which is slow without a GPU
  test.slow()
  const failed: string[] = []
  page.on("response", (response) => {
    if (response.status() >= 400 && new URL(response.url()).pathname !== "/api/chat") failed.push(response.url())
  })
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))

  await page.goto("/")
  expect(await missingFiles(page), "/").toEqual([])

  const questions = ["Who are you?", "What are your skills?", "Show me your adventure photos",
    "How can I contact you?", "Show me your resume", "Are you available for internships?"]
  for (const question of questions) {
    await page.goto(`/chat?query=${encodeURIComponent(question)}`)
    await expect(page.getByText("Mocked reply.")).toBeVisible({ timeout: 20_000 })
    await page.waitForLoadState("networkidle")
    expect(await missingFiles(page), question).toEqual([])
  }

  await page.goto(`/chat?query=${encodeURIComponent("What are your projects?")}`)
  for (const { title } of content.projects) {
    await page.getByRole("button", { name: `Open ${title}` }).click()
    const dialog = page.getByRole("dialog", { name: title })
    await expect(dialog).toBeVisible()
    expect(await missingFiles(page), title).toEqual([])
    await page.keyboard.press("Escape")
    await expect(dialog).toBeHidden()
  }

  expect(failed).toEqual([])
})
