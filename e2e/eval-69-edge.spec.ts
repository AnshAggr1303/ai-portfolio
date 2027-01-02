// Browser edge cases for #69 (classic carousel, detail sheet and More drawer). Expected values come
// from evals/69/spec.md. The chat API is always mocked.
import AxeBuilder from "@axe-core/playwright"
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test"
import { moreQuestions } from "../app/constants/quickQuestions"
import { content } from "../generated/content"

const BASE = "http://localhost:3100"
const REPLY = "Mocked reply."
const PROJECTS = `/chat?query=${encodeURIComponent("What are your projects?")}`
const projects = content.projects
const rows = moreQuestions.flatMap((group) => group.questions)
const first = projects[0]
const last = projects[projects.length - 1]

const DESKTOP = { width: 1280, height: 800 }
const PHONE = { width: 375, height: 812 }

test.beforeEach(() => {
  test.slow()
})

const setTheme = (context: BrowserContext, value: "light" | "dark") =>
  context.addCookies([{ name: "theme", value, url: BASE, sameSite: "Lax" }])

const cards = (page: Page) => page.getByRole("button", { name: /^Open / })
const card = (page: Page, title: string) => page.getByRole("button", { name: `Open ${title}`, exact: true })
const row = (page: Page) => page.getByTestId("project-row")
const left = (page: Page) => page.getByRole("button", { name: "Scroll left" })
const right = (page: Page) => page.getByRole("button", { name: "Scroll right" })
const sheet = (page: Page, title: string) => page.getByRole("dialog", { name: title })
const drawer = (page: Page) => page.getByRole("dialog", { name: "More options" })
const moreButton = (page: Page) => page.getByRole("button", { name: "More", exact: true })
const moreRow = (page: Page, label: string) => drawer(page).getByRole("button", { name: label, exact: true })
const bubbles = (page: Page) => page.getByTestId("user-bubble")
const webgl = (page: Page) => page.locator('[data-glass="webgl"]')

async function mockChat(page: Page) {
  const sent: string[] = []
  await page.route("**/api/chat", (route) => {
    sent.push(route.request().postDataJSON().message)
    return route.fulfill({ json: { response: REPLY } })
  })
  return sent
}

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text())
  })
  return errors
}

async function showProjects(page: Page) {
  await page.goto(PROJECTS)
  await expect(cards(page)).toHaveCount(projects.length, { timeout: 20_000 })
  await expect(page.getByText(REPLY)).toBeVisible({ timeout: 20_000 })
}

async function openChat(page: Page) {
  await page.goto("/chat")
  await page.waitForLoadState("networkidle")
}

const scrollLeftOf = (page: Page) => row(page).evaluate((el) => el.scrollLeft)
const pageOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

// Clicks an arrow as fast as a visitor would, until it gives up
async function hammer(arrow: Locator) {
  await expect
    .poll(
      async () => {
        if (await arrow.isEnabled()) await arrow.click({ timeout: 1000 }).catch(() => {})
        return arrow.isDisabled()
      },
      { timeout: 20_000, intervals: [50] },
    )
    .toBe(true)
}

// The mean brightness (0-255) of what is actually painted
async function brightness(page: Page, locator: Locator) {
  const png = (await locator.screenshot()).toString("base64")
  return page.evaluate(async (data) => {
    // Not an <img> with a data: URL, which the site's CSP (img-src 'self') refuses to load
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }))
    const canvas = document.createElement("canvas")
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext("2d")!
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    let sum = 0
    for (let i = 0; i < pixels.length; i += 4) sum += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3
    return sum / (pixels.length / 4)
  }, png)
}

// Text colour as channels, whatever CSS syntax it was written in
const ink = (locator: Locator) =>
  locator.evaluate((element) => {
    const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!
    context.fillStyle = getComputedStyle(element).color
    context.fillRect(0, 0, 1, 1)
    return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3)
  })

async function expectNoSerious(page: Page, where: string) {
  await page.evaluate(() => document.fonts.ready)
  // Entrance fades would be measured as low contrast, so let them finish
  await page.waitForTimeout(1500)
  const { violations } = await new AxeBuilder({ page }).analyze()
  const serious = violations
    .filter(({ impact }) => impact === "serious" || impact === "critical")
    .map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`)
  expect(serious, where).toEqual([])
}

// ---------- C2 ----------

test("C2: each light card is covered by its own loaded dark art", async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setTheme(context, "light")
  await mockChat(page)
  await showProjects(page)

  for (const project of projects.filter((p) => p.art)) {
    const one = card(page, project.title)
    await one.scrollIntoViewIfNeeded()
    const art = one.getByTestId("project-art")
    await expect(art).toHaveCount(1)
    // A framework may serve the file through its own address, so the name is what counts
    await expect.poll(async () => decodeURIComponent((await art.getAttribute("src"))!)).toContain(project.art!.dark)
    await expect.poll(() => art.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    const [cardBox, artBox] = [(await one.boundingBox())!, (await art.boundingBox())!]
    expect(artBox.width, project.title).toBeGreaterThanOrEqual(cardBox.width - 4)
    expect(artBox.height, project.title).toBeGreaterThanOrEqual(cardBox.height - 4)
  }
})

test("C2: with the art blocked each card is still black, readable in white and openable", async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setTheme(context, "light")
  await mockChat(page)
  let aborted = 0
  await page.route(
    (url) => /-(dark|light)\.svg/.test(decodeURIComponent(url.href)),
    (route) => {
      aborted++
      return route.abort()
    },
  )
  await showProjects(page)
  await expect.poll(() => aborted).toBeGreaterThan(0)

  for (const project of projects) {
    const one = card(page, project.title)
    await one.scrollIntoViewIfNeeded()
    for (const text of [project.label, project.title]) {
      const element = one.getByText(text, { exact: true })
      await expect(element).toBeVisible()
      for (const channel of await ink(element)) expect(channel, text).toBeGreaterThan(200)
    }
    expect(await brightness(page, one), `${project.title}: card is not black`).toBeLessThan(80)
  }
  await card(page, first.title).click()
  await expect(sheet(page, first.title)).toBeVisible()
})

// ---------- C3 ----------

test("C3: hammering the arrows reaches both ends, and a reload starts at the beginning", async ({ page, context }) => {
  await page.setViewportSize(DESKTOP)
  await setTheme(context, "light")
  await mockChat(page)
  await showProjects(page)

  await expect(left(page)).toBeDisabled()
  await expect(right(page)).toBeEnabled()

  await hammer(right(page))
  await expect(left(page)).toBeEnabled()
  await expect
    .poll(() => row(page).evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft))
    .toBeLessThanOrEqual(2)
  const [rowBox, lastBox] = [(await row(page).boundingBox())!, (await card(page, last.title).boundingBox())!]
  expect(lastBox.x + lastBox.width, "last card is cut off at the end").toBeLessThanOrEqual(rowBox.x + rowBox.width + 2)

  await hammer(left(page))
  await expect(right(page)).toBeEnabled()
  await expect.poll(() => scrollLeftOf(page)).toBeLessThanOrEqual(2)

  await hammer(right(page))
  await page.reload()
  await expect(cards(page)).toHaveCount(projects.length, { timeout: 20_000 })
  await expect(left(page)).toBeDisabled()
  await expect(right(page)).toBeEnabled()
})

test("C3: the arrows work from the keyboard", async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setTheme(context, "light")
  await mockChat(page)
  await showProjects(page)

  await right(page).focus()
  await page.keyboard.press("Enter")
  await expect.poll(() => scrollLeftOf(page)).toBeGreaterThan(100)
  await expect(left(page)).toBeEnabled()
  await left(page).focus()
  await page.keyboard.press("Space")
  await expect.poll(() => scrollLeftOf(page)).toBeLessThanOrEqual(2)
  await expect(left(page)).toBeDisabled()
})

test("C3: at 375px a swipe reaches the last card, updates the arrows and never moves the page", async ({
  page,
  context,
}) => {
  await page.setViewportSize(PHONE)
  await setTheme(context, "light")
  await mockChat(page)
  await showProjects(page)
  expect(await pageOverflow(page)).toBeLessThanOrEqual(0)

  await row(page).scrollIntoViewIfNeeded()
  await row(page).hover()
  await expect
    .poll(async () => {
      await page.mouse.wheel(600, 0)
      return right(page).isDisabled()
    })
    .toBe(true)
  await expect(left(page)).toBeEnabled()
  await expect(card(page, last.title)).toBeInViewport({ ratio: 0.9 })
  expect(await pageOverflow(page)).toBeLessThanOrEqual(0)
  expect(await page.evaluate(() => window.scrollX)).toBe(0)
})

// ---------- C5 ----------

test("C5: repeated open and close by every route keeps returning focus to the same card", async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize(DESKTOP)
  await setTheme(context, "light")
  await mockChat(page)
  await showProjects(page)

  for (const title of [first.title, last.title]) {
    const one = card(page, title)
    const closers = [
      () => page.keyboard.press("Escape"),
      () => sheet(page, title).getByRole("button", { name: "Close" }).click(),
      () => page.mouse.click(5, 400),
    ]
    for (const close of [...closers, ...closers]) {
      await one.click()
      await expect(page.getByRole("dialog")).toHaveCount(1)
      await expect(sheet(page, title)).toBeVisible()
      await close()
      await expect(page.getByRole("dialog")).toHaveCount(0)
      await expect(one).toBeFocused()
    }
  }
})

test("C5: a click on the sheet's own content does not close it", async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setTheme(context, "light")
  await mockChat(page)
  await showProjects(page)
  await card(page, first.title).click()
  const open = sheet(page, first.title)

  await open.getByText(first.title, { exact: true }).first().click()
  await open.getByText(first.year, { exact: true }).click()
  await open.getByText("Technologies", { exact: true }).click()
  await open.getByText(first.stack[0], { exact: true }).click()
  await expect(open).toBeVisible()
})

test("C5: a double click opens one sheet, and the chat is locked only while it is open", async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: 1280, height: 500 })
  await setTheme(context, "light")
  await mockChat(page)
  await showProjects(page)
  // Whatever really scrolls the chat, the window or a box inside it
  await page.getByTestId("projects-reply").evaluate((reply) => {
    let node = reply.parentElement
    while (node && !(/auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight)) {
      node = node.parentElement
    }
    ;(node ?? document.documentElement).setAttribute("data-eval-scroller", "")
  })
  const scrollTop = () => page.locator("[data-eval-scroller]").evaluate((el) => el.scrollTop)

  await card(page, first.title).dblclick()
  // The second click may land outside and close it; it may not open a second one
  expect(await page.getByRole("dialog").count()).toBeLessThanOrEqual(1)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)

  await card(page, first.title).click()
  await expect(sheet(page, first.title)).toBeVisible()
  const before = await scrollTop()
  await page.mouse.move(5, 250)
  await page.mouse.wheel(0, -600)
  await page.mouse.wheel(0, 600)
  await page.mouse.wheel(0, 600)
  await page.waitForTimeout(500)
  expect(await scrollTop(), "the chat scrolled behind the sheet").toBe(before)

  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  const closed = await scrollTop()
  await page.mouse.move(20, 250)
  await expect
    .poll(async () => {
      await page.mouse.wheel(0, closed > 0 ? -300 : 300)
      return scrollTop()
    })
    .not.toBe(closed)
})

test("C5: Back with the sheet open leaves no dialog and no stuck scroll lock", async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setTheme(context, "light")
  await mockChat(page)
  const locks = () =>
    page.evaluate(() => [getComputedStyle(document.body).overflowY, getComputedStyle(document.documentElement).overflowY])
  await page.goto("/")
  await page.waitForLoadState("networkidle")
  const unlocked = await locks()
  await showProjects(page)
  await card(page, first.title).click()
  await expect(sheet(page, first.title)).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL(`${BASE}/`)
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect.poll(locks).toEqual(unlocked)

  await page.goForward()
  await expect(cards(page)).toHaveCount(projects.length, { timeout: 20_000 })
  await expect(page.getByRole("dialog")).toHaveCount(0)
})

// ---------- C7 ----------

for (const viewport of [DESKTOP, PHONE]) {
  test(`C7: at ${viewport.width}px the list scrolls to the last row, which sends and closes`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize(viewport)
    await setTheme(context, "light")
    await mockChat(page)
    await openChat(page)
    await moreButton(page).click()
    await expect(drawer(page)).toBeVisible()
    for (const item of rows) await expect(moreRow(page, item.label)).toHaveCount(1)

    const item = rows[rows.length - 1]
    await page.getByTestId("more-list").hover()
    await expect
      .poll(async () => {
        await page.mouse.wheel(0, 500)
        const box = await moreRow(page, item.label).boundingBox()
        return box !== null && box.y + box.height <= viewport.height
      })
      .toBe(true)
    await expect(moreRow(page, item.label)).toBeInViewport({ ratio: 1 })
    await moreRow(page, item.label).click()
    await expect(drawer(page)).toBeHidden()
    await expect(bubbles(page)).toHaveText([item.question.trim()])
    expect(await pageOverflow(page)).toBeLessThanOrEqual(0)
  })
}

test("C7: double clicking a row sends its question once", async ({ page, context }) => {
  await setTheme(context, "light")
  await mockChat(page)
  await openChat(page)
  await moreButton(page).click()
  await moreRow(page, rows[0].label).dblclick()
  await expect(drawer(page)).toBeHidden()
  await expect(bubbles(page).first()).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(bubbles(page)).toHaveText([rows[0].question.trim()])
})

test("C7: keyboard only, the drawer reopens after Escape and Close, and the last row can be sent", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setTheme(context, "light")
  await mockChat(page)
  await openChat(page)

  for (const close of ["Escape", "Close", "Escape"]) {
    await moreButton(page).focus()
    await page.keyboard.press("Enter")
    await expect(page.getByRole("dialog")).toHaveCount(1)
    await expect(drawer(page)).toBeVisible()
    if (close === "Escape") await page.keyboard.press("Escape")
    else {
      await drawer(page).getByRole("button", { name: "Close" }).focus()
      await page.keyboard.press("Enter")
    }
    await expect(page.getByRole("dialog")).toHaveCount(0)
  }

  await moreButton(page).focus()
  await page.keyboard.press("Enter")
  await expect(drawer(page)).toBeVisible()
  const item = rows[rows.length - 1]
  const target = moreRow(page, item.label)
  const focused = () => target.evaluate((el) => el === document.activeElement)
  for (let i = 0; i < rows.length + 5 && !(await focused()); i++) await page.keyboard.press("Tab")
  expect(await focused(), "the last row cannot be reached with Tab").toBe(true)
  await page.keyboard.press("Enter")
  await expect(drawer(page)).toBeHidden()
  await expect(bubbles(page)).toHaveText([item.question.trim()])
})

test("C7: when the API answers 429 the row still sends, the drawer closes and the chat recovers", async ({
  page,
  context,
}) => {
  await setTheme(context, "light")
  const crashes: string[] = []
  page.on("pageerror", (error) => crashes.push(error.message))
  await page.route("**/api/chat", (route) =>
    route.fulfill({ status: 429, headers: { "Retry-After": "30" }, json: { error: "Too many requests" } }),
  )
  await openChat(page)
  await moreButton(page).click()
  await moreRow(page, rows[0].label).click()
  await expect(drawer(page)).toBeHidden()
  await expect(bubbles(page)).toHaveText([rows[0].question.trim()])
  await expect(page.getByPlaceholder("Ask me anything", { exact: true })).toBeEnabled({ timeout: 15_000 })
  expect(crashes).toEqual([])
})

// ---------- C8 ----------

test("C8: switching to light from a filtered dark reply shows every project, and back restores glass", async ({
  page,
}) => {
  test.setTimeout(180_000)
  const sent = await mockChat(page)
  await showProjects(page)
  const filters = page.getByRole("group", { name: "Filter projects" })
  await filters.getByRole("button", { name: "AI", exact: true }).click()
  await expect(cards(page)).toHaveCount(projects.filter((p) => p.category === "ai").length)
  const asked = sent.length

  await page.getByTestId("theme-switch").click()
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light", { timeout: 30_000 })
  await expect(filters).toHaveCount(0)
  // Without chips a visitor has no way to undo a filter
  await expect(cards(page)).toHaveCount(projects.length)
  await expect(webgl(page)).toHaveCount(0)
  await expect(page.locator(".tactile-credit-card")).toHaveCount(0)
  await expect(bubbles(page)).toHaveCount(1)
  await expect(page.getByText(REPLY)).toBeVisible()

  await page.getByTestId("theme-switch").click()
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark", { timeout: 30_000 })
  await expect(filters).toBeVisible()
  await expect(page.locator(".tactile-credit-card").first()).toBeVisible({ timeout: 60_000 })
  await expect(bubbles(page)).toHaveCount(1)
  expect(sent).toHaveLength(asked)
})

test("C8: rapid theme switching with projects on screen leaves one working carousel", async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setTheme(context, "light")
  const sent = await mockChat(page)
  const errors = watchErrors(page)
  await showProjects(page)
  const asked = sent.length

  for (let i = 0; i < 6; i++) await page.getByTestId("theme-switch").click()
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light")
  await expect(page.getByTestId("projects-reply")).toHaveCount(1)
  await expect(cards(page)).toHaveCount(projects.length)
  await expect(page.getByRole("group", { name: "Filter projects" })).toHaveCount(0)
  await expect(left(page)).toBeDisabled()
  await expect(right(page)).toBeEnabled()
  await card(page, first.title).click()
  await expect(sheet(page, first.title)).toBeVisible()
  expect(sent).toHaveLength(asked)
  expect(errors).toEqual([])
})

// ---------- C9 ----------

for (const viewport of [DESKTOP, PHONE]) {
  test(`C9: at ${viewport.width}px light draws no glass or canvas and logs nothing, motion on`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize(viewport)
    await setTheme(context, "light")
    await mockChat(page)
    const errors = watchErrors(page)
    const expectPlain = async (where: string) => {
      await expect(page.locator("canvas"), where).toHaveCount(0)
      await expect(webgl(page), where).toHaveCount(0)
    }

    await showProjects(page)
    await card(page, first.title).hover()
    await expectPlain("carousel")

    await card(page, first.title).click()
    await expect(sheet(page, first.title)).toBeVisible()
    await expectPlain("sheet")
    expect(await sheet(page, first.title).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    await page.keyboard.press("Escape")

    await openChat(page)
    await moreButton(page).click()
    await expect(drawer(page)).toBeVisible()
    await expectPlain("drawer")
    expect(errors).toEqual([])
  })

  test(`C9: at ${viewport.width}px axe finds nothing serious in the carousel, sheet or drawer`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize(viewport)
    await page.emulateMedia({ reducedMotion: "reduce" })
    await setTheme(context, "light")
    await mockChat(page)

    await showProjects(page)
    await expectNoSerious(page, "carousel")
    await card(page, first.title).click()
    await expect(sheet(page, first.title)).toBeVisible()
    await expectNoSerious(page, "sheet")
    await page.keyboard.press("Escape")

    await openChat(page)
    await moreButton(page).click()
    await expect(drawer(page)).toBeVisible()
    await expectNoSerious(page, "drawer")
  })
}

test("C9: with reduced motion the cards, sheet and drawer appear in place without sliding", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await setTheme(context, "light")
  await mockChat(page)
  const expectStill = async (locator: Locator, what: string) => {
    const before = (await locator.boundingBox())!
    await page.waitForTimeout(400)
    const after = (await locator.boundingBox())!
    for (const key of ["y", "width", "height"] as const) {
      expect(Math.abs(after[key] - before[key]), `${what} ${key} is still moving`).toBeLessThanOrEqual(1)
    }
  }

  await page.goto(PROJECTS)
  await expect(page.getByText(REPLY)).toBeVisible({ timeout: 20_000 })
  await expect(cards(page)).toHaveCount(projects.length)
  // The reply as a whole may settle and the chat may scroll to it; after that nothing is staggered in
  await page.waitForTimeout(800)
  await expectStill(card(page, first.title), "card")

  await card(page, first.title).click()
  await expect(sheet(page, first.title)).toBeVisible()
  await expectStill(sheet(page, first.title).getByRole("button", { name: "Close" }), "sheet")
  await page.keyboard.press("Escape")

  await openChat(page)
  await moreButton(page).click()
  await expect(page.getByTestId("more-sheet")).toBeVisible()
  await expectStill(page.getByTestId("more-sheet"), "drawer")
})
