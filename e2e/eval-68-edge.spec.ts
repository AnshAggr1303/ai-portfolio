// Browser edge cases for #68 (classic profile, skills, contact, resume and fun cards). Expected values
// come from evals/68/spec.md. The chat API is always mocked.
import AxeBuilder from "@axe-core/playwright"
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test"
import { content } from "../generated/content"
import config from "../portfolio.config"

const BASE = "http://localhost:3100"
const REPLY = "Mocked reply."

const CARDS = [
  { section: "profile", id: "profile-card", ask: "Show me your profile" },
  { section: "skills", id: "skills-card", ask: "Show me your skills" },
  { section: "contact", id: "contact-card", ask: "Show me your contact details" },
  { section: "resume", id: "resume-card", ask: "Show me your resume" },
  { section: "fun", id: "adventure-card", ask: "Show me your adventure photos" },
] as const
type CardInfo = (typeof CARDS)[number]
const [PROFILE, SKILLS, CONTACT, RESUME, FUN] = CARDS
const shown = CARDS.filter(({ section }) => config.sections[section])

const setTheme = (context: BrowserContext, value: "light" | "dark") =>
  context.addCookies([{ name: "theme", value, url: BASE, sameSite: "Lax" }])

const webgl = (page: Page) => page.locator('[data-glass="webgl"]')
const switchOf = (page: Page) => page.getByTestId("theme-switch")
const closePhoto = (page: Page) => page.getByRole("button", { name: "Close photo" })
const download = (card: Locator) => card.getByRole("button", { name: "Download resume" })
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  return errors
}

// Returns the message of every request the page sends
async function openCard(page: Page, { id, ask }: CardInfo) {
  const sent: string[] = []
  await page.route("**/api/chat", (route) => {
    sent.push(route.request().postDataJSON().message)
    return route.fulfill({ json: { response: REPLY } })
  })
  await page.goto(`/chat?query=${encodeURIComponent(ask)}`)
  // The follow-up arrives last and scrolls the list
  await expect(page.getByText(REPLY)).toBeVisible({ timeout: 30_000 })
  const card = page.getByTestId(id)
  await expect(card).toBeVisible()
  return { card, sent }
}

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

// Text that sticks out of its card, sideways
const spilling = (card: Locator) =>
  card.evaluate((root) => {
    const limit = root.getBoundingClientRect()
    return [root, ...root.querySelectorAll("*")]
      .flatMap((element) =>
        [...element.childNodes]
          .filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim())
          .flatMap((node) => {
            const range = document.createRange()
            range.selectNodeContents(node)
            return [...range.getClientRects()]
              .filter((r) => r.left < limit.left - 1 || r.right > limit.right + 1)
              .map(() => node.textContent!.slice(0, 60))
          }),
      )
  })

async function expectFits(page: Page, card: Locator, what: string) {
  const box = (await card.boundingBox())!
  expect(box.x, what).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width, what).toBeLessThanOrEqual(page.viewportSize()!.width + 0.5)
  expect(await overflow(page), what).toBeLessThanOrEqual(0)
  expect(await spilling(card), what).toEqual([])
}

// ---------- C7 ----------

for (const theme of ["light", "dark"] as const) {
  for (const width of [1280, 375]) {
    for (const info of shown) {
      test(`C7: the ${info.section} card opens in ${theme} at ${width}px with no errors or overflow`, async ({
        page,
        context,
      }) => {
        test.setTimeout(180_000)
        await page.setViewportSize({ width, height: 812 })
        await page.emulateMedia({ reducedMotion: "reduce" })
        await setTheme(context, theme)
        const errors = watchErrors(page)
        const { card } = await openCard(page, info)
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme)
        await expectFits(page, card, `${info.id} ${theme} ${width}`)
        if (theme === "light") {
          await expect(page.locator("canvas")).toHaveCount(0)
          await expect(webgl(page)).toHaveCount(0)
        }
        expect(errors).toEqual([])
      })
    }
  }
}

for (const info of shown) {
  test(`C7: the light ${info.section} card draws no glass with motion on, even when hovered`, async ({
    page,
    context,
  }) => {
    test.setTimeout(180_000)
    await setTheme(context, "light")
    const errors = watchErrors(page)
    const { card } = await openCard(page, info)
    await card.hover({ position: { x: 20, y: 20 } })
    // Long enough for a tilt to have started
    await page.waitForTimeout(700)
    const moved = await card.evaluate((root) =>
      [root, ...root.querySelectorAll<HTMLElement>("*")]
        .map((element) => (element as HTMLElement).style?.transform ?? "")
        .filter((transform) => /rotate|perspective/.test(transform)),
    )
    expect(moved).toEqual([])
    await expect(page.locator("canvas")).toHaveCount(0)
    await expect(webgl(page)).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test(`C7: axe finds nothing serious on the light ${info.section} card at 375px`, async ({ page, context }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.emulateMedia({ reducedMotion: "reduce" })
    await setTheme(context, "light")
    await openCard(page, info)
    await page.evaluate(() => document.fonts.ready)
    // Entrance fades would be measured as low contrast
    await page.waitForTimeout(1500)
    const { violations } = await new AxeBuilder({ page }).include(`[data-testid="${info.id}"]`).analyze()
    const serious = violations
      .filter(({ impact }) => impact === "serious" || impact === "critical")
      .map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`)
    expect(serious).toEqual([])
  })

  test(`C7: long text wraps inside the light ${info.section} card at 375px`, async ({ page, context }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.emulateMedia({ reducedMotion: "reduce" })
    await setTheme(context, "light")
    const { card } = await openCard(page, info)
    // Stands in for a clone with much longer content
    await card.evaluate((root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      const nodes: Node[] = []
      while (walker.nextNode()) nodes.push(walker.currentNode)
      for (const node of nodes) {
        if (node.textContent!.trim()) node.textContent += " a much longer sentence from another person".repeat(4)
      }
    })
    await expectFits(page, card, info.id)
  })
}

test("C7: a very long email address and handle stay inside the light contact card at 375px", async ({
  page,
  context,
}) => {
  test.skip(!config.sections.contact, "section is turned off")
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setTheme(context, "light")
  const { card } = await openCard(page, CONTACT)
  const swaps = [
    [content.profile.email, "alexandria.featherstonehaugh@engineering.example-company.com"],
    [content.profile.handle, "@alexandria_featherstonehaugh_builds_things_2027"],
  ]
  await card.evaluate((root, pairs) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      for (const [from, to] of pairs) if (node.textContent === from) node.textContent = to
    }
  }, swaps)
  await expect(card.getByText("featherstonehaugh_builds", { exact: false })).toBeVisible()
  await expectFits(page, card, "contact")
})

for (const info of [PROFILE, RESUME, FUN]) {
  test(`C7: the light ${info.section} card keeps its shape and controls when no image arrives`, async ({
    page,
    context,
  }) => {
    test.skip(!config.sections[info.section], "section is turned off")
    await page.emulateMedia({ reducedMotion: "reduce" })
    await setTheme(context, "light")
    await page.route(/\/_next\/image|\.(webp|png|jpe?g)(\?|$)/, (route) => route.abort())
    const crashes: string[] = []
    page.on("pageerror", (error) => crashes.push(error.message))
    const { card } = await openCard(page, info)
    await expectFits(page, card, info.id)
    const box = (await card.boundingBox())!
    expect(box.height).toBeGreaterThan(100)
    if (info === RESUME) {
      const saved = page.waitForEvent("download")
      await download(card).click()
      await saved
    }
    if (info === FUN && content.fun.photos.length > 0) {
      await card.getByRole("button").first().click()
      await closePhoto(page).click()
      await expect(closePhoto(page)).toHaveCount(0)
    }
    expect(crashes).toEqual([])
  })
}

// ---------- C3 ----------

test("C3: by keyboard, each light contact button opens its own target exactly once per press", async ({
  page,
  context,
}) => {
  test.skip(!config.sections.contact, "section is turned off")
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setTheme(context, "light")
  const opened = await recordOpenedWindows(page)
  const { card } = await openCard(page, CONTACT)
  const buttons = [
    card.getByRole("button", { name: content.profile.email }),
    ...Object.keys(content.profile.links).map((name) => card.getByRole("button", { name, exact: true })),
  ]
  await buttons[0].focus()
  for (const [index, button] of buttons.entries()) {
    if (index > 0) await page.keyboard.press("Tab")
    await expect(button).toBeFocused()
    await page.keyboard.press("Enter")
  }
  expect(await opened()).toEqual([`mailto:${content.profile.email}`, ...Object.values(content.profile.links)])
})

// ---------- C4 ----------

test("C4: one click or key press on the light resume card downloads the file exactly once", async ({
  page,
  context,
}) => {
  test.skip(!config.sections.resume, "section is turned off")
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setTheme(context, "light")
  const { card } = await openCard(page, RESUME)
  const names: string[] = []
  page.on("download", (file) => names.push(file.suggestedFilename()))
  const expected = content.profile.resume.file.split("/").pop()!
  const actions = [
    () => download(card).click(),
    () => download(card).press("Enter"),
    () => download(card).press("Space"),
    () => card.getByRole("img", { name: "Resume Preview" }).click(),
  ]
  for (const [index, act] of actions.entries()) {
    await act()
    await expect.poll(() => names.length).toBeGreaterThan(index)
    // A second download from the same action would arrive by now
    await page.waitForTimeout(800)
    expect(names).toEqual(Array(index + 1).fill(expected))
  }
  await expect(page).toHaveURL(/\/chat/)
})

// ---------- C5 ----------

test("C5: double clicks and rapid repeats open at most one light photo view, and it always closes", async ({
  page,
  context,
}) => {
  test.skip(!config.sections.fun || content.fun.photos.length === 0, "no photos")
  await setTheme(context, "light")
  const errors = watchErrors(page)
  const { card } = await openCard(page, FUN)
  const photo = card.getByRole("button").first()

  await photo.dblclick()
  // The second click may land on the dark backdrop and close the view again
  await page.waitForTimeout(800)
  expect(await closePhoto(page).count()).toBeLessThanOrEqual(1)
  if (await closePhoto(page).count()) await closePhoto(page).click()
  await expect(closePhoto(page)).toHaveCount(0)

  for (let i = 0; i < 4; i++) {
    await photo.click()
    await expect(closePhoto(page)).toHaveCount(1)
    await closePhoto(page).click()
    await expect(closePhoto(page)).toHaveCount(0)
  }
  expect(errors).toEqual([])
})

test("C5: keyboard only at 375px opens a light photo and closes it from inside the screen", async ({
  page,
  context,
}) => {
  test.skip(!config.sections.fun || content.fun.photos.length === 0, "no photos")
  await page.setViewportSize({ width: 375, height: 667 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setTheme(context, "light")
  const { card } = await openCard(page, FUN)
  await card.getByRole("button").first().focus()
  await page.keyboard.press("Enter")
  await expect(closePhoto(page)).toBeVisible()
  await expect(closePhoto(page)).toBeInViewport({ ratio: 1 })
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  await closePhoto(page).focus()
  await page.keyboard.press("Enter")
  await expect(closePhoto(page)).toHaveCount(0)
})

// ---------- C8 ----------

for (const info of shown) {
  test(`C8: switching theme back and forth keeps the ${info.section} card, the messages and the requests`, async ({
    page,
  }) => {
    test.setTimeout(180_000)
    await page.emulateMedia({ reducedMotion: "reduce" })
    const errors = watchErrors(page)
    const { card, sent } = await openCard(page, info)
    const requests = sent.length
    for (const theme of ["light", "dark", "light"]) {
      await switchOf(page).click()
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme)
      await expect(card).toHaveCount(1)
      await expect(card).toBeVisible()
      await expect(page.getByTestId("user-bubble")).toHaveText([info.ask])
      await expect(page.getByText(REPLY)).toHaveCount(1)
      if (theme === "light") await expect(webgl(page)).toHaveCount(0)
    }
    expect(sent).toHaveLength(requests)
    expect(errors).toEqual([])
  })
}

test("C8: with motion on, two quick switches end in the dark card with its glass back", async ({ page }) => {
  test.skip(!config.sections.contact, "section is turned off")
  test.setTimeout(180_000)
  const errors = watchErrors(page)
  const { card } = await openCard(page, CONTACT)
  await expect(card.locator("> [data-glass]")).toHaveCount(1)
  // Dispatched, so that the second lands while the first transition is still running
  await switchOf(page).dispatchEvent("click")
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light", { timeout: 30_000 })
  await switchOf(page).dispatchEvent("click")
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark", { timeout: 30_000 })
  await expect(card.locator("> [data-glass]")).toHaveCount(1, { timeout: 60_000 })
  await expect(page.getByTestId("user-bubble")).toHaveText([CONTACT.ask])
  expect(errors).toEqual([])
})

test("C8: reload, then back and forward, bring the light card back without errors", async ({ page, context }) => {
  test.skip(!config.sections.skills, "section is turned off")
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setTheme(context, "light")
  const errors = watchErrors(page)
  await page.goto("/")
  await page.waitForLoadState("networkidle")
  const { card } = await openCard(page, SKILLS)

  await page.reload()
  await expect(card).toHaveCount(1)
  await expect(card).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(`${BASE}/`)
  await expect(card).toHaveCount(0)
  await page.goForward()
  await expect(page).toHaveURL(/\/chat\?query=/)
  await expect(card).toHaveCount(1)
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light")
  expect(errors).toEqual([])
})
