import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { content } from "../generated/content"
import config from "../portfolio.config"

// Visitor journeys for #68: the five classic light cards.
// Expected looks come from evals/68/spec.md and docs/reference/classic/.

const SHOTS = "test-results/eval-68"
const SLOW = { timeout: 15_000 }
const CARD = { timeout: 45_000 }
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]
const { profile, skills, fun } = content
const SKILLS = skills.flatMap((group) => group.items.map((item) => item.name))
const SOCIALS = Object.entries(profile.links)
const CARD_IDS = ["profile-card", "skills-card", "contact-card", "resume-card", "adventure-card"] as const
const ASKS = [
  { section: "profile", id: "profile-card", ask: "Show me your profile" },
  { section: "skills", id: "skills-card", ask: "Show me your skills" },
  { section: "contact", id: "contact-card", ask: "Show me your contact details" },
  { section: "resume", id: "resume-card", ask: "Show me your resume" },
  { section: "fun", id: "adventure-card", ask: "Show me your adventure photos" },
] as const
const asks = ASKS.filter(({ section }) => config.sections[section])

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const landingInput = (page: Page) => page.getByRole("textbox", { name: "Ask me anything" })
const chatInput = (page: Page) => page.getByPlaceholder("Ask me anything", { exact: true })

async function startIn(page: Page, baseURL: string, theme: "light" | "dark") {
  await page.context().addCookies([{ name: "theme", value: theme, url: baseURL }])
}

// Answers "Mocked reply 1.", "Mocked reply 2." in turn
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

// What a visitor does: taps a landing tile, or types a question where there is no tile
async function landAndAsk(page: Page, how: { tile: string } | { type: string }, id: string) {
  await openLanding(page)
  if ("tile" in how) {
    await button(page, how.tile).click()
  } else {
    await landingInput(page).fill(how.type)
    await button(page, "Submit question").click()
  }
  const card = page.getByTestId(id)
  await expect(card).toBeVisible(CARD)
  // The follow-up arrives last and scrolls the list
  await expect(page.getByText("Mocked reply 1.")).toBeVisible(CARD)
  await settle(page)
  return card
}

async function ask(page: Page, text: string, id: string, reply: number) {
  await expect(chatInput(page)).toBeEnabled(SLOW)
  await chatInput(page).fill(text)
  await expect(button(page, "Send message")).toBeEnabled(SLOW)
  await chatInput(page).press("Enter")
  await expect(page.getByTestId(id)).toBeVisible(CARD)
  await expect(page.getByText(`Mocked reply ${reply}.`)).toBeVisible(CARD)
}

// Entrance fades would be measured as faint colours, so let them finish first
async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1500)
}

const centre = (locator: Locator) => locator.evaluate((el) => el.scrollIntoView({ block: "center" }))

async function box(locator: Locator) {
  await expect(locator).toBeVisible(SLOW)
  return (await locator.boundingBox())!
}

async function shot(page: Page, card: Locator, name: string) {
  await card.evaluate((el) => el.scrollIntoView({ block: "start" }))
  await page.screenshot({ path: `${SHOTS}/${name}.png`, animations: "disabled" })
}

// The pixel a visitor sees, however it was styled
async function pixelAt(page: Page, x: number, y: number): Promise<number[]> {
  const clip = { x: Math.round(x), y: Math.round(y), width: 1, height: 1 }
  const png = (await page.screenshot({ clip, animations: "disabled", scale: "css" })).toString("base64")
  return page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }))
    const ctx = new OffscreenCanvas(1, 1).getContext("2d")!
    ctx.drawImage(image, 0, 0)
    return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3)
  }, png)
}

// Computed style with colours turned into bytes, whatever notation Chromium reports
const styleOf = (locator: Locator) =>
  locator.evaluate((el) => {
    const s = getComputedStyle(el)
    const bytes = (colour: string) => {
      const ctx = document.createElement("canvas").getContext("2d")!
      ctx.fillStyle = colour
      ctx.fillRect(0, 0, 1, 1)
      return Array.from(ctx.getImageData(0, 0, 1, 1).data)
    }
    return {
      colour: bytes(s.color),
      background: bytes(s.backgroundColor),
      radius: parseFloat(s.borderTopLeftRadius),
      size: parseFloat(s.fontSize),
      weight: Number(s.fontWeight),
      height: el.getBoundingClientRect().height,
    }
  })

const brightness = ([r, g, b]: number[]) => (r + g + b) / 3
const spread = ([r, g, b]: number[]) => Math.max(r, g, b) - Math.min(r, g, b)
const isBlue = ([r, , b]: number[]) => b > 180 && b - r > 60

// Near #f3f4f6, and distinct from the near-white page
function expectPanelGrey(rgb: number[], what: string) {
  ;[243, 244, 246].forEach((want, i) => expect(Math.abs(rgb[i] - want), `${what} light grey, got ${rgb}`).toBeLessThanOrEqual(5))
}

// The corner radius that clips an element, whether set on it or on a wrapper of the same size
const clippingRadius = (locator: Locator) =>
  locator.evaluate((el) => {
    const own = el.getBoundingClientRect()
    let radius = 0
    for (let node: Element | null = el; node; node = node.parentElement) {
      const r = node.getBoundingClientRect()
      if (Math.abs(r.width - own.width) > 2 || Math.abs(r.height - own.height) > 2) break
      radius = Math.max(radius, parseFloat(getComputedStyle(node).borderTopLeftRadius))
    }
    return radius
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

// Every piece of text stays inside the card and the screen
async function expectTextInside(card: Locator) {
  const outside = await card.evaluate((root) => {
    const limit = root.getBoundingClientRect()
    const left = Math.max(limit.left, 0) - 1
    const right = Math.min(limit.right, window.innerWidth) + 1
    const bad: string[] = []
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      if ([...range.getClientRects()].some((r) => r.width > 0 && (r.left < left || r.right > right))) {
        bad.push(node.textContent)
      }
    }
    return bad
  })
  expect(outside, "text spilling out of the card").toEqual([])
}

// Light cards: nothing drawn with WebGL, and nothing leans toward the pointer
async function expectFlat(page: Page, card: Locator) {
  await expect(card.locator("canvas")).toHaveCount(0)
  await expect(card.locator('[data-glass="webgl"]')).toHaveCount(0)
  await expect(card).not.toHaveAttribute("data-glass", "webgl")
  await centre(card)
  const area = await box(card)
  const size = page.viewportSize()!
  await page.mouse.move(area.x + 20, Math.min(Math.max(area.y + 20, 100), size.height - 150), { steps: 4 })
  // Long enough for a tilt to have started
  await page.waitForTimeout(600)
  const transforms = await card.evaluate((el) =>
    [el, el.parentElement!].map((node) => getComputedStyle(node).transform),
  )
  for (const transform of transforms) expect(["none", "matrix(1, 0, 0, 1, 0, 0)"]).toContain(transform)
  await page.mouse.move(0, 0)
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

// The page still works: nothing is left covering the composer
const expectStillUsable = (page: Page) => chatInput(page).click({ trial: true, timeout: 5_000 })

for (const viewport of VIEWPORTS) {
  const at = `${viewport.width}px`
  const desktop = viewport.width >= 1280

  test.describe(`at ${at}`, () => {
    test.use({ viewport })

    test.beforeEach(async ({ page, baseURL }, testInfo) => {
      testInfo.setTimeout(120_000)
      await mockChat(page)
      await startIn(page, baseURL!, "light")
    })

    test(`C1: a light visitor taps Me and reads the classic profile (${at})`, async ({ page }) => {
      test.skip(!config.sections.profile)
      const errors = watchErrors(page)
      const card = await landAndAsk(page, { tile: "Me" }, "profile-card")
      await shot(page, card, `profile-${viewport.width}`)

      const photo = card.getByRole("img", { name: profile.name, exact: true })
      await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth), SLOW).toBeGreaterThan(0)
      const picture = await box(photo)
      expect(Math.abs(picture.width - picture.height), "square photo").toBeLessThanOrEqual(3)
      if (desktop) {
        expect(picture.width, "about 420 px").toBeGreaterThanOrEqual(385)
        expect(picture.width, "about 420 px").toBeLessThanOrEqual(455)
      } else {
        expect(picture.width).toBeGreaterThanOrEqual(240)
        expect(picture.x + picture.width).toBeLessThanOrEqual(viewport.width)
      }
      expect(await clippingRadius(photo), "rounded photo").toBeGreaterThanOrEqual(8)

      const heading = card.getByRole("heading", { name: profile.name })
      const name = await box(heading)
      const nameStyle = await styleOf(heading)
      expect(nameStyle.size, "large name").toBeGreaterThanOrEqual(desktop ? 32 : 24)
      expect(nameStyle.weight, "bold name").toBeGreaterThanOrEqual(700)
      if (desktop) {
        expect(name.x, "text beside the photo").toBeGreaterThanOrEqual(picture.x + picture.width)
        expect(name.y).toBeLessThan(picture.y + picture.height)
      } else {
        expect(name.y, "one column").toBeGreaterThanOrEqual(picture.y + picture.height)
      }

      const location = await box(card.getByText(profile.location, { exact: true }))
      if (profile.age !== undefined) {
        const age = await box(card.getByText(`${profile.age} years old`, { exact: true }))
        expect(age.y).toBeGreaterThanOrEqual(name.y + name.height - 2)
        if (desktop) {
          expect(location.x, "age, dot, location on one line").toBeGreaterThan(age.x + age.width + 8)
          expect(Math.abs(location.y - age.y)).toBeLessThanOrEqual(4)
          const dot = await card.evaluate(
            (root, { left, right, y }) =>
              [...root.querySelectorAll("*")].some((el) => {
                const r = el.getBoundingClientRect()
                const drawn = r.width > 0 && r.width <= 14 && r.height <= 24
                return drawn && r.left >= left - 1 && r.right <= right + 1 && r.top <= y && r.bottom >= y
              }),
            { left: age.x + age.width, right: location.x, y: age.y + age.height / 2 },
          )
          expect(dot, "a dot between age and location").toBe(true)
        }
      }

      const role = card.getByText(profile.role, { exact: true })
      const roleBox = await box(role)
      expect((await styleOf(role)).weight, "semibold role").toBeGreaterThanOrEqual(600)
      expect(roleBox.y).toBeGreaterThanOrEqual(location.y + location.height - 2)
      const tagline = card.getByText(profile.tagline, { exact: true })
      expect((await box(tagline)).y, "tagline under the role").toBeGreaterThanOrEqual(roleBox.y + roleBox.height - 2)
      const grey = (await styleOf(tagline)).colour
      expect(brightness(grey), `grey tagline ${grey}`).toBeGreaterThan(70)
      expect(brightness(grey), `grey tagline ${grey}`).toBeLessThan(160)
      expect(spread(grey), `grey tagline ${grey}`).toBeLessThan(45)

      const paragraphs = profile.bio.split("\n\n")
      const bio = paragraphs[paragraphs.length - 1].slice(0, 40)
      await expect(card.getByText(bio, { exact: false })).toBeVisible()

      for (const tag of profile.tags) {
        const pill = card.getByText(tag, { exact: true })
        await expect(pill).toBeVisible()
        const style = await styleOf(pill)
        expect(brightness(style.background), `${tag} light grey pill ${style.background}`).toBeGreaterThan(228)
        expect(brightness(style.background), `${tag} light grey pill ${style.background}`).toBeLessThan(250)
        expect(style.background[3], `${tag} pill is filled`).toBe(255)
        expect(style.radius, `${tag} is a pill`).toBeGreaterThanOrEqual(style.height / 2 - 1)
      }

      await expectTextInside(card)
      await expectNoSidewaysScroll(page)
      await expectStillUsable(page)
      expect(errors).toEqual([])
    })

    test(`C2: a light visitor taps Skills and sees navy chips with small corners (${at})`, async ({ page }) => {
      test.skip(!config.sections.skills)
      const errors = watchErrors(page)
      const card = await landAndAsk(page, { tile: "Skills" }, "skills-card")
      await shot(page, card, `skills-${viewport.width}`)

      const title = card.getByRole("heading", { name: "Skills & Expertise" })
      await expect(title).toBeVisible()
      expect((await styleOf(title)).size, "big heading").toBeGreaterThanOrEqual(30)

      for (const group of skills) {
        const heading = card.getByRole("heading", { name: group.title, exact: true })
        await expect(heading).toBeVisible(SLOW)
        await expect(heading.locator("xpath=..").locator("svg").first(), `${group.title} icon`).toBeVisible()
      }

      const chips = card.getByTestId("skill-chip")
      await expect(chips).toHaveText(SKILLS)
      for (let i = 0; i < SKILLS.length; i++) {
        const chip = chips.nth(i)
        const style = await styleOf(chip)
        ;[31, 41, 55].forEach((want, channel) =>
          expect(Math.abs(style.background[channel] - want), `${SKILLS[i]} navy ${style.background}`).toBeLessThanOrEqual(16),
        )
        expect(brightness(style.colour), `${SKILLS[i]} near-white text`).toBeGreaterThan(225)
        expect(style.radius, `${SKILLS[i]} rounded`).toBeGreaterThanOrEqual(4)
        expect(style.radius, `${SKILLS[i]} not a pill`).toBeLessThanOrEqual(style.height * 0.4)
        await expect(chip.locator("svg"), `${SKILLS[i]} icon`).toHaveCount(1)
      }
      // The paint agrees with the style
      await centre(chips.first())
      const first = await box(chips.first())
      const painted = await pixelAt(page, first.x + 5, first.y + first.height / 2)
      ;[31, 41, 55].forEach((want, i) => expect(Math.abs(painted[i] - want), `painted ${painted}`).toBeLessThanOrEqual(20))

      await expectFlat(page, card)
      await expectTextInside(card)
      await expectNoSidewaysScroll(page)
      await expectStillUsable(page)
      expect(errors).toEqual([])
    })

    test(`C3: a light visitor taps Contact and uses the flat grey card (${at})`, async ({ page }) => {
      test.skip(!config.sections.contact)
      const errors = watchErrors(page)
      const opened = await recordOpenedWindows(page)
      const card = await landAndAsk(page, { tile: "Contact" }, "contact-card")
      await shot(page, card, `contact-${viewport.width}`)

      await centre(card)
      const panel = await box(card)
      expectPanelGrey(await pixelAt(page, panel.x + 12, panel.y + panel.height / 2), "panel")
      expect(await clippingRadius(card), "rounded panel").toBeGreaterThanOrEqual(12)

      const heading = await box(card.getByRole("heading", { name: "Contacts" }))
      const handle = await box(card.getByText(profile.handle, { exact: true }))
      if (desktop) {
        expect(handle.x, "handle at the right").toBeGreaterThan(panel.x + panel.width / 2)
        expect(handle.y).toBeLessThan(heading.y + heading.height)
        expect(handle.y + handle.height).toBeGreaterThan(heading.y)
      } else {
        expect(handle.y, "handle below the heading").toBeGreaterThanOrEqual(heading.y + heading.height - 2)
      }

      const email = card.getByRole("button", { name: profile.email, exact: true })
      const emailBox = await box(email)
      const emailText = email.getByText(profile.email, { exact: true })
      const blue = (await styleOf((await emailText.count()) ? emailText : email)).colour
      expect(isBlue(blue), `blue email ${blue}`).toBe(true)

      const places = []
      for (const [name] of SOCIALS) places.push(await box(card.getByRole("button", { name, exact: true })))
      for (const place of places) expect(place.y, "links after the email").toBeGreaterThanOrEqual(emailBox.y + emailBox.height - 2)
      if (desktop) {
        for (let i = 1; i < places.length; i++) {
          expect(Math.abs(places[i].y - places[0].y), "one row").toBeLessThanOrEqual(2)
          expect(places[i].x).toBeGreaterThanOrEqual(places[i - 1].x + places[i - 1].width)
        }
      }

      await expectFlat(page, card)
      await email.click()
      for (const [name] of SOCIALS) await card.getByRole("button", { name, exact: true }).click()
      expect(await opened()).toEqual([`mailto:${profile.email}`, ...SOCIALS.map(([, url]) => url)])

      await expectTextInside(card)
      await expectNoSidewaysScroll(page)
      await expectStillUsable(page)
      expect(errors).toEqual([])
    })

    test(`C4: a light visitor asks for the resume, sees the flush preview and downloads it (${at})`, async ({
      page,
    }) => {
      test.skip(!config.sections.resume)
      const errors = watchErrors(page)
      const card = await landAndAsk(page, { type: "Can I see your resume?" }, "resume-card")
      const preview = card.getByRole("img", { name: "Resume Preview" })
      await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth), SLOW).toBeGreaterThan(0)
      await shot(page, card, `resume-${viewport.width}`)

      const panel = await box(card)
      // The frame around the image, which a hover zoom does not resize
      const frame = await preview.evaluate((img) => {
        const r = img.parentElement!.getBoundingClientRect()
        return { x: r.x, y: r.y, width: r.width, height: r.height }
      })
      expect(Math.abs(frame.x - panel.x), "flush left").toBeLessThanOrEqual(2)
      expect(Math.abs(frame.y - panel.y), "flush top").toBeLessThanOrEqual(2)
      expect(Math.abs(frame.x + frame.width - (panel.x + panel.width)), "flush right").toBeLessThanOrEqual(2)

      const title = card.getByText(`${profile.name}'s Resume`, { exact: true })
      expect((await box(title)).y, "details below the preview").toBeGreaterThanOrEqual(frame.y + frame.height - 2)
      await expect(card.getByText(profile.resume.description, { exact: true })).toBeVisible()
      for (const detail of [profile.resume.fileType, `Updated ${profile.resume.lastUpdated}`, profile.resume.fileSize]) {
        await expect(card.getByText(detail, { exact: false }).last()).toBeVisible()
      }

      const download = card.getByRole("button", { name: "Download resume" })
      await centre(download)
      const round = await box(download)
      expect(Math.abs(round.width - round.height), "round button").toBeLessThanOrEqual(1)
      expect((await styleOf(download)).radius).toBeGreaterThanOrEqual(round.width / 2 - 1)
      const black = await pixelAt(page, round.x + 5, round.y + round.height / 2)
      expect(Math.max(...black), `black button ${black}`).toBeLessThan(70)
      expectPanelGrey(await pixelAt(page, (await box(card)).x + 8, round.y + round.height / 2), "details panel")

      await expectFlat(page, card)
      const file = profile.resume.file.split("/").pop()!
      for (const press of [() => download.click(), () => download.press("Enter"), () => title.click()]) {
        const started = page.waitForEvent("download")
        await press()
        const got = await started
        expect(got.suggestedFilename()).toBe(file)
        expect(decodeURIComponent(new URL(got.url()).pathname)).toBe(profile.resume.file)
      }

      await expectTextInside(card)
      await expectNoSidewaysScroll(page)
      await expectStillUsable(page)
      expect(errors).toEqual([])
    })

    test(`C5: a light visitor taps Fun, opens a photo and closes it (${at})`, async ({ page }) => {
      test.skip(!config.sections.fun)
      const errors = watchErrors(page)
      const card = await landAndAsk(page, { tile: "Fun" }, "adventure-card")
      const picture = card.getByRole("img", { name: fun.photos[0].alt, exact: true })
      await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth), SLOW).toBeGreaterThan(0)
      await shot(page, card, `fun-${viewport.width}`)

      const heading = page.getByRole("heading", { name: fun.title, exact: true })
      const title = await box(heading)
      await centre(card)
      const panel = await box(card)
      expect((await box(heading)).y + title.height, "title above the panel").toBeLessThanOrEqual(panel.y + 2)

      expectPanelGrey(await pixelAt(page, panel.x + 10, viewport.height / 2), "panel")
      expect(await clippingRadius(card), "rounded panel").toBeGreaterThanOrEqual(12)
      const photo = card.getByRole("button").first()
      const inner = await box(photo)
      // 24 to 32 px at desktop; a phone may reasonably use a little less
      for (const padding of [inner.x - panel.x, inner.y - panel.y, panel.x + panel.width - inner.x - inner.width]) {
        if (desktop || fun.photos.length === 1) {
          expect(padding, "padding around the photos").toBeGreaterThanOrEqual(22)
          expect(padding, "padding around the photos").toBeLessThanOrEqual(34)
        }
      }
      expect(await clippingRadius(photo), "rounded photo").toBeGreaterThanOrEqual(8)
      await expectFlat(page, card)

      await centre(photo)
      await photo.click()
      const close = button(page, "Close photo")
      await expect(close).toBeVisible(SLOW)
      await expect(page.getByRole("img", { name: fun.photos[0].alt, exact: true })).toHaveCount(2)
      await expect(close).toBeInViewport({ ratio: 1 })
      await page.waitForTimeout(600)
      await page.screenshot({ path: `${SHOTS}/fun-open-${viewport.width}.png` })
      await expectNoSidewaysScroll(page)
      await close.click()
      await expect(close).toBeHidden(SLOW)
      await expectStillUsable(page)

      // And again by keyboard
      await photo.focus()
      await page.keyboard.press("Enter")
      await expect(close).toBeVisible(SLOW)
      await close.press("Enter")
      await expect(close).toBeHidden(SLOW)
      await expectStillUsable(page)

      await expectTextInside(card)
      await expectNoSidewaysScroll(page)
      expect(errors).toEqual([])
    })

    test(`C7: all five light cards in one conversation are tidy, flat and accessible (${at})`, async ({ page }) => {
      test.setTimeout(180_000)
      const errors = watchErrors(page)
      await openLanding(page)
      await page.goto("/chat")
      let reply = 0
      for (const entry of asks) {
        await ask(page, entry.ask, entry.id, ++reply)
        await expectNoSidewaysScroll(page)
      }
      await settle(page)

      for (const { id } of asks) {
        const card = page.getByTestId(id)
        await centre(card)
        await expectTextInside(card)
        await expect(card.locator('canvas, [data-glass="webgl"]')).toHaveCount(0)
      }

      let scan = new AxeBuilder({ page })
      for (const { id } of asks) scan = scan.include(`[data-testid="${id}"]`)
      const { violations } = await scan.analyze()
      const serious = violations
        .filter(({ impact }) => impact === "serious" || impact === "critical")
        .map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`)
      expect(serious).toEqual([])

      await shot(page, page.getByTestId(asks[asks.length - 1].id), `all-light-${viewport.width}`)
      await expectNoSidewaysScroll(page)
      await expectStillUsable(page)
      expect(errors).toEqual([])
    })

    test(`C8: switching theme with all five cards on screen swaps their look and keeps the chat (${at})`, async ({
      page,
    }) => {
      // Dark glass is drawn in software here and is slow
      test.setTimeout(240_000)
      test.skip(asks.length !== ASKS.length)
      const errors = watchErrors(page)
      await openLanding(page)
      await page.goto("/chat")
      let reply = 0
      for (const entry of asks) await ask(page, entry.ask, entry.id, ++reply)
      const bubbles = page.getByTestId("user-bubble")
      const said = ASKS.map((entry) => entry.ask)
      await expect(bubbles).toHaveText(said)
      await chatInput(page).fill("half typed")

      const chip = page.getByTestId("skill-chip").first()
      const pillShaped = async () => {
        const style = await styleOf(chip)
        return style.radius >= style.height / 2 - 1
      }
      const tagline = page.getByTestId("profile-card").getByText(profile.tagline, { exact: true })
      const glass = ["contact-card", "resume-card", "adventure-card"]

      for (const theme of ["dark", "light"] as const) {
        const dark = theme === "dark"
        await page.getByTestId("theme-switch").click()
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme, CARD)
        for (const id of CARD_IDS) await expect(page.getByTestId(id)).toBeVisible(CARD)
        for (const id of glass) {
          await expect(page.getByTestId(id).locator('[data-glass="webgl"]')).toHaveCount(dark ? 1 : 0, CARD)
        }
        // The dark cards stay as they were: pill chips and no tagline line
        await expect.poll(pillShaped, CARD).toBe(dark)
        await expect(tagline).toHaveCount(dark ? 0 : 1)
        await expect(page.getByTestId("skill-chip")).toHaveCount(SKILLS.length)
        await expect(bubbles).toHaveText(said)
        await expect(page.getByText(`Mocked reply ${reply}.`)).toBeVisible()
        await expect(chatInput(page)).toHaveValue("half typed")
        await expectNoSidewaysScroll(page)
        await shot(page, page.getByTestId("contact-card"), `switched-${theme}-${viewport.width}`)
      }

      await expectStillUsable(page)
      expect(errors).toEqual([])
    })

    test(`C8: a dark visitor still gets the glass contact, resume and photo cards (${at})`, async ({
      page,
      baseURL,
    }) => {
      test.setTimeout(240_000)
      const errors = watchErrors(page)
      await startIn(page, baseURL!, "dark")
      await openLanding(page)
      await page.goto("/chat")
      let reply = 0
      for (const entry of asks) {
        await ask(page, entry.ask, entry.id, ++reply)
        const card = page.getByTestId(entry.id)
        if (entry.section === "contact" || entry.section === "resume" || entry.section === "fun") {
          await expect(card.locator("> [data-glass]")).toHaveAttribute("data-glass", "webgl", CARD)
          await expect(card.locator("canvas").first()).toBeAttached(CARD)
        }
        await shot(page, card, `dark-${entry.section}-${viewport.width}`)
        await expectNoSidewaysScroll(page)
      }
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
      await expectStillUsable(page)
      expect(errors).toEqual([])
    })
  })
}
