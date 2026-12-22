import { expect, test, type Locator, type Page } from "@playwright/test"

// Tall enough that the resume card is fully on screen
test.use({ viewport: { width: 1280, height: 1400 } })

// The degrees come from docs/design-spec.md, "Glass cards"
const CARDS = [
  { id: "contact-card", ask: "Show me your contact details", maxTilt: 12 },
  { id: "adventure-card", ask: "Show me your adventure photos", maxTilt: 12 },
  { id: "resume-card", ask: "Can I see your resume?", maxTilt: 8 },
  { id: "internship-card", ask: "Are you available for internships?", maxTilt: 6 },
]

async function openCard(page: Page, ask: string, id: string) {
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
  await page.goto("/chat")
  await page.getByPlaceholder("Ask me anything").fill(ask)
  await page.getByRole("button", { name: "Send message" }).click()
  // The follow-up reply arrives last and scrolls the list, so wait for it before pointing at things
  await expect(page.getByText("Mocked reply.")).toBeVisible()
  const card = page.getByTestId(id)
  await expect(card).toBeVisible()
  return card
}

// Degrees of sideways lean, 0 when the card has no transform
const lean = (card: Locator) =>
  card.evaluate((el) => Math.abs(Number(el.style.transform.match(/rotateY\((-?[\d.]+)deg\)/)?.[1] ?? 0)))

// The easing moves once per frame, and CI draws software WebGL at only a few frames a second
const SLOW = { timeout: 25_000 }

async function expectTilt(card: Locator, maxTilt: number) {
  await card.hover({ position: { x: 24, y: 24 } })
  // Near the corner the card gets close to its full lean (the reference scales it by 1.08)
  await expect.poll(() => lean(card), SLOW).toBeGreaterThan(maxTilt * 0.8)
  expect(await lean(card)).toBeLessThanOrEqual(maxTilt * 1.08)
  await card.page().mouse.move(0, 0)
}

const withoutWebGL2 = (page: Page) =>
  page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === "webgl2" ? null : Reflect.apply(getContext, this, [type, ...rest])
    } as typeof getContext
  })

for (const { id, ask, maxTilt } of CARDS) {
  test(`${id} has glass behind its content and tilts ${maxTilt} degrees`, async ({ page }) => {
    test.slow()
    const card = await openCard(page, ask, id)
    const glass = card.locator("> [data-glass]")
    await expect(glass).toHaveAttribute("data-glass", "webgl")
    await expect(glass.locator("canvas").first()).toBeAttached()
    await expect(glass).toHaveCSS("pointer-events", "none")
    await expectTilt(card, maxTilt)
    // Back to all but level; the last hundredths are checked without WebGL, where frames are quick
    await expect.poll(() => lean(card), SLOW).toBeLessThan(0.5)
  })

  test(`${id} without WebGL2 is a CSS card`, async ({ page }) => {
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.message))
    await withoutWebGL2(page)
    const card = await openCard(page, ask, id)
    const glass = card.locator("> [data-glass]")
    await expect(glass).toHaveAttribute("data-glass", "fallback")
    await expect(card.locator("canvas")).toHaveCount(0)
    await expect(glass).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
    await expectTilt(card, maxTilt)
    await expect.poll(() => card.evaluate((el) => el.style.transform), SLOW).toBe("")
    expect(errors).toEqual([])
  })

  test(`${id} with reduced motion has no WebGL glass and no tilt`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    const card = await openCard(page, ask, id)
    await expect(card.locator("> [data-glass]")).toHaveAttribute("data-glass", "fallback")
    await expect(card.locator("canvas")).toHaveCount(0)
    await card.hover({ position: { x: 24, y: 24 } })
    // Long enough for a tilt to have started
    await page.waitForTimeout(500)
    expect(await card.evaluate((el) => el.style.transform)).toBe("")
  })
}

// Keeps the address of every window the card asks for, without opening it
async function recordOpenedWindows(page: Page) {
  await page.addInitScript(() => {
    const opened: string[] = []
    Object.assign(window, { opened })
    window.open = (url) => {
      opened.push(String(url))
      return null
    }
  })
  return () => page.evaluate(() => (window as unknown as { opened: string[] }).opened)
}

test("contact links open from on top of the glass", async ({ page }) => {
  const opened = await recordOpenedWindows(page)
  const card = await openCard(page, CARDS[0].ask, "contact-card")
  await card.getByText("GitHub").click()
  await card.getByText("@", { exact: false }).last().click()
  expect(await opened()).toHaveLength(2)
})

test("contact links are reached and opened by keyboard, with a focus ring", async ({ page }) => {
  const opened = await recordOpenedWindows(page)
  const card = await openCard(page, CARDS[0].ask, "contact-card")
  const email = card.getByRole("button", { name: "@" })
  await email.focus()
  await page.keyboard.press("Enter")
  await page.keyboard.press("Tab")
  // The email comes first, then the social links in the order content/profile.md gives them
  const social = card.getByRole("button").nth(1)
  await expect(social).toBeFocused()
  await expect(social).toHaveCSS("outline-style", "solid")
  await page.keyboard.press("Space")
  expect(await opened()).toEqual([expect.stringMatching(/^mailto:/), expect.stringMatching(/^https:/)])
})

test("the internship card's button opens an email", async ({ page }) => {
  const opened = await recordOpenedWindows(page)
  const card = await openCard(page, CARDS[3].ask, "internship-card")
  await card.getByRole("button", { name: "Contact me" }).click()
  expect(await opened()).toEqual([expect.stringMatching(/^mailto:/)])
})

test("the resume downloads by click and by keyboard", async ({ page }) => {
  const card = await openCard(page, CARDS[2].ask, "resume-card")
  const button = card.getByRole("button", { name: "Download resume" })

  const clicked = page.waitForEvent("download")
  await button.click()
  expect((await clicked).suggestedFilename()).toMatch(/\.pdf$/)

  const pressed = page.waitForEvent("download")
  await button.press("Enter")
  await pressed
})

test("an adventure photo opens and closes", async ({ page }) => {
  const card = await openCard(page, CARDS[1].ask, "adventure-card")
  await card.getByRole("button").first().click()
  const close = page.getByRole("button", { name: "Close photo" })
  await close.click()
  await expect(close).toBeHidden()
})

test("the adventure photo has radius 16 and a 56px caption bar", async ({ page }) => {
  const card = await openCard(page, CARDS[1].ask, "adventure-card")
  const photo = card.getByRole("button").first()
  await expect(photo).toHaveCSS("border-radius", "16px")
  await expect(photo.locator("> span")).toHaveCSS("height", "56px")
})

test("cards fit a 375px screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  for (const { id, ask } of CARDS) {
    const card = await openCard(page, ask, id)
    const box = (await card.boundingBox())!
    expect(box.x, id).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width, id).toBeLessThanOrEqual(375)
  }
})
