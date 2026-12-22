import { expect, test } from "@playwright/test"
import { content } from "../generated/content"

const { name, role, tagline } = content.profile

test("title and description come from the profile", async ({ page }) => {
  await page.goto("/")
  await expect(page).toHaveTitle(`${name} - AI Portfolio`)
  const meta = (selector: string) => page.locator(selector).getAttribute("content")
  expect(await meta('meta[name="description"]')).toBe(`${role}. ${tagline}`)
  expect(await meta('meta[property="og:title"]')).toBe(`${name} - AI Portfolio`)
  expect(await meta('meta[name="twitter:card"]')).toBe("summary_large_image")
})

for (const [label, selector, attribute, size] of [
  ["favicon", 'link[rel="icon"]', "href", [96, 96]],
  ["apple touch icon", 'link[rel="apple-touch-icon"]', "href", [180, 180]],
  ["Open Graph image", 'meta[property="og:image"]', "content", [1200, 630]],
  ["Twitter image", 'meta[name="twitter:image"]', "content", [1200, 630]],
] as const) {
  test(`the ${label} is a PNG of the right size`, async ({ page, request }) => {
    await page.goto("/")
    const address = await page.locator(selector).getAttribute(attribute)
    // The preview images carry the public address, which isn't the test server's
    const { pathname, search } = new URL(address!, "http://localhost")
    const response = await request.get(pathname + search)
    expect(response.headers()["content-type"]).toBe("image/png")
    // Width and height sit at fixed places in a PNG's header
    const png = await response.body()
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual(size)
  })
}
