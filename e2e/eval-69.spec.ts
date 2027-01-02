import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { moreQuestions } from "../app/constants/quickQuestions"
import { content } from "../generated/content"

// Issue #69, classic (light) project carousel, detail sheet and More drawer: the visitor's journeys

const SIZES = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]

type Project = (typeof content.projects)[number] & {
  art?: { dark: string; light: string }
  repo?: string
  live?: string
}
const projects = content.projects as Project[]
const rows = moreQuestions.flatMap((group) => group.questions)

const cards = (page: Page) => page.getByRole("button", { name: /^Open / })
const cardFor = (page: Page, title: string) => page.getByRole("button", { name: `Open ${title}`, exact: true })
const sheetFor = (page: Page, title: string) => page.getByRole("dialog", { name: title })
const drawerOf = (page: Page) => page.getByRole("dialog", { name: "More options" })

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${message.text()} ${message.location().url}`)
  })
  return errors
}

// Lands on the home page with the given theme and asks for the projects with the quick-question tile
async function visitProjects(page: Page, theme: "light" | "dark" = "light") {
  await page.context().addCookies([{ name: "theme", value: theme, url: "http://localhost:3100" }])
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
  await page.goto("/")
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme)
  await page.getByRole("button", { name: "Projects", exact: true }).click()
  await expect(page).toHaveURL(/\/chat/)
  await expect(cards(page)).toHaveCount(projects.length)
  await expect(page.getByText("Mocked reply.")).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(1, 1)
}

async function openMore(page: Page, timeout?: number) {
  const more = page.getByRole("button", { name: "More", exact: true })
  const show = page.getByRole("button", { name: "Show quick questions" })
  await expect(more.or(show)).toBeVisible({ timeout })
  if (!(await more.isVisible())) await show.click()
  await more.click()
  await expect(drawerOf(page)).toBeVisible({ timeout })
}

// Waits until an entrance animation has come to rest
async function settled(locator: Locator, timeout?: number) {
  let last = ""
  await expect
    .poll(async () => {
      const now = JSON.stringify(await locator.boundingBox())
      const same = now === last
      last = now
      return same
    }, { intervals: [200], timeout })
    .toBe(true)
}

// A finger dragging to the left, sent as real touch events for the browser to turn into a scroll.
// (CDP's synthesizeScrollGesture scrolls nothing on the Linux CI runners, not even a plain div.)
async function swipeLeft(page: Page, from: { x: number; y: number }, distance: number) {
  const session = await page.context().newCDPSession(page)
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y: from.y }] })
  await touch("touchStart", from.x)
  for (let step = 1; step <= 12; step++) {
    await page.waitForTimeout(16)
    await touch("touchMove", from.x - Math.round((distance * step) / 12))
  }
  await touch("touchEnd")
  await session.detach()
}

// Proves that the swipe above scrolls on this machine, with no app code involved
async function expectSwipeScrollsPlainDiv(page: Page) {
  const lab = await page.context().newPage()
  await lab.setContent(
    '<meta name="viewport" content="width=device-width">' +
      '<div id="row" style="width:300px;height:200px;overflow-x:auto"><div style="width:900px;height:200px"></div></div>',
  )
  await swipeLeft(lab, { x: 260, y: 100 }, 220)
  await expect
    .poll(() => lab.locator("#row").evaluate((el) => el.scrollLeft), { message: "control: a plain div swipes" })
    .toBeGreaterThan(50)
  await lab.close()
  await page.bringToFront()
}

const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

// The colours actually painted at these viewport points, read from a screenshot
async function painted(page: Page, points: { x: number; y: number }[]) {
  const image = (await page.screenshot({ animations: "disabled" })).toString("base64")
  // A blank page of its own, so that the app's content policy has no say in decoding screenshots
  const lab = await page.context().newPage()
  const colours = await lab.evaluate(
    async ({ image, points }) => {
      const img = new Image()
      img.src = `data:image/png;base64,${image}`
      await img.decode()
      const canvas = document.createElement("canvas")
      canvas.width = img.width
      canvas.height = img.height
      const context = canvas.getContext("2d")!
      context.drawImage(img, 0, 0)
      return points.map(({ x, y }) => Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3)))
    },
    { image, points },
  )
  await lab.close()
  await page.bringToFront()
  return colours
}

// The text's colour, and the colour painted just left of it (its own background)
async function inkAndPaper(page: Page, element: Locator) {
  await element.scrollIntoViewIfNeeded()
  const text = await element.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const box = range.getClientRects()[0]
    return { x: box.left, y: box.top + box.height / 2, color: getComputedStyle(el).color }
  })
  const [paper] = await painted(page, [{ x: Math.max(0, Math.round(text.x) - 5), y: Math.round(text.y) }])
  // The browser resolves any CSS colour syntax, alpha included, by painting it over the background
  const ink = await page.evaluate(
    ({ paper, color }) => {
      const context = document.createElement("canvas").getContext("2d")!
      context.fillStyle = `rgb(${paper.join(",")})`
      context.fillRect(0, 0, 1, 1)
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3))
    },
    { paper, color: text.color },
  )
  const [low, high] = [luminance(paper), luminance(ink)].sort((a, b) => a - b)
  return { ink: luminance(ink), paper: luminance(paper), ratio: (high + 0.05) / (low + 0.05) }
}

async function expectNothingSideways(page: Page) {
  // The card row scrolls on purpose; nothing around it may
  await expect
    .poll(() =>
      page.evaluate(() => {
        const found: string[] = []
        const root = document.documentElement
        if (root.scrollWidth > root.clientWidth) found.push("document")
        const row = document.querySelector('[data-testid="project-row"]')
        for (let el = row?.parentElement; el; el = el.parentElement) {
          if (el.scrollWidth > el.clientWidth + 1) found.push(el.tagName)
        }
        return found
      }),
    )
    .toEqual([])
}

const expectNoGlass = (page: Page) => expect(page.locator('canvas, [data-glass="webgl"]')).toHaveCount(0)

// Scroll positions of the window and of everything that holds the carousel
const pageScroll = (page: Page) =>
  page.evaluate(() => {
    const positions = [window.scrollY]
    for (let el = document.querySelector('[data-testid="project-row"]')?.parentElement; el; el = el.parentElement) {
      positions.push(el.scrollTop)
    }
    return positions
  })

for (const size of SIZES) {
  test.describe(`at ${size.width}px`, () => {
    test.use({ viewport: size, hasTouch: size.width < 500 })

    const shot = (page: Page, name: string) =>
      page.screenshot({ path: `test-results/eval-69/${name}-${size.width}.png`, animations: "disabled" })

    test("C1: a visitor asks for projects and sees a row of black portrait cards under My Projects", async ({ page }) => {
      const errors = watchErrors(page)
      await visitProjects(page)

      await expect(page.getByRole("heading", { name: "My Projects" })).toBeVisible()
      await expect(page.getByRole("group", { name: "Filter projects" })).toHaveCount(0)
      for (const chip of ["All", "AI", "Data", "SaaS"]) {
        await expect(page.getByRole("button", { name: chip, exact: true })).toHaveCount(0)
      }
      await expectNoGlass(page)

      // The chat scrolls down to the new message; measure once the cards have come to rest
      await settled(cards(page).first())
      // All tops are read in one go, so nothing can move between one card and the next
      const tops = await cards(page).evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top))
      let lastLeft = -Infinity
      for (const project of projects) {
        const card = cardFor(page, project.title)
        const box = (await card.boundingBox())!
        expect(Math.abs(box.width - 265), `${project.title} width ${box.width}`).toBeLessThanOrEqual(4)
        expect(Math.abs(box.height - 378), `${project.title} height ${box.height}`).toBeLessThanOrEqual(4)
        expect(box.x, "cards run left to right").toBeGreaterThan(lastLeft)
        lastLeft = box.x

        const label = card.getByText(project.label, { exact: true })
        const title = card.getByText(project.title, { exact: true })
        for (const text of [label, title]) {
          await expect(text).toBeVisible()
          const colour = await text.evaluate((el) => getComputedStyle(el).color.match(/[\d.]+/g)!.map(Number))
          expect(Math.min(...colour.slice(0, 3)), `${project.title}: white text`).toBeGreaterThan(220)
        }
        const labelBox = (await label.boundingBox())!
        const titleBox = (await title.boundingBox())!
        expect(labelBox.x - box.x, "label sits at the left").toBeLessThan(60)
        expect(titleBox.x - box.x, "title sits at the left").toBeLessThan(60)
        expect(labelBox.y - box.y, "label sits at the top").toBeLessThan(80)
        expect(titleBox.y, "title under the label").toBeGreaterThan(labelBox.y)
        expect(titleBox.y - box.y, "title sits near the top").toBeLessThan(130)
      }
      expect(Math.max(...tops) - Math.min(...tops), "one horizontal row").toBeLessThanOrEqual(2)

      const first = cards(page).first()
      await first.scrollIntoViewIfNeeded()
      const box = (await first.boundingBox())!
      const [corner, edge] = await painted(page, [
        { x: Math.round(box.x) + 1, y: Math.round(box.y) + 1 },
        { x: Math.round(box.x) + 8, y: Math.round(box.y + box.height / 2) },
      ])
      expect(luminance(corner), "rounded corner shows the light page").toBeGreaterThan(0.7)
      expect(luminance(edge), "the card is black").toBeLessThan(0.03)

      // No tilt: pointing at a card does not turn it in 3D
      await first.hover({ position: { x: 30, y: 300 } })
      await page.waitForTimeout(600)
      const tilted = await first.evaluate((card) =>
        [card, ...card.querySelectorAll("*"), card.parentElement!].some((el) =>
          getComputedStyle(el).transform.startsWith("matrix3d"),
        ),
      )
      expect(tilted).toBe(false)

      await expectNothingSideways(page)
      await shot(page, "carousel")
      expect(errors).toEqual([])
    })

    test("C2: every card is covered by its dark art", async ({ page }) => {
      await visitProjects(page)
      for (const project of projects) {
        const card = cardFor(page, project.title)
        await card.scrollIntoViewIfNeeded()
        const art = card.getByTestId("project-art")
        await expect(art).toHaveAttribute("src", project.art!.dark)
        await expect
          .poll(() => art.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
          .toBe(true)
        const cardBox = (await card.boundingBox())!
        const artBox = (await art.boundingBox())!
        for (const key of ["x", "y", "width", "height"] as const) {
          expect(Math.abs(artBox[key] - cardBox[key]), `${project.title}: art ${key}`).toBeLessThanOrEqual(4)
        }
      }
      await shot(page, "art")
    })

    test("C3: the visitor moves through the row with the arrows or a swipe", async ({ page }) => {
      const errors = watchErrors(page)
      await visitProjects(page)
      const row = page.getByTestId("project-row")
      const left = page.getByRole("button", { name: "Scroll left" })
      const right = page.getByRole("button", { name: "Scroll right" })
      const position = () => row.evaluate((el) => el.scrollLeft)
      await row.scrollIntoViewIfNeeded()

      await expect(left).toBeDisabled()
      await expect(right).toBeEnabled()

      const cardBox = (await cards(page).first().boundingBox())!
      const rowBox = (await row.boundingBox())!
      for (const arrow of [left, right]) {
        const box = (await arrow.boundingBox())!
        expect(box.y, "arrow below the cards").toBeGreaterThanOrEqual(cardBox.y + cardBox.height - 1)
        expect(box.x + box.width / 2, "arrow at the right").toBeGreaterThan(rowBox.x + rowBox.width / 2)
        expect(Math.abs(box.width - box.height)).toBeLessThanOrEqual(2)
        const radius = await arrow.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius))
        expect(radius, "arrow is round").toBeGreaterThanOrEqual(box.width / 2 - 1)
      }

      if (size.width < 500) {
        await expectSwipeScrollsPlainDiv(page)
        const box = (await cards(page).first().boundingBox())!
        const x = Math.round(Math.min(size.width - 30, box.x + box.width - 20))
        await swipeLeft(page, { x, y: Math.round(box.y + box.height / 2) }, 220)
        await expect.poll(position, { message: "a swipe moves the row" }).toBeGreaterThan(50)
        await expect(left).toBeEnabled()
      }

      for (let clicks = 0; clicks < projects.length + 2 && (await right.isEnabled()); clicks++) {
        const before = await position()
        await right.click()
        await expect.poll(position).toBeGreaterThan(before)
        // Lets the smooth scroll finish before the next look at the button
        await page.waitForTimeout(700)
      }
      await expect(right).toBeDisabled()
      await expect(left).toBeEnabled()
      await expect(cards(page).last()).toBeInViewport({ ratio: 0.9 })
      await shot(page, "scrolled-end")

      const end = await position()
      await left.click()
      await expect.poll(position).toBeLessThan(end)
      await expect(right).toBeEnabled()
      await expectNothingSideways(page)
      expect(errors).toEqual([])
    })

    test("C4: a card opens a dark sheet with everything about the project, readable", async ({ page }) => {
      test.slow()
      const errors = watchErrors(page)
      await visitProjects(page)
      const project = projects.find((p) => p.repo)!
      const card = cardFor(page, project.title)
      await card.click()
      const sheet = sheetFor(page, project.title)
      await expect(sheet).toBeVisible()
      const close = sheet.getByRole("button", { name: "Close" })
      await settled(close)
      await expectNoGlass(page)
      await shot(page, "sheet")

      const closeBox = (await close.boundingBox())!
      const title = sheet.getByRole("heading", { name: project.title })
      const titleBox = (await title.boundingBox())!
      expect(closeBox.x + closeBox.width / 2, "close is at the right").toBeGreaterThan(size.width / 2)
      expect(closeBox.y, "close is at the top").toBeLessThan(titleBox.y)
      expect(Math.abs(closeBox.width - closeBox.height)).toBeLessThanOrEqual(2)
      const [face] = await painted(page, [
        { x: Math.round(closeBox.x + closeBox.width / 2), y: Math.round(closeBox.y) + 5 },
      ])
      expect(luminance(face), "the close button is light").toBeGreaterThan(0.5)

      const texts = [
        project.label,
        project.title,
        project.year,
        project.description,
        "Technologies",
        ...project.stack,
        "Links",
      ]
      const paper: Record<string, number> = {}
      for (const text of texts) {
        const element = sheet.getByText(text, { exact: true }).first()
        await expect(element, text).toBeVisible()
        const colours = await inkAndPaper(page, element)
        paper[text] = colours.paper
        expect(colours.ratio, `"${text}" contrast`).toBeGreaterThanOrEqual(4.5)
        expect(colours.ink, `"${text}" is light text`).toBeGreaterThan(colours.paper)
      }
      expect(paper[project.title], "near-black sheet").toBeLessThan(0.03)
      expect(paper[project.description], "dark grey panel").toBeLessThan(0.05)
      expect(paper[project.description], "panel is lighter than the sheet").toBeGreaterThan(paper[project.title])

      // Top to bottom: label, title, year, description, technologies, links, images
      const order = [project.label, project.title, project.year, project.description, "Technologies", "Links"]
      const tops: number[] = []
      for (const text of order) {
        tops.push((await sheet.getByText(text, { exact: true }).first().boundingBox())!.y)
      }
      expect(tops).toEqual([...tops].sort((a, b) => a - b))

      const github = sheet.getByRole("link", { name: "GitHub" })
      await expect(github).toHaveAttribute("href", project.repo!)
      expect((await inkAndPaper(page, github.getByText("GitHub", { exact: true }))).ratio).toBeGreaterThanOrEqual(4.5)
      await expect(sheet.getByRole("link", { name: "Live" })).toHaveCount(project.live ? 1 : 0)

      for (const image of project.media.images) {
        const picture = sheet.getByRole("img", { name: image.alt, exact: true })
        await picture.scrollIntoViewIfNeeded()
        await expect(picture).toBeVisible()
        // The server resizes and re-encodes each picture on first request, which can be slow on a
        // small CI runner. A failure prints what the picture was doing.
        await expect
          .poll(
            () =>
              picture.evaluate((img: HTMLImageElement) => {
                if (img.complete && img.naturalWidth > 0) return "loaded"
                const { top, bottom } = img.getBoundingClientRect()
                const { complete, naturalWidth, currentSrc, loading } = img
                return JSON.stringify({ complete, naturalWidth, currentSrc, loading, top, bottom })
              }),
            { timeout: 30_000, message: image.src },
          )
          .toBe("loaded")
      }
      const firstImage = sheet.getByRole("img", { name: project.media.images[0].alt, exact: true })
      expect((await firstImage.boundingBox())!.y, "images come after the links").toBeGreaterThan(
        (await github.boundingBox())!.y,
      )
      expect(await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
      await shot(page, "sheet-end")
      expect(errors).toEqual([])
    })

    test("C5: the sheet closes three ways, returns focus, locks the page and reopens", async ({ page }) => {
      const errors = watchErrors(page)
      await visitProjects(page)
      const [project] = projects
      const card = cardFor(page, project.title)
      const sheet = sheetFor(page, project.title)
      await card.scrollIntoViewIfNeeded()
      const overflow = () =>
        page.evaluate(() => [document.documentElement, document.body].map((el) => getComputedStyle(el).overflow))
      const before = await overflow()

      const ways = {
        "Close button": () => sheet.getByRole("button", { name: "Close" }).click(),
        Escape: () => page.keyboard.press("Escape"),
        "click outside": () => page.mouse.click(5, 5),
      }
      for (const [way, close] of Object.entries(ways)) {
        if (way === "Escape") await card.press("Enter")
        else if (way === "click outside") await card.press("Space")
        else await card.click()
        await expect(sheet, way).toBeVisible()
        await settled(sheet.getByRole("button", { name: "Close" }))

        const locked = await pageScroll(page)
        await page.mouse.move(5, 5)
        await page.mouse.wheel(0, -600)
        await page.mouse.move(size.width / 2, size.height / 2)
        await page.mouse.wheel(0, 3000)
        await page.mouse.wheel(0, -3000)
        await page.waitForTimeout(400)
        expect(await pageScroll(page), `${way}: the page behind does not scroll`).toEqual(locked)

        await close()
        await expect(page.getByRole("dialog"), way).toHaveCount(0)
        await expect(card, `${way}: focus returns`).toBeFocused()
        expect(await overflow(), `${way}: scrolling restored`).toEqual(before)
      }

      // The chat scrolls again
      const start = await pageScroll(page)
      await page.mouse.move(size.width / 2, size.height / 3)
      await page.mouse.wheel(0, start.some((top) => top > 0) ? -400 : 400)
      await expect.poll(() => pageScroll(page)).not.toEqual(start)

      const input = page.getByPlaceholder("Ask me anything")
      await input.fill("thanks")
      await expect(input).toHaveValue("thanks")
      await shot(page, "after-close")
      expect(errors).toEqual([])
    })

    test("C6: More opens a light sheet of grouped rows over a dimmed, blurred page", async ({ page }) => {
      const errors = watchErrors(page)
      await visitProjects(page)
      const [before] = await painted(page, [{ x: 4, y: 60 }])
      await openMore(page)
      const drawer = drawerOf(page)
      const sheet = page.getByTestId("more-sheet")
      await settled(sheet)
      await page.mouse.move(1, 1)
      await expectNoGlass(page)

      await expect(drawer.getByText("More Options", { exact: true })).toBeVisible()
      await expect(drawer.getByText("Choose what you'd like to explore")).toBeVisible()
      await expect(drawer.getByText("Drag down or tap outside to close")).toBeInViewport()
      await expect(drawer.getByRole("button", { name: "Close" })).toBeInViewport()

      const box = (await sheet.boundingBox())!
      expect(box.width).toBeLessThanOrEqual(size.width)
      const [body, behind] = await painted(page, [
        { x: Math.round(box.x) + 8, y: Math.round(box.y + box.height / 2) },
        { x: 4, y: 60 },
      ])
      expect(luminance(body), "white sheet").toBeGreaterThan(0.85)
      expect(luminance(behind), "the page is dimmed").toBeLessThan(luminance(before) * 0.85)

      const blurred = await page.getByTestId("more-overlay").evaluate((overlay) => {
        const dialog = overlay.closest("dialog, [role=dialog]")
        const outsideSheet = [...(dialog ?? overlay).querySelectorAll("*")].filter(
          (el) => !el.closest('[data-testid="more-sheet"]'),
        )
        const styles = [overlay, dialog, ...outsideSheet].filter(Boolean).map((el) => getComputedStyle(el!))
        if (dialog) styles.push(getComputedStyle(dialog, "::backdrop"))
        return styles.some((style) => style.backdropFilter.includes("blur"))
      })
      expect(blurred, "the page behind is blurred").toBe(true)

      const list = page.getByTestId("more-list")
      for (const group of moreQuestions) {
        const heading = list.getByText(group.category, { exact: true })
        await heading.scrollIntoViewIfNeeded()
        await expect(heading).toBeVisible()
        const look = await heading.evaluate((el) => {
          let holder: Element | null = el
          while (holder && !holder.querySelector("svg")) holder = holder.parentElement
          const square = holder!.querySelector("svg")!.parentElement!
          const rect = square.getBoundingClientRect()
          const style = getComputedStyle(square)
          return {
            weight: Number(getComputedStyle(el).fontWeight),
            width: rect.width,
            height: rect.height,
            radius: parseFloat(style.borderTopLeftRadius),
            tint: style.backgroundColor,
          }
        })
        expect(look.weight, `${group.category}: bold title`).toBeGreaterThanOrEqual(600)
        expect(Math.abs(look.width - look.height), `${group.category}: icon square`).toBeLessThanOrEqual(2)
        expect(look.radius, `${group.category}: rounded square`).toBeGreaterThan(0)
        expect(look.tint, `${group.category}: tinted square`).not.toBe("rgba(0, 0, 0, 0)")

        let bottom = -Infinity
        for (const question of group.questions) {
          const row = list.getByRole("button", { name: question.label, exact: true })
          await expect(row.locator("svg"), `${question.label}: chevron`).toHaveCount(1)
          const rect = await row.evaluate((el) => {
            // Measured against the list's content, so that scrolling does not move the numbers
            const list = el.closest('[data-testid="more-list"]')!
            const box = el.getBoundingClientRect()
            return {
              top: box.top - list.getBoundingClientRect().top + list.scrollTop,
              height: box.height,
              radius: parseFloat(getComputedStyle(el).borderTopLeftRadius),
            }
          })
          expect(rect.radius, `${question.label}: rounded row`).toBeGreaterThanOrEqual(8)
          expect(rect.top - bottom, `${question.label}: gap above the row`).toBeGreaterThanOrEqual(4)
          bottom = rect.top + rect.height
        }
      }

      const firstRow = list.getByRole("button", { name: rows[0].label, exact: true })
      const label = await inkAndPaper(page, firstRow.getByText(rows[0].label, { exact: true }))
      expect(label.paper, "light row").toBeGreaterThan(0.8)
      expect(label.ratio).toBeGreaterThanOrEqual(4.5)

      expect(await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
      await expectNothingSideways(page)
      await shot(page, "drawer")
      expect(errors).toEqual([])
    })

    test("C7: every question is there, the list reaches the end, and rows send and close", async ({ page }) => {
      test.slow()
      const errors = watchErrors(page)
      await visitProjects(page)
      const drawer = drawerOf(page)
      const list = page.getByTestId("more-list")

      const closers = {
        "Close button": () => drawer.getByRole("button", { name: "Close" }).click(),
        Escape: () => page.keyboard.press("Escape"),
        "tap outside": () => page.mouse.click(5, 5),
      }
      for (const [way, close] of Object.entries(closers)) {
        await openMore(page)
        await settled(page.getByTestId("more-sheet"))
        await close()
        await expect(drawer, way).toBeHidden()
      }

      await openMore(page)
      await settled(page.getByTestId("more-sheet"))
      for (const row of rows) {
        await expect(list.getByRole("button", { name: row.label, exact: true })).toHaveCount(1)
      }
      const last = rows[rows.length - 1]
      const lastRow = list.getByRole("button", { name: last.label, exact: true })
      await list.hover()
      await page.mouse.wheel(0, 5000)
      await expect(lastRow).toBeInViewport({ ratio: 0.9 })
      await shot(page, "drawer-end")

      await lastRow.click()
      await expect(drawer).toBeHidden()
      await expect(page.getByText(last.question.trim(), { exact: true })).toBeVisible()

      const [first] = rows
      await openMore(page)
      await list.getByRole("button", { name: first.label, exact: true }).click()
      await expect(drawer).toBeHidden()
      await expect(page.getByText(first.question.trim(), { exact: true })).toBeVisible()

      // No stuck overlay
      const input = page.getByPlaceholder("Ask me anything")
      await expect(input).toBeEnabled()
      await input.fill("thanks")
      await expect(input).toHaveValue("thanks")
      await shot(page, "after-question")
      expect(errors).toEqual([])
    })

    test("C8: switching theme with projects on screen swaps the look and keeps the messages", async ({ page }) => {
      // Software WebGL draws the glass cards, which is slow: every wait on the dark page gets longer
      test.setTimeout(300_000)
      const slow = { timeout: 60_000 }
      const errors = watchErrors(page)
      await visitProjects(page)
      const filters = page.getByRole("group", { name: "Filter projects" })
      const row = page.getByTestId("project-row")
      await expect(filters).toHaveCount(0)
      const question = page.getByText("What are your projects?")
      const asked = await question.count()

      await page.getByTestId("theme-switch").click()
      await expect(page.locator("html")).toHaveAttribute("data-theme", "dark", slow)
      await expect(filters).toBeVisible(slow)
      await expect.poll(() => row.locator("canvas").count(), slow).toBeGreaterThan(0)
      await expect(cards(page)).toHaveCount(projects.length)
      await expect(page.getByText("Mocked reply.")).toHaveCount(1)
      await expect(question).toHaveCount(asked)
      await shot(page, "switched-dark")

      await openMore(page, slow.timeout)
      const sheet = page.getByTestId("more-sheet")
      await settled(sheet, slow.timeout)
      const box = (await sheet.boundingBox())!
      const [body] = await painted(page, [{ x: Math.round(box.x) + 8, y: Math.round(box.y + box.height / 2) }])
      expect(luminance(body), "the dark drawer stays dark").toBeLessThan(0.08)
      await shot(page, "dark-drawer")
      await page.keyboard.press("Escape")
      await expect(drawerOf(page)).toBeHidden(slow)

      await page.getByTestId("theme-switch").click()
      await expect(page.locator("html")).toHaveAttribute("data-theme", "light", slow)
      await expect(filters).toHaveCount(0, slow)
      await expectNoGlass(page)
      await expect(cards(page)).toHaveCount(projects.length)
      await expect(page.getByText("Mocked reply.")).toHaveCount(1)
      await expect(question).toHaveCount(asked)
      expect(errors).toEqual([])
    })

    test("C9: carousel, sheet and drawer pass axe with no glass and no console errors", async ({ page }) => {
      test.slow()
      const errors = watchErrors(page)
      await visitProjects(page)

      const check = async (where: string) => {
        await expectNoGlass(page)
        // Entrance fades would be measured as low contrast, so let them finish
        await page.waitForTimeout(1500)
        const { violations } = await new AxeBuilder({ page }).analyze()
        const serious = violations
          .filter(({ impact }) => impact === "serious" || impact === "critical")
          .map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`)
        expect(serious, where).toEqual([])
      }

      // The classic look has to be there for these checks to mean anything
      await expect(page.getByRole("group", { name: "Filter projects" })).toHaveCount(0)
      await check("carousel")
      await cards(page).first().click()
      await expect(sheetFor(page, projects[0].title)).toBeVisible()
      await check("sheet")
      await page.keyboard.press("Escape")
      await openMore(page)
      await check("drawer")
      await shot(page, "axe-drawer")
      expect(errors).toEqual([])
    })

    test("C9: with reduced motion the sheet and drawer appear without sliding", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" })
      const errors = watchErrors(page)
      await visitProjects(page)
      await expect(page.getByRole("group", { name: "Filter projects" })).toHaveCount(0)

      const still = async (target: Locator) => {
        await expect(target).toBeVisible()
        const early = await target.boundingBox()
        await page.waitForTimeout(600)
        expect(await target.boundingBox()).toEqual(early)
      }

      await cards(page).first().click()
      const sheet = sheetFor(page, projects[0].title)
      await still(sheet.getByRole("button", { name: "Close" }))
      await shot(page, "reduced-motion-sheet")
      await page.keyboard.press("Escape")
      await expect(page.getByRole("dialog")).toHaveCount(0)

      await openMore(page)
      await still(page.getByTestId("more-sheet"))
      await shot(page, "reduced-motion-drawer")
      await page.keyboard.press("Escape")
      await expect(drawerOf(page)).toBeHidden()
      expect(errors).toEqual([])
    })
  })
}
