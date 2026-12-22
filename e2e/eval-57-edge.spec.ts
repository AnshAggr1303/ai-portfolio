import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { content } from "../generated/content"
import config from "../portfolio.config"

const REPLY = "Mocked reply."
const WIDTHS = [1280, 375]

const mockChat = (page: Page) => page.route("**/api/chat", (route) => route.fulfill({ json: { response: REPLY } }))

const composer = (page: Page) => page.getByPlaceholder("Ask me anything")
const projectCards = (page: Page) => page.getByRole("button", { name: /^Open / })
const moreButton = (page: Page) => page.getByRole("button", { name: "More", exact: true })
const moreDialog = (page: Page) => page.getByRole("dialog", { name: "More options" })

async function ask(page: Page, question: string) {
  await mockChat(page)
  await page.goto("/chat")
  await composer(page).fill(question)
  await composer(page).press("Enter")
  await expect(page.getByText(REPLY)).toBeVisible()
}

async function showProjects(page: Page) {
  await ask(page, "What are your projects?")
  await expect(projectCards(page)).toHaveCount(content.projects.length)
}

/* ---------- C3: axe under the settings that change what is drawn ---------- */

const withoutWebGL2 = (page: Page) =>
  page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === "webgl2" ? null : Reflect.apply(getContext, this, [type, ...rest])
    } as typeof getContext
  })

async function seriousViolations(page: Page) {
  await page.evaluate(() => document.fonts.ready)
  // Fade-ins would be read as low contrast, so let them finish
  await page.waitForTimeout(1500)
  const { violations } = await new AxeBuilder({ page }).analyze()
  const found: string[] = []
  for (const { id, impact, nodes } of violations) {
    if (impact !== "serious" && impact !== "critical") continue
    for (const node of nodes) {
      const selector = node.target.join(" ")
      // The design's faint first-name watermark is pure decoration, which WCAG exempts from contrast
      const watermark =
        id === "color-contrast" &&
        (await page
          .locator(selector)
          .evaluate(
            (el, name) => el.getAttribute("aria-hidden") === "true" && el.textContent?.trim() === name,
            content.profile.firstName,
          ))
      if (!watermark) found.push(`${id}: ${selector}`)
    }
  }
  return found
}

const PAGES = [
  { name: "/", open: async (page: Page) => void (await page.goto("/")) },
  { name: "/chat with projects", open: showProjects },
  { name: "the 404 page", open: async (page: Page) => void (await page.goto("/no-such-page")) },
]

for (const setting of ["reduced motion", "no WebGL2"]) {
  for (const width of WIDTHS) {
    for (const { name, open } of PAGES) {
      test(`C3: ${name} at ${width}px with ${setting} has no serious or critical axe violation`, async ({ page }) => {
        test.slow()
        await page.setViewportSize({ width, height: 812 })
        if (setting === "reduced motion") await page.emulateMedia({ reducedMotion: "reduce" })
        else await withoutWebGL2(page)
        await open(page)
        expect(await seriousViolations(page)).toEqual([])
      })
    }
  }
}

/* ---------- keyboard helpers ---------- */

const isFocused = (target: Locator) => target.evaluate((el) => el === document.activeElement)

// Tab until the control has focus; arrows are allowed inside a tablist or radiogroup
async function tabTo(page: Page, target: Locator, what: string) {
  await expect(target, `${what} is a keyboard control`).toBeVisible()
  for (let presses = 0; presses < 80; presses++) {
    await page.keyboard.press("Tab")
    if (await isFocused(target)) return
    const sameGroup = await target.evaluate((el) => {
      const group = el.closest('[role="tablist"], [role="radiogroup"]')
      return !!group && group.contains(document.activeElement)
    })
    for (let arrows = 0; sameGroup && arrows < 8; arrows++) {
      await page.keyboard.press("ArrowRight")
      if (await isFocused(target)) return
    }
  }
  throw new Error(`${what} cannot be reached with Tab`)
}

// Outline and shadow of the control and every ancestor
const rings = (target: Locator) =>
  target.evaluate((el) => {
    const found: { outline: string; shadow: string }[] = []
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = getComputedStyle(node)
      const clear = /rgba\([^)]*,\s*0\)|transparent/.test(style.outlineColor)
      const outline =
        style.outlineStyle === "none" || parseFloat(style.outlineWidth) === 0 || clear
          ? ""
          : `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`
      // Tailwind leaves fully transparent shadows behind, which show nothing
      const visible = style.boxShadow.replace(/rgba\([^)]*,\s*0\)[^,]*(,\s*|$)/g, "").trim()
      found.push({ outline, shadow: visible === "none" ? "" : visible })
    }
    return found
  })

async function changedPixels(page: Page, a: Buffer, b: Buffer) {
  return page.evaluate(
    async ([first, second]) => {
      const pixels = async (base64: string) => {
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
        const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }))
        const canvas = document.createElement("canvas")
        canvas.width = image.width
        canvas.height = image.height
        const context = canvas.getContext("2d")!
        context.drawImage(image, 0, 0)
        return context.getImageData(0, 0, image.width, image.height).data
      }
      const [x, y] = [await pixels(first), await pixels(second)]
      let changed = 0
      for (let i = 0; i < x.length; i += 4) {
        if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 40) changed++
      }
      return changed
    },
    [a.toString("base64"), b.toString("base64")],
  )
}

// Call with the control focused by keyboard. Leaves it focused again.
async function expectFocusShown(page: Page, target: Locator, what: string) {
  await target.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }))
  await page.mouse.move(0, 0)
  await page.waitForTimeout(400)
  const box = (await target.boundingBox())!
  const view = page.viewportSize()!
  const x = Math.max(0, box.x - 8)
  const y = Math.max(0, box.y - 8)
  const clip = {
    x,
    y,
    width: Math.min(view.width, box.x + box.width + 8) - x,
    height: Math.min(view.height, box.y + box.height + 8) - y,
  }
  const focused = { rings: await rings(target), shot: await page.screenshot({ clip, animations: "disabled" }) }
  await target.evaluate((el) => (el as HTMLElement).blur())
  await page.waitForTimeout(400)
  const blurred = { rings: await rings(target), shot: await page.screenshot({ clip, animations: "disabled" }) }
  await target.focus()

  const ringAppears = focused.rings.some(
    (ring, i) =>
      (ring.outline && ring.outline !== blurred.rings[i].outline) ||
      (ring.shadow && ring.shadow !== blurred.rings[i].shadow),
  )
  if (ringAppears) return
  expect(await changedPixels(page, focused.shot, blurred.shot), `${what} shows no visible focus`).toBeGreaterThan(
    box.width + box.height,
  )
}

async function reach(page: Page, target: Locator, what: string) {
  await tabTo(page, target, what)
  await expectFocusShown(page, target, what)
}

// "Enter or Space": Space is only tried when Enter did nothing
async function activate(page: Page, done: () => Promise<boolean>, what: string) {
  for (const key of ["Enter", " "]) {
    await page.keyboard.press(key)
    for (let tries = 0; tries < 15; tries++) {
      if (await done()) return
      await page.waitForTimeout(100)
    }
  }
  throw new Error(`${what} is not activated by Enter or Space`)
}

// Records what would open, whether the action is a link or calls window.open
async function recordOpened(page: Page) {
  await page.addInitScript(() => {
    const opened: string[] = []
    Object.assign(window, { opened })
    window.open = (url) => {
      opened.push(String(url))
      return null
    }
    document.addEventListener("click", (event) => {
      const link = (event.target as Element).closest?.('a[target="_blank"], a[href^="mailto:"]')
      if (!link) return
      event.preventDefault()
      opened.push(link.getAttribute("href")!)
    })
  })
  return () => page.evaluate(() => (window as unknown as { opened: string[] }).opened)
}

const contactActions = (card: Locator) => {
  const controls = card.locator("a[href], button, [role=button], [role=link], [tabindex]")
  const { email, links } = content.profile
  return [
    { what: "contact email", target: controls.filter({ hasText: email }), url: `mailto:${email}` },
    ...Object.entries(links).map(([name, url]) => ({
      what: `contact ${name}`,
      target: controls.filter({ hasText: name }),
      url,
    })),
  ]
}

/* ---------- C5: every control, by keyboard ---------- */

test.describe("C5", () => {
  test.beforeEach(async ({ page }) => {
    test.slow()
    // Still surfaces make the focus screenshots comparable
    await page.emulateMedia({ reducedMotion: "reduce" })
  })

  const SECTION_TILES = [
    ["Me", "profile"],
    ["Projects", "projects"],
    ["Skills", "skills"],
    ["Fun", "fun"],
    ["Contact", "contact"],
  ] as const

  for (const width of WIDTHS) {
    test(`C5: the landing tiles are reached, shown and activated by keyboard at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 812 })
      await mockChat(page)
      const names: string[] = SECTION_TILES.filter(([, section]) => config.sections[section]).map(([name]) => name)
      if (config.sections.internship) names.push("Looking for a talent?")
      for (const name of names) {
        await page.goto("/")
        await reach(page, page.getByRole("button", { name, exact: true }), name)
        await activate(page, async () => page.url().includes("/chat?query="), name)
      }
    })
  }

  test("C5: the landing input and send button work by keyboard", async ({ page }) => {
    await mockChat(page)
    await page.goto("/")
    const input = composer(page)
    await reach(page, input, "landing input")
    await page.keyboard.type("Tell me something")
    const send = page.getByRole("button", { name: "Submit question" })
    await reach(page, send, "landing send")
    await activate(page, async () => page.url().includes("/chat?query="), "landing send")
  })

  test("C5: the composer and send button work by keyboard", async ({ page }) => {
    await mockChat(page)
    await page.goto("/chat")
    await reach(page, composer(page), "composer")
    await page.keyboard.type("Tell me something")
    const send = page.getByRole("button", { name: "Send message" })
    await reach(page, send, "send")
    await activate(page, () => page.getByText(REPLY).isVisible(), "send")
  })

  test("C5: every quick-question chip is reached, shown and activated by keyboard", async ({ page }) => {
    await mockChat(page)
    await page.goto("/chat")
    await expect(composer(page)).toBeVisible()
    const names: string[] = []
    for (const name of ["About Me", "Projects", "Skills", "Fun Facts", "Contact", "More"]) {
      if (await page.getByRole("button", { name, exact: true }).count()) names.push(name)
    }
    expect(names.length).toBeGreaterThanOrEqual(4)
    for (const name of names) {
      await page.goto("/chat")
      await reach(page, page.getByRole("button", { name, exact: true }), `${name} chip`)
      const result = name === "More" ? moreDialog(page) : page.getByText(REPLY)
      await activate(page, () => result.isVisible(), `${name} chip`)
    }
  })

  test("C5: every filter tab is reached, shown and activated by keyboard", async ({ page }) => {
    await showProjects(page)
    const group = page.getByLabel("Filter projects")
    for (const [label, category] of [["AI", "ai"], ["Data", "data"], ["SaaS", "saas"], ["All", "all"]]) {
      const tab = group.getByText(label, { exact: true })
      await reach(page, tab, `${label} tab`)
      const expected = content.projects.filter((p) => category === "all" || p.category === category).length
      // Arrow keys may already have selected it, which also counts
      await activate(page, async () => (await projectCards(page).count()) === expected, `${label} tab`)
    }
  })

  test("C5: the first and last project cards are reached, shown and opened by keyboard", async ({ page }) => {
    await showProjects(page)
    for (const project of [content.projects[0], content.projects[content.projects.length - 1]]) {
      const card = page.getByRole("button", { name: `Open ${project.title}`, exact: true })
      await reach(page, card, `card ${project.slug}`)
      const sheet = page.getByRole("dialog", { name: project.title })
      await activate(page, () => sheet.isVisible(), `card ${project.slug}`)
      await page.keyboard.press("Escape")
      await expect(sheet).toHaveCount(0)
    }
  })

  test("C5: every contact action is reached and opens exactly once per key press", async ({ page }) => {
    const opened = await recordOpened(page)
    await ask(page, "How can I contact you?")
    const card = page.getByTestId("contact-card")
    let count = 0
    for (const { what, target, url } of contactActions(card)) {
      await reach(page, target, what)
      await activate(page, async () => (await opened()).length > count, what)
      await page.waitForTimeout(200)
      expect((await opened()).slice(count), what).toEqual([url])
      count++
    }
  })

  test("C5: the resume downloads once per key press", async ({ page }) => {
    await ask(page, "Can I see your resume?")
    let downloads = 0
    page.on("download", () => downloads++)
    const button = page.getByTestId("resume-card").getByRole("button", { name: "Download resume" })
    await reach(page, button, "resume download")
    await activate(page, async () => downloads > 0, "resume download")
    // A card handler on top of the button's own click would download twice
    await page.waitForTimeout(800)
    expect(downloads).toBe(1)
  })

  test("C5: the internship card's See more link and Contact me button work by keyboard", async ({ page }) => {
    const opened = await recordOpened(page)
    await ask(page, "Are you available for internships?")
    const card = page.getByTestId("internship-card")

    const contact = card.getByRole("button", { name: "Contact me" })
    await reach(page, contact, "Contact me")
    await activate(page, async () => (await opened()).length > 0, "Contact me")
    expect(await opened()).toEqual([`mailto:${content.profile.email}`])

    const more = card.getByRole("link", { name: "See more" })
    await reach(page, more, "See more")
    await activate(page, async () => page.url().includes("query="), "See more")
  })

  test("C5: an adventure photo opens and closes by keyboard", async ({ page }) => {
    test.skip(content.fun.photos.length === 0, "no photos in this content")
    await ask(page, "Show me your adventure photos")
    const photos = page.getByTestId("adventure-card").getByRole("button")
    const close = page.getByRole("button", { name: "Close photo" })
    for (const photo of [photos.first(), photos.last()]) {
      await reach(page, photo, "photo")
      await activate(page, () => close.isVisible(), "photo")
      await reach(page, close, "Close photo")
      await activate(page, async () => (await close.count()) === 0, "Close photo")
    }
  })

  test("C5: the first and last More rows are reached, shown and activated by keyboard", async ({ page }) => {
    await mockChat(page)
    for (const which of ["first", "last"] as const) {
      await page.goto("/chat")
      await moreButton(page).press("Enter")
      const rows = page.getByTestId("more-list").getByRole("button")
      const row = which === "first" ? rows.first() : rows.last()
      await reach(page, row, `${which} More row`)
      await activate(page, () => page.getByText(REPLY).isVisible(), `${which} More row`)
      await expect(moreDialog(page)).toBeHidden()
    }
  })
})

test("C5: with WebGL glass running, the landing tiles and project cards still show focus", async ({ page }) => {
  test.slow()
  const expectRing = async (target: Locator, what: string) => {
    await tabTo(page, target, what)
    await expect
      .poll(async () => (await rings(target)).some((ring) => ring.outline || ring.shadow), { message: what })
      .toBe(true)
  }
  await page.goto("/")
  await expectRing(page.getByRole("button", { name: "Projects", exact: true }), "Projects tile")
  await showProjects(page)
  await expectRing(projectCards(page).first(), "first project card")
})

/* ---------- C6: focus in, Escape, focus back ---------- */

const focusInside = (dialog: Locator) =>
  expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)

async function openAndEscape(page: Page, opener: Locator, dialog: Locator, key: "Enter" | " ") {
  await expect(opener).toBeFocused()
  await page.keyboard.press(key)
  await expect(dialog).toBeVisible()
  await focusInside(dialog)
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()
}

for (const width of WIDTHS) {
  test(`C6: project sheets give focus back over repeated opens at ${width}px`, async ({ page }) => {
    test.slow()
    await page.setViewportSize({ width, height: 812 })
    await showProjects(page)
    const project = content.projects[content.projects.length - 1]
    const card = page.getByRole("button", { name: `Open ${project.title}`, exact: true })
    const sheet = page.getByRole("dialog", { name: project.title })
    await tabTo(page, card, "last card")
    for (const key of ["Enter", " ", "Enter"] as const) await openAndEscape(page, card, sheet, key)
  })

  test(`C6: the More drawer gives focus back over repeated opens at ${width}px`, async ({ page }) => {
    test.slow()
    await page.setViewportSize({ width, height: 812 })
    await mockChat(page)
    await page.goto("/chat")
    await tabTo(page, moreButton(page), "More")
    for (const key of ["Enter", " ", "Enter"] as const) {
      await openAndEscape(page, moreButton(page), moreDialog(page), key)
    }
  })
}

test("C6: a sheet opened after filtering returns focus to its card, with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await showProjects(page)
  const project = content.projects[content.projects.length - 1]
  const label = { ai: "AI", data: "Data", saas: "SaaS" }[project.category]
  await page.getByLabel("Filter projects").getByText(label, { exact: true }).click()
  const card = page.getByRole("button", { name: `Open ${project.title}`, exact: true })
  await tabTo(page, card, "filtered card")
  await openAndEscape(page, card, page.getByRole("dialog", { name: project.title }), "Enter")
})

test("C6: Escape pressed twice straight after opening More leaves focus on More", async ({ page }) => {
  await mockChat(page)
  await page.goto("/chat")
  await tabTo(page, moreButton(page), "More")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Escape")
  await page.keyboard.press("Escape")
  await expect(moreDialog(page)).toBeHidden()
  await expect(moreButton(page)).toBeFocused()
})

/* ---------- C7: nothing else breaks ---------- */

for (const { question, id } of [
  { question: "How can I contact you?", id: "contact-card" },
  { question: "Are you available for internships?", id: "internship-card" },
  { question: "Can I see your resume?", id: "resume-card" },
]) {
  test(`C7: tabbing through ${id} at 375px causes no sideways overflow`, async ({ page }) => {
    test.slow()
    await page.setViewportSize({ width: 375, height: 812 })
    await ask(page, question)
    await expect(page.getByTestId(id)).toBeVisible()
    for (let presses = 0; presses < 20; presses++) await page.keyboard.press("Tab")
    const overflowing = () =>
      page.evaluate(() =>
        [document.documentElement, ...document.querySelectorAll<HTMLElement>(".overflow-y-auto")]
          .filter((el) => el.scrollWidth > el.clientWidth || el.scrollLeft > 0)
          .map((el) => el.className),
      )
    await expect.poll(overflowing).toEqual([])
  })
}

test("C7: each contact action still opens exactly once per mouse click", async ({ page }) => {
  const opened = await recordOpened(page)
  await ask(page, "How can I contact you?")
  const card = page.getByTestId("contact-card")
  await card.getByText(content.profile.email, { exact: true }).click()
  for (const name of Object.keys(content.profile.links)) await card.getByText(name, { exact: true }).click()
  expect(await opened()).toEqual([`mailto:${content.profile.email}`, ...Object.values(content.profile.links)])
})
