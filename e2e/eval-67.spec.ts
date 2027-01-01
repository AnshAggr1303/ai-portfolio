import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { MAX_MESSAGE_CHARS } from "../app/lib/chatLimits"
import { content } from "../generated/content"
import config from "../portfolio.config"

// Visitor journeys for #67: the classic light landing page and chat shell.
// Expected looks come from evals/67/spec.md and docs/reference/classic/.

const SHOTS = "test-results/eval-67"
const SLOW = { timeout: 15_000 }
const CARD = { timeout: 45_000 }
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]
const QUESTION = "Tell me something"
const FIRST = content.profile.firstName

// What each landing tile sends, in either theme
const TILES = [
  { name: "Me", section: "profile", question: "Who are you?" },
  { name: "Projects", section: "projects", question: "What are your projects?" },
  { name: "Skills", section: "skills", question: "What are your skills?" },
  { name: "Fun", section: "fun", question: "What's the craziest thing you've ever done?" },
  { name: "Contact", section: "contact", question: "How can I contact you?" },
] as const
const tiles = TILES.filter(({ section }) => config.sections[section])

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const themeSwitch = (page: Page) => page.getByTestId("theme-switch")
const githubLink = (page: Page) => page.getByRole("link", { name: "GitHub Repo", exact: true })
const landingInput = (page: Page) => page.getByRole("textbox", { name: "Ask me anything" })
const chatInput = (page: Page) => page.getByPlaceholder("Ask me anything", { exact: true })
const bubbles = (page: Page) => page.getByTestId("user-bubble")

async function startIn(page: Page, baseURL: string, theme: "light" | "dark") {
  await page.context().addCookies([{ name: "theme", value: theme, url: baseURL }])
}

// Answers "Mocked reply 1.", "Mocked reply 2." and records what was asked
async function mockChat(page: Page) {
  const asked: string[] = []
  await page.route("**/api/chat", (route) => {
    asked.push(String(route.request().postDataJSON().message))
    return route.fulfill({ json: { response: `Mocked reply ${asked.length}.` } })
  })
  return asked
}

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${message.text()} ${message.location().url}`)
  })
  return errors
}

// A send button that enables tells us React is listening
async function openLanding(page: Page) {
  await page.goto("/")
  await expect(async () => {
    await landingInput(page).fill("")
    await landingInput(page).fill("ready?")
    await expect(button(page, "Submit question")).toBeEnabled({ timeout: 1_000 })
  }).toPass(SLOW)
  await landingInput(page).fill("")
}

async function openChat(page: Page) {
  await page.goto(`/chat?query=${encodeURIComponent(QUESTION)}`)
  await expect(page.getByText("Mocked reply 1.")).toBeVisible(SLOW)
}

async function box(locator: Locator) {
  await expect(locator).toBeVisible(SLOW)
  return (await locator.boundingBox())!
}

type Clip = { x: number; y: number; width: number; height: number }

// The pixels a visitor sees, however they were styled
async function pixels(page: Page, clip: Clip, decoder: Page = page): Promise<number[][]> {
  const png = (await page.screenshot({ clip, animations: "disabled", scale: "css" })).toString("base64")
  return decoder.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }))
    const canvas = new OffscreenCanvas(image.width, image.height)
    const ctx = canvas.getContext("2d")!
    ctx.drawImage(image, 0, 0)
    const rgba = ctx.getImageData(0, 0, image.width, image.height).data
    const out: number[][] = []
    for (let i = 0; i < rgba.length; i += 4) out.push([rgba[i], rgba[i + 1], rgba[i + 2]])
    return out
  }, png)
}

const pixelAt = async (page: Page, x: number, y: number) =>
  (await pixels(page, { x: Math.round(x), y: Math.round(y), width: 1, height: 1 }))[0]

const darkest = (rgb: number[]) => Math.min(...rgb)
const brightness = (rgb: number[]) => (rgb[0] + rgb[1] + rgb[2]) / 3
const isBlue = ([r, , b]: number[]) => b > 180 && b - r > 60

// Any CSS colour (rgb, oklab, ...) as bytes
const textColour = (locator: Locator) =>
  locator.evaluate((el) => {
    const ctx = document.createElement("canvas").getContext("2d")!
    ctx.fillStyle = getComputedStyle(el).color
    ctx.fillRect(0, 0, 1, 1)
    return Array.from(ctx.getImageData(0, 0, 1, 1).data)
  })

// Neither the page nor the scrolling message list may move sideways
async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => {
    const scrollers = [document.documentElement]
    for (let el = document.querySelector('[data-testid="user-bubble"]')?.parentElement; el; el = el.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(el).overflowY)) scrollers.push(el)
    }
    return Math.max(...scrollers.map((el) => el.scrollWidth - el.clientWidth))
  })
  expect(overflow, "sideways scroll").toBeLessThanOrEqual(0)
}

// Entrance fades would be measured as low contrast, so let them finish first
async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1500)
}

async function expectNoSeriousViolations(page: Page) {
  await settle(page)
  const { violations } = await new AxeBuilder({ page }).analyze()
  const serious = violations
    .filter(({ impact }) => impact === "serious" || impact === "critical")
    .map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`)
  expect(serious).toEqual([])
}

async function ask(page: Page, text: string) {
  await expect(chatInput(page)).toBeEnabled(SLOW)
  await chatInput(page).fill(text)
  await expect(button(page, "Send message")).toBeEnabled(SLOW)
  await chatInput(page).press("Enter")
}

for (const viewport of VIEWPORTS) {
  const at = `${viewport.width}px`
  const desktop = viewport.width >= 1280

  test.describe(`at ${at}`, () => {
    test.use({ viewport })

    test(`C1: a light visitor lands on the white classic page with pill, repo link, composer, tiles and watermark (${at})`, async ({
      page,
      baseURL,
    }) => {
      test.slow()
      const errors = watchErrors(page)
      await startIn(page, baseURL!, "light")
      await openLanding(page)
      await settle(page)
      await page.screenshot({ path: `${SHOTS}/landing-${viewport.width}.png` })

      const { width, height } = viewport
      for (const [x, y] of [[3, height / 2], [width - 4, height / 2], [width / 2, 3]]) {
        expect(darkest(await pixelAt(page, x, y)), `white page at ${x},${y}`).toBeGreaterThanOrEqual(250)
      }
      const heading = page.getByRole("heading", { level: 1 })
      expect(brightness(await textColour(heading)), "dark heading").toBeLessThan(80)
      await expect(page.getByRole("heading", { name: new RegExp(`Hey, I.m ${FIRST}`) })).toBeVisible()

      // The big faint name along the bottom, from content
      const watermark = page.getByTestId("watermark")
      await expect(watermark).toBeVisible()
      const name = await watermark.evaluate((el) => {
        const nodes = [el, ...el.querySelectorAll("*")]
        return {
          text: nodes
            .flatMap((node) => [node.getAttribute("data-name"), node.textContent, getComputedStyle(node, "::before").content])
            .join(" "),
          size: Math.max(
            ...nodes.flatMap((node) => [null, "::before"].map((p) => parseFloat(getComputedStyle(node, p).fontSize))),
          ),
        }
      })
      expect(name.text).toContain(FIRST)
      expect(name.size, "watermark font size").toBeGreaterThanOrEqual(desktop ? 150 : 80)
      const strip = await pixels(page, { x: 0, y: height - 40, width, height: 36 })
      expect(strip.filter((p) => darkest(p) < 253).length, "watermark can be seen").toBeGreaterThan(100)
      expect(Math.min(...strip.map(darkest)), "watermark stays faint").toBeGreaterThan(215)

      if (config.sections.internship) {
        const pill = await box(button(page, "Looking for a talent?"))
        expect(pill.x, "top left").toBeLessThanOrEqual(40)
        expect(pill.y, "top left").toBeLessThanOrEqual(48)
        const seen = await pixels(page, pill)
        expect(seen.some(([r, g, b]) => g - r > 50 && g - b > 20), "green dot").toBe(true)
        expect(darkest(await pixelAt(page, pill.x + pill.width - 10, pill.y + pill.height / 2))).toBeGreaterThanOrEqual(250)
      }

      const repo = await box(githubLink(page))
      await expect(githubLink(page)).toHaveAttribute("href", config.repoUrl)
      expect(width - (repo.x + repo.width), "top right").toBeLessThanOrEqual(48)
      const repoGrey = await pixelAt(page, repo.x + 4, repo.y + repo.height / 2)
      expect(darkest(repoGrey), `light grey link ${repoGrey}`).toBeGreaterThanOrEqual(232)
      expect(darkest(repoGrey), `light grey link ${repoGrey}`).toBeLessThanOrEqual(253)
      const toggle = await box(themeSwitch(page))
      const gap = repo.x - (toggle.x + toggle.width)
      expect(gap, "switch beside the link").toBeGreaterThanOrEqual(0)
      expect(gap, "switch beside the link").toBeLessThanOrEqual(20)

      const send = await box(button(page, "Submit question"))
      expect(Math.abs(send.width - send.height), "round send button").toBeLessThanOrEqual(1)
      await landingInput(page).fill("hi")
      await expect
        .poll(async () => isBlue(await pixelAt(page, send.x + 7, send.y + send.height / 2)), SLOW)
        .toBe(true)
      await landingInput(page).fill("")

      const rows: number[] = []
      for (const { name: label } of tiles) {
        const tile = await box(button(page, label))
        rows.push(Math.round(tile.y))
        const seen = await pixels(page, tile)
        const corner = await pixelAt(page, tile.x + 12, tile.y + tile.height / 2)
        expect(darkest(corner), `${label} tile is light grey ${corner}`).toBeGreaterThanOrEqual(232)
        expect(darkest(corner), `${label} tile is light grey ${corner}`).toBeLessThanOrEqual(253)
        expect(seen.some((p) => Math.max(...p) - Math.min(...p) > 60), `${label} has a coloured icon`).toBe(true)
        await expect(button(page, label)).toBeInViewport({ ratio: 1 })
      }
      if (desktop) expect(new Set(rows).size, "one row of tiles").toBe(1)

      await expectNoSidewaysScroll(page)
      await expectNoSeriousViolations(page)
      if (!desktop) {
        await page.setViewportSize({ width: 320, height: 640 })
        await expectNoSidewaysScroll(page)
        await page.screenshot({ path: `${SHOTS}/landing-320.png` })
      }
      expect(errors).toEqual([])
    })

    test(`C2: the black logo sits in a white rounded tile above the greeting and the old emblem is gone (${at})`, async ({
      page,
      baseURL,
    }) => {
      test.slow()
      const requested: string[] = []
      page.on("request", (request) => requested.push(decodeURIComponent(request.url())))
      await startIn(page, baseURL!, "light")
      await openLanding(page)
      await settle(page)

      const tile = page.getByTestId("logo-tile")
      const tileBox = await box(tile)
      for (const side of [tileBox.width, tileBox.height]) {
        expect(side).toBeGreaterThanOrEqual(78)
        expect(side).toBeLessThanOrEqual(98)
      }
      const greeting = await box(page.getByRole("heading", { name: new RegExp(`Hey, I.m ${FIRST}`) }))
      expect(tileBox.y + tileBox.height).toBeLessThanOrEqual(greeting.y)
      const style = await tile.evaluate((el) => {
        const s = getComputedStyle(el)
        return { radius: parseFloat(s.borderTopLeftRadius), shadow: `${s.boxShadow} ${s.filter}` }
      })
      expect(style.radius, "rounded corners").toBeGreaterThanOrEqual(8)
      expect(style.shadow, "soft shadow").toMatch(/px/)
      expect(darkest(await pixelAt(page, tileBox.x + 6, tileBox.y + tileBox.height / 2))).toBeGreaterThanOrEqual(250)

      const logo = tile.locator("img")
      await expect(logo).toBeVisible()
      expect(decodeURIComponent((await logo.getAttribute("src"))!)).toContain(config.logo.light)
      await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth), SLOW).toBeGreaterThan(0)
      await page.screenshot({ path: `${SHOTS}/logo-${viewport.width}.png` })

      expect(requested.filter((url) => /ansh-logo|avengers/i.test(url))).toEqual([])
      expect((await page.request.get("/ansh-logo.webp")).status()).toBe(404)
    })

    test(`C3: a light visitor asks a question and reads the classic chat (${at})`, async ({ page, baseURL }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)
      await startIn(page, baseURL!, "light")
      await openLanding(page)
      await landingInput(page).fill(QUESTION)
      await button(page, "Submit question").click()
      await expect(page).toHaveURL(/\/chat\?query=/, SLOW)
      await expect(page.getByText("Mocked reply 1.")).toBeVisible(SLOW)
      await settle(page)
      await page.screenshot({ path: `${SHOTS}/chat-${viewport.width}.png` })

      const { width, height } = viewport
      for (const [x, y] of [[3, height / 2], [width / 2, 3]]) {
        expect(darkest(await pixelAt(page, x, y)), `light page at ${x},${y}`).toBeGreaterThanOrEqual(244)
      }

      const back = await box(button(page, "Back"))
      expect(back.x).toBeLessThanOrEqual(40)
      expect(back.y).toBeLessThanOrEqual(48)
      const arrow = await pixels(page, back)
      expect(Math.min(...arrow.map(brightness)), "dark arrow").toBeLessThan(110)
      expect(darkest(await pixelAt(page, back.x + 3, back.y + back.height / 2)), "plain arrow").toBeGreaterThanOrEqual(240)

      const bubble = bubbles(page)
      await expect(bubble).toHaveCount(1)
      await expect(bubble).toContainText(QUESTION)
      const bubbleBox = await box(bubble)
      const fill = await pixelAt(page, bubbleBox.x + 7, bubbleBox.y + bubbleBox.height / 2)
      expect(isBlue(fill), `blue bubble, got ${fill}`).toBe(true)
      expect(darkest(await textColour(bubble.getByText(QUESTION, { exact: true }))), "white text").toBeGreaterThan(240)
      expect(brightness(await textColour(page.getByText("Mocked reply 1."))), "dark reply").toBeLessThan(100)

      const toggle = await box(themeSwitch(page))
      expect(width - (toggle.x + toggle.width)).toBeLessThanOrEqual(40)
      expect(toggle.y).toBeLessThanOrEqual(48)
      for (const other of [bubbleBox, back]) {
        const x = Math.min(toggle.x + toggle.width, other.x + other.width) - Math.max(toggle.x, other.x)
        const y = Math.min(toggle.y + toggle.height, other.y + other.height) - Math.max(toggle.y, other.y)
        expect(x > 0.5 && y > 0.5, "switch covers nothing").toBe(false)
      }

      const show = await textColour(button(page, "Show quick questions"))
      expect(brightness(show), `grey, got ${show}`).toBeGreaterThan(70)
      expect(brightness(show), `grey, got ${show}`).toBeLessThan(170)

      const composer = page.getByTestId("composer")
      const pill = await box(composer)
      const grey = await pixelAt(page, pill.x + 10, pill.y + pill.height / 2)
      expect(darkest(grey), `light grey composer ${grey}`).toBeGreaterThanOrEqual(222)
      expect(darkest(grey), `light grey composer ${grey}`).toBeLessThanOrEqual(247)
      await chatInput(page).fill("again")
      const send = await box(button(page, "Send message"))
      expect(Math.abs(send.width - send.height), "round send button").toBeLessThanOrEqual(1)
      await expect
        .poll(async () => isBlue(await pixelAt(page, send.x + 6, send.y + send.height / 2)), SLOW)
        .toBe(true)
      await chatInput(page).fill("")

      await expect(composer).toBeInViewport({ ratio: 1 })
      await expectNoSidewaysScroll(page)
      await expectNoSeriousViolations(page)
      if (!desktop) {
        await page.setViewportSize({ width: 320, height: 640 })
        await expect(composer).toBeInViewport({ ratio: 1 })
        await expectNoSidewaysScroll(page)
        await page.screenshot({ path: `${SHOTS}/chat-320.png` })
      }
      expect(errors).toEqual([])
    })

    test(`C5: every light tile and the talent pill ask their usual question (${at})`, async ({ page, baseURL }) => {
      test.setTimeout(180_000)
      const errors = watchErrors(page)
      const asked = await mockChat(page)
      await startIn(page, baseURL!, "light")

      const entries: { name: string; question: string }[] = [...tiles]
      if (config.sections.internship) {
        entries.push({ name: "Looking for a talent?", question: "Are you looking for an internship?" })
      }
      for (const { name, question } of entries) {
        await openLanding(page)
        const before = asked.length
        await button(page, name).click()
        await expect(page).toHaveURL(/\/chat\?query=/, SLOW)
        await expect(bubbles(page)).toHaveText(question, SLOW)
        await expect.poll(() => asked.length, SLOW).toBeGreaterThan(before)
        expect(asked[before].trim(), name).toBe(question)
        await expect(page.getByText(`Mocked reply ${before + 1}.`)).toBeVisible(SLOW)
      }
      await page.screenshot({ path: `${SHOTS}/tiles-${viewport.width}.png` })
      expect(errors).toEqual([])
    })

    test(`C5: a light visitor types, waits, sends again, meets a rate limit, opens More and goes back (${at})`, async ({
      page,
      baseURL,
    }) => {
      test.slow()
      const errors = watchErrors(page)
      let calls = 0
      let release = () => {}
      const held = new Promise<void>((resolve) => (release = resolve))
      await page.route("**/api/chat", async (route) => {
        const call = ++calls
        if (call === 2) await held
        if (call === 3) {
          return route.fulfill({ status: 429, headers: { "Retry-After": "30" }, json: { error: "Too many requests" } })
        }
        return route.fulfill({ json: { response: `Mocked reply ${call}.` } })
      })
      await startIn(page, baseURL!, "light")
      await openLanding(page)

      await landingInput(page).fill("a".repeat(MAX_MESSAGE_CHARS + 1))
      await expect(landingInput(page)).toHaveValue("a".repeat(MAX_MESSAGE_CHARS))
      await landingInput(page).fill(QUESTION)
      await landingInput(page).press("Enter")
      await expect(page.getByText("Mocked reply 1.")).toBeVisible(SLOW)
      await expect(bubbles(page)).toHaveText(QUESTION)

      await chatInput(page).fill("b".repeat(MAX_MESSAGE_CHARS + 1))
      await expect(chatInput(page)).toHaveValue("b".repeat(MAX_MESSAGE_CHARS))

      // Enter sends, and nothing more can be sent while the answer is on its way
      await ask(page, "Second thing")
      await expect(bubbles(page)).toHaveCount(2)
      await expect(chatInput(page)).toBeDisabled()
      await expect(button(page, "Send message")).toBeDisabled()
      await page.screenshot({ path: `${SHOTS}/loading-${viewport.width}.png` })
      release()
      await expect(page.getByText("Mocked reply 2.")).toBeVisible(SLOW)
      await expect(chatInput(page)).toBeEnabled(SLOW)

      await chatInput(page).fill("Third thing")
      await button(page, "Send message").click()
      await expect(page.getByText("Sorry, something went wrong. Please try again!")).toBeVisible(SLOW)
      await expect(chatInput(page)).toBeEnabled(SLOW)
      await expect(chatInput(page)).toHaveValue("")
      await page.screenshot({ path: `${SHOTS}/rate-limit-${viewport.width}.png` })

      await button(page, "Show quick questions").click()
      await expect(button(page, "About Me")).toBeVisible()
      await button(page, "Hide quick questions").click()
      await expect(button(page, "About Me")).toBeHidden()

      if (config.sections.more) {
        await button(page, "Show quick questions").click()
        await button(page, "More").focus()
        await page.keyboard.press("Enter")
        const dialog = page.getByRole("dialog", { name: "More options" })
        await expect(dialog).toBeVisible(SLOW)
        await page.screenshot({ path: `${SHOTS}/more-${viewport.width}.png` })
        await page.keyboard.press("Escape")
        await expect(dialog).toBeHidden(SLOW)
        await expect(button(page, "More")).toBeFocused()
      }

      // No overlay left behind
      await chatInput(page).click({ trial: true })
      await expectNoSidewaysScroll(page)
      await button(page, "Back").click()
      await expect(page).toHaveURL(/\/$/, SLOW)
      await expect(landingInput(page)).toBeVisible(SLOW)
      // The browser itself reports the 429 we served
      expect(errors.filter((error) => !error.includes("429"))).toEqual([])
    })

    test(`C6: every card still appears in the light chat with readable text (${at})`, async ({ page, baseURL }) => {
      test.setTimeout(180_000)
      const errors = watchErrors(page)
      await mockChat(page)
      await startIn(page, baseURL!, "light")
      await openChat(page)

      const cards = [
        { section: "profile", ask: "Show me your profile", testid: "profile-card" },
        { section: "projects", ask: "Show me your projects", testid: "projects-reply" },
        { section: "skills", ask: "Show me your skills", testid: "skill-chip" },
        { section: "contact", ask: "Show me your contact details", testid: "contact-card" },
        { section: "resume", ask: "Show me your resume", testid: "resume-card" },
        { section: "fun", ask: "Show me your adventure photos", testid: "adventure-card" },
        { section: "internship", ask: "Are you looking for an internship?", testid: "internship-card" },
      ] as const

      const unreadable: string[] = []
      const readable = async (testid: string) => {
        await settle(page)
        const { violations } = await new AxeBuilder({ page })
          .include(`[data-testid="${testid}"]`)
          .withRules(["color-contrast"])
          .analyze()
        unreadable.push(...violations.flatMap(({ nodes }) => nodes.map((n) => `${testid}: ${n.target.join(" ")}`)))
      }

      let replies = 1
      for (const card of cards.filter(({ section }) => config.sections[section])) {
        await ask(page, card.ask)
        const shown = page.getByTestId(card.testid).first()
        await expect(shown).toBeVisible(CARD)
        await expect(page.getByText(`Mocked reply ${++replies}.`)).toBeVisible(CARD)
        await shown.scrollIntoViewIfNeeded()
        await readable(card.testid)
        await expectNoSidewaysScroll(page)
        await page.screenshot({ path: `${SHOTS}/card-${card.section}-${viewport.width}.png` })
      }

      if (config.sections.more) {
        await button(page, "Show quick questions").click()
        await button(page, "More").click()
        await expect(page.getByTestId("more-sheet")).toBeVisible(SLOW)
        await readable("more-sheet")
        await page.screenshot({ path: `${SHOTS}/card-more-${viewport.width}.png` })
        await page.keyboard.press("Escape")
        await expect(page.getByRole("dialog")).toBeHidden(SLOW)
      }

      expect(unreadable, "text below 4.5:1").toEqual([])
      expect(errors).toEqual([])
    })

    test(`C7: a dark visitor still gets the glass landing and chat, with none of the classic pieces (${at})`, async ({
      page,
      baseURL,
    }) => {
      test.setTimeout(180_000)
      const errors = watchErrors(page)
      await mockChat(page)
      await startIn(page, baseURL!, "dark")
      await openLanding(page)

      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
      await expect(page.getByTestId("logo-tile")).toHaveCount(0)
      const logo = page.getByRole("img", { name: `${FIRST} Logo` })
      expect(decodeURIComponent((await logo.getAttribute("src"))!)).toContain(config.logo.dark)
      await expect(page.locator('[data-glass="webgl"]').first()).toBeAttached(CARD)
      expect(brightness(await pixelAt(page, 3, viewport.height / 2)), "dark page").toBeLessThan(70)
      expect(brightness(await textColour(page.getByRole("heading", { level: 1 }))), "light text").toBeGreaterThan(200)
      await page.screenshot({ path: `${SHOTS}/dark-landing-${viewport.width}.png` })

      await landingInput(page).fill(QUESTION)
      await button(page, "Submit question").click()
      await expect(page.getByText("Mocked reply 1.")).toBeVisible(CARD)
      await expect(bubbles(page)).toHaveText(QUESTION)
      await expect(page.getByTestId("composer").locator("[data-glass]")).toHaveAttribute("data-glass", "webgl", CARD)
      expect(brightness(await pixelAt(page, 3, viewport.height / 2)), "dark chat").toBeLessThan(70)
      await expectNoSidewaysScroll(page)
      await page.screenshot({ path: `${SHOTS}/dark-chat-${viewport.width}.png` })
      expect(errors).toEqual([])
    })

    test(`C8: the server's first page for a light visitor is already the light design (${at})`, async ({
      browser,
      baseURL,
    }) => {
      const context = await browser.newContext({ viewport, baseURL: baseURL!, javaScriptEnabled: false })
      const decoder = await browser.newPage()
      try {
        await context.addCookies([{ name: "theme", value: "light", url: baseURL! }])
        const page = await context.newPage()
        const response = await page.goto("/")
        const html = await response!.text()
        expect(html).toMatch(/<html[^>]*data-theme="light"/)
        expect(html).toContain('data-testid="logo-tile"')
        expect(html).toContain('data-testid="watermark"')
        expect(html).not.toMatch(/<canvas|data-glass="webgl"/)
        const [corner] = await pixels(page, { x: 3, y: viewport.height / 2, width: 1, height: 1 }, decoder)
        expect(darkest(corner), `first paint ${corner}`).toBeGreaterThanOrEqual(250)
        await page.screenshot({ path: `${SHOTS}/first-paint-${viewport.width}.png` })
      } finally {
        await context.close()
        await decoder.close()
      }
    })

    test(`C8: with reduced motion the light pages hold still and still answer (${at})`, async ({ page, baseURL }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)
      await page.emulateMedia({ reducedMotion: "reduce" })
      await startIn(page, baseURL!, "light")
      await openLanding(page)
      await expect(page.getByTestId("logo-tile")).toBeVisible()

      const heading = page.getByRole("heading", { level: 1 })
      const before = await box(heading)
      await page.waitForTimeout(900)
      expect(Math.abs((await box(heading)).y - before.y), "nothing slides in").toBeLessThanOrEqual(1)
      const looping = () =>
        page.evaluate(
          () =>
            document
              .getAnimations()
              .filter((a) => a.playState === "running" && a.effect?.getTiming().iterations === Infinity).length,
        )
      expect(await looping(), "looping animations on the landing page").toBe(0)
      await page.screenshot({ path: `${SHOTS}/reduced-motion-${viewport.width}.png` })

      await landingInput(page).fill(QUESTION)
      await button(page, "Submit question").click()
      await expect(page.getByText("Mocked reply 1.")).toBeVisible(SLOW)
      await expect(bubbles(page)).toHaveText(QUESTION)
      await expect.poll(looping, SLOW).toBe(0)
      expect(errors).toEqual([])
    })
  })
}

test("C5: switching a conversation to dark and back keeps the messages and the typed text", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(180_000)
  const errors = watchErrors(page)
  await page.setViewportSize(VIEWPORTS[0])
  await mockChat(page)
  await startIn(page, baseURL!, "light")
  await openChat(page)
  await chatInput(page).fill("half typed")
  await expect(bubbles(page)).toHaveText(QUESTION)

  for (const theme of ["dark", "light"]) {
    await themeSwitch(page).click()
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme, CARD)
    await expect(bubbles(page)).toHaveText(QUESTION)
    await expect(page.getByText("Mocked reply 1.")).toBeVisible()
    await expect(chatInput(page)).toHaveValue("half typed")
  }
  await page.screenshot({ path: `${SHOTS}/switched-back.png` })

  await button(page, "Send message").click()
  await expect(page.getByText("Mocked reply 2.")).toBeVisible(CARD)
  await expect(bubbles(page)).toHaveCount(2)
  expect(errors).toEqual([])
})
