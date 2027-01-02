import { readFileSync } from "node:fs"
import { join } from "node:path"
import { gzipSync } from "node:zlib"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { content } from "../generated/content"

// Issue #70, theme-aware screens and lazy glass: the visitor's journeys

const SIZES = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]
type Theme = "light" | "dark"

// Software WebGL draws the dark pages on CI, which is slow
const SLOW = { timeout: 60_000 }

// Strings that survive minification: shader uniforms of tactile-glass-ui, and the cursor's own mark
const GLASS_MARK = /u_bevelWidth|u_dispersion/
const CURSOR_MARK = /fluid-cursor-engine/

const REPLY = "Mocked reply."
const CARD_IDS = ["profile-card", "skills-card", "projects-reply", "contact-card", "adventure-card", "resume-card"]

const switchTo = (page: Page, theme: Theme) => page.getByRole("button", { name: `Switch to ${theme} theme` })
const cards = (page: Page) => page.getByRole("button", { name: /^Open / })
const drawerOf = (page: Page) => page.getByRole("dialog", { name: "More options" })
const cursorCanvas = (page: Page) => page.locator('canvas[data-engine="fluid-cursor-engine"]')
const webglSurfaces = (page: Page) => page.locator('[data-glass="webgl"]')
const replies = (page: Page) => page.getByText(REPLY, { exact: true })

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${message.text()} ${message.location().url}`)
  })
  return errors
}

// Every piece of JavaScript the page receives, from the first request on
function recordScripts(page: Page) {
  const pending: Promise<{ url: string; body: Buffer }>[] = []
  page.on("response", (response) => {
    if (!/javascript/.test(response.headers()["content-type"] ?? "")) return
    const url = response.url()
    pending.push(
      response
        .body()
        // A body the browser has already dropped is fetched again, never silently skipped
        .catch(async () => (await page.request.get(url)).body())
        .then((body) => ({ url, body })),
    )
  })
  const all = () => Promise.all(pending)
  const containing = async (mark: RegExp) =>
    (await all()).filter(({ body }) => mark.test(body.toString("utf8"))).map(({ url }) => url)
  return { all, containing }
}

async function prepare(page: Page, baseURL: string, theme: Theme) {
  await page.context().addCookies([{ name: "theme", value: theme, url: baseURL }])
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: REPLY } }))
}

// A mark on the window is lost by any reload or full navigation
const markWindow = (page: Page) => page.evaluate(() => void ((window as { sameDocument?: boolean }).sameDocument = true))
const expectSameDocument = async (page: Page) =>
  expect(await page.evaluate(() => (window as { sameDocument?: boolean }).sameDocument), "no reload").toBe(true)

async function expectNothingSideways(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), {
      message: "the page overflows sideways",
    })
    .toBeLessThanOrEqual(0)
}

// Waits until an entrance animation or a smooth scroll has come to rest
async function settled(locator: Locator) {
  let last = ""
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await locator.boundingBox())
        const same = now === last
        last = now
        return same
      },
      { intervals: [250], ...SLOW },
    )
    .toBe(true)
}

// Landing page, then the Projects tile
async function askForProjects(page: Page) {
  await page.getByRole("button", { name: "Projects", exact: true }).click(SLOW)
  await expect(page).toHaveURL(/\/chat/, SLOW)
  await expect(cards(page)).toHaveCount(content.projects.length, SLOW)
  await expect(replies(page)).toHaveCount(1, SLOW)
}

// One of the quick-question buttons under the chat
async function quickButton(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true })
  const show = page.getByRole("button", { name: "Show quick questions" })
  await expect(button.or(show).first()).toBeVisible(SLOW)
  if (!(await button.isVisible())) await show.click(SLOW)
  await button.click(SLOW)
}

// Asks for a card and waits for the card and its follow-up line, so the next step is not ignored
async function ask(page: Page, button: string, cardId: string) {
  const before = await replies(page).count()
  await quickButton(page, button)
  await expect(page.getByTestId(cardId).first()).toBeVisible(SLOW)
  await expect(replies(page)).toHaveCount(before + 1, SLOW)
}

// The More drawer's resume row: the drawer closes by itself and the resume card arrives
async function askForResume(page: Page) {
  const before = await replies(page).count()
  await quickButton(page, "More")
  await expect(drawerOf(page)).toBeVisible(SLOW)
  await settled(page.getByTestId("more-sheet"))
  await drawerOf(page).getByRole("button", { name: "View Resume", exact: true }).click(SLOW)
  await expect(drawerOf(page)).toBeHidden(SLOW)
  await expect(page.getByTestId("resume-card")).toBeVisible(SLOW)
  await expect(replies(page)).toHaveCount(before + 1, SLOW)
}

// The element that scrolls the chat: the nearest scrolling ancestor of the first question
function scroller(page: Page) {
  const inScroller = <T>(run: string, arg?: number) =>
    page.getByTestId("user-bubble").first().evaluate(
      (bubble, { run, arg }) => {
        let el: HTMLElement = bubble as HTMLElement
        while (el.parentElement && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement
        if (run === "set") el.scrollTop = arg!
        return { top: el.scrollTop, height: el.scrollHeight, view: el.clientHeight }
      },
      { run, arg },
    ) as Promise<T>
  type State = { top: number; height: number; view: number }
  const read = () => inScroller<State>("get")

  // Rest means unchanged for six looks in a row: late-loading glass must not slip past
  const rest = async () => {
    let last = ""
    let same = 0
    await expect
      .poll(
        async () => {
          const now = JSON.stringify(await read())
          same = now === last ? same + 1 : 0
          last = now
          return same
        },
        { intervals: [250], ...SLOW },
      )
      .toBeGreaterThanOrEqual(6)
    return read()
  }

  return { read, rest, set: (top: number) => inScroller<State>("set", top) }
}

// Everything the visitor has in the conversation
async function conversation(page: Page) {
  const counts: Record<string, number> = {}
  for (const id of CARD_IDS) counts[id] = await page.getByTestId(id).count()
  return {
    questions: (await page.getByTestId("user-bubble").allInnerTexts()).map((text) => text.trim()),
    replies: await replies(page).count(),
    counts,
  }
}

// Presses the theme switch from the keyboard and waits for the new theme to be fully on screen
async function flip(page: Page, theme: Theme) {
  await switchTo(page, theme).press("Enter")
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme, SLOW)
  const other: Theme = theme === "dark" ? "light" : "dark"
  await expect(switchTo(page, other), "focus stays on the switch").toBeFocused(SLOW)
  if (theme === "dark") await expect.poll(() => webglSurfaces(page).count(), SLOW).toBeGreaterThan(0)
  else await expect(webglSurfaces(page)).toHaveCount(0, SLOW)
}

// Pixels the cursor has painted since the pointer last moved
const cursorPaint = (page: Page) =>
  cursorCanvas(page).evaluate((canvas: HTMLCanvasElement) =>
    canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data.some((v, i) => i % 4 === 3 && v > 0),
  )

async function expectCursorFollows(page: Page) {
  await expect(page.getByTestId("fluid-cursor")).toBeVisible(SLOW)
  await expect(cursorCanvas(page)).toHaveCount(1, SLOW)
  let step = 0
  await expect
    .poll(
      async () => {
        step++
        await page.mouse.move(200 + (step % 2) * 300, 300)
        await page.mouse.move(500 + (step % 2) * 300, 500, { steps: 5 })
        return cursorPaint(page)
      },
      { message: "the fluid cursor never painted", ...SLOW },
    )
    .toBe(true)
}

for (const size of SIZES) {
  test.describe(`at ${size.width}px`, () => {
    test.use({ viewport: size })

    const desktop = size.width >= 1000
    const shot = (page: Page, name: string) =>
      page.screenshot({ path: `test-results/eval-70/${name}-${size.width}.png`, animations: "disabled" })

    test("C2: a light visitor uses every card and never downloads the glass or the fluid cursor", async ({
      page,
      baseURL,
    }) => {
      test.setTimeout(150_000)
      const errors = watchErrors(page)
      const scripts = recordScripts(page)
      await prepare(page, baseURL!, "light")

      await page.goto("/")
      await page.waitForLoadState("networkidle")
      await page.mouse.move(100, 100)
      await page.mouse.move(size.width - 60, 600, { steps: 10 })
      await expect(page.getByTestId("fluid-cursor")).toHaveCount(0)
      await expectNothingSideways(page)

      await askForProjects(page)
      const first = cards(page).first()
      await first.click()
      const sheet = page.getByRole("dialog", { name: content.projects[0].title })
      await expect(sheet).toBeVisible()
      await sheet.getByRole("button", { name: "Close" }).click()
      await expect(page.getByRole("dialog")).toHaveCount(0)
      await expect(first, "focus returns to the card").toBeFocused()

      await ask(page, "About Me", "profile-card")
      await ask(page, "Skills", "skills-card")
      await ask(page, "Contact", "contact-card")
      await ask(page, "Fun Facts", "adventure-card")
      await askForResume(page)

      await quickButton(page, "More")
      await expect(drawerOf(page)).toBeVisible()
      await settled(page.getByTestId("more-sheet"))
      await shot(page, "light-drawer")
      await page.keyboard.press("Escape")
      await expect(drawerOf(page)).toBeHidden()

      await page.waitForLoadState("networkidle")
      await expectNothingSideways(page)
      await expect(page.locator("canvas")).toHaveCount(0)
      await shot(page, "light-journey")

      expect((await scripts.all()).length, "scripts were recorded").toBeGreaterThan(0)
      expect.soft(await scripts.containing(GLASS_MARK), "tactile-glass-ui reached a light visitor").toEqual([])
      expect.soft(await scripts.containing(CURSOR_MARK), "the fluid cursor reached a light visitor").toEqual([])
      expect(errors).toEqual([])
    })

    test("C2: a dark visitor does download the glass and the fluid cursor, and sees both", async ({ page, baseURL }) => {
      test.setTimeout(240_000)
      const errors = watchErrors(page)
      const scripts = recordScripts(page)
      await prepare(page, baseURL!, "dark")

      await page.goto("/")
      await expect.poll(() => webglSurfaces(page).count(), SLOW).toBeGreaterThan(0)
      if (desktop) await expectCursorFollows(page)
      await expectNothingSideways(page)
      await shot(page, "dark-landing")

      await askForProjects(page)
      await expect.poll(() => page.getByTestId("projects-reply").locator("canvas").count(), SLOW).toBeGreaterThan(0)
      await expectNothingSideways(page)
      await shot(page, "dark-projects")

      await expect.poll(() => scripts.containing(GLASS_MARK).then((urls) => urls.length), SLOW).toBeGreaterThan(0)
      await expect.poll(() => scripts.containing(CURSOR_MARK).then((urls) => urls.length), SLOW).toBeGreaterThan(0)
      expect(errors).toEqual([])
    })

    test("C5: switching from light to dark on the landing page brings the glass and cursor, keeping the typed question", async ({
      page,
      baseURL,
    }) => {
      test.setTimeout(240_000)
      const errors = watchErrors(page)
      const scripts = recordScripts(page)
      await prepare(page, baseURL!, "light")

      await page.goto("/")
      await page.waitForLoadState("networkidle")
      await markWindow(page)
      const input = page.getByRole("textbox", { name: "Ask me anything" })
      await input.fill("Tell me about your work")
      expect.soft(await scripts.containing(GLASS_MARK), "no glass before the switch").toEqual([])
      expect.soft(await scripts.containing(CURSOR_MARK), "no cursor before the switch").toEqual([])

      await flip(page, "dark")
      if (desktop) await expectCursorFollows(page)
      await expect(input).toHaveValue("Tell me about your work")
      await expectSameDocument(page)
      await expectNothingSideways(page)
      await shot(page, "switched-dark-landing")
      await expect.poll(() => scripts.containing(GLASS_MARK).then((urls) => urls.length), SLOW).toBeGreaterThan(0)
      await expect.poll(() => scripts.containing(CURSOR_MARK).then((urls) => urls.length), SLOW).toBeGreaterThan(0)

      await flip(page, "light")
      await expect(page.getByTestId("fluid-cursor")).toHaveCount(0)
      await expect(input).toHaveValue("Tell me about your work")

      await flip(page, "dark")
      if (desktop) await expectCursorFollows(page)
      await page.getByRole("button", { name: "Submit question" }).click(SLOW)
      await expect(page).toHaveURL(/\/chat/, SLOW)
      await expect(page.getByTestId("user-bubble")).toHaveText("Tell me about your work", SLOW)
      await expect(replies(page)).toHaveCount(1, SLOW)
      expect(errors).toEqual([])
    })

    for (const start of ["light", "dark"] as const) {
      const other: Theme = start === "light" ? "dark" : "light"

      test(`C3: a ${start} conversation with every card survives switching to ${other} and back`, async ({
        page,
        baseURL,
      }) => {
        test.setTimeout(420_000)
        const errors = watchErrors(page)
        await prepare(page, baseURL!, start)
        await page.goto("/")
        await askForProjects(page)
        await ask(page, "About Me", "profile-card")
        await ask(page, "Skills", "skills-card")
        await ask(page, "Contact", "contact-card")
        await ask(page, "Fun Facts", "adventure-card")
        await askForResume(page)
        await markWindow(page)

        const chat = scroller(page)
        let state = await chat.rest()
        expect(state.height, "the conversation is long enough to scroll").toBeGreaterThan(state.view + 400)
        expect(state.height - state.view - state.top, "starts at the bottom").toBeLessThanOrEqual(8)
        const before = await conversation(page)
        expect(before.questions).toHaveLength(6)

        const keeps = async (theme: Theme) => {
          await expect.poll(() => conversation(page), SLOW).toEqual(before)
          // A closed drawer must not open again because the theme changed
          await expect(page.getByRole("dialog")).toHaveCount(0)
          await expectSameDocument(page)
          await expectNothingSideways(page)
          await shot(page, `switch-${start}-to-${theme}`)
        }

        // At the bottom: it stays there
        for (const theme of [other, start]) {
          await flip(page, theme)
          state = await chat.rest()
          expect.soft(state.height - state.view - state.top, `${theme}: still at the bottom`).toBeLessThanOrEqual(8)
          await keeps(theme)
        }

        // Part way up: the position holds
        await chat.set(300)
        for (const theme of [other, start]) {
          const from = (await chat.rest()).top
          await flip(page, theme)
          state = await chat.rest()
          expect.soft(Math.abs(state.top - from), `${theme}: scroll moved from ${from} to ${state.top}`).toBeLessThanOrEqual(60)
          await keeps(theme)
        }

        // Still usable
        await ask(page, "Skills", "skills-card")
        await expect(page.getByTestId("user-bubble")).toHaveCount(7)
        expect(errors).toEqual([])
      })
    }

    for (const missing of ["reduced motion", "no WebGL2"] as const) {
      test(`C5: with ${missing}, a visitor who switches to dark gets the fallback cards and a working chat`, async ({
        page,
        baseURL,
      }) => {
        test.setTimeout(180_000)
        const errors = watchErrors(page)
        if (missing === "reduced motion") await page.emulateMedia({ reducedMotion: "reduce" })
        else
          await page.addInitScript(() => {
            const original = HTMLCanvasElement.prototype.getContext
            HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
              return type === "webgl2" ? null : (original as (...args: unknown[]) => unknown).call(this, type, ...rest)
            } as typeof original
          })
        await prepare(page, baseURL!, "light")
        await page.goto("/")
        await page.waitForLoadState("networkidle")

        await switchTo(page, "dark").click()
        await expect(page.locator("html")).toHaveAttribute("data-theme", "dark", SLOW)
        await expect.poll(() => page.locator('[data-glass="fallback"]').count(), SLOW).toBeGreaterThan(0)
        await expect(webglSurfaces(page)).toHaveCount(0)
        if (missing === "reduced motion") await expect(page.getByTestId("fluid-cursor")).toBeHidden()

        await askForProjects(page)
        await expect(page.getByRole("group", { name: "Filter projects" })).toBeVisible(SLOW)
        await ask(page, "Contact", "contact-card")
        await expect(webglSurfaces(page)).toHaveCount(0)
        await expectNothingSideways(page)
        await shot(page, `fallback-${missing.replace(/ /g, "-")}`)
        expect(errors).toEqual([])
      })
    }

    test("C4: the light first load is what docs/bundle-size.md says, and no heavier than the original", async ({
      browser,
      baseURL,
    }) => {
      const doc = readFileSync(join(process.cwd(), "docs/bundle-size.md"), "utf8")
      const rows = doc
        .split("\n")
        .filter((line) => line.trim().startsWith("|"))
        .map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()))
      const header = rows.findIndex((cells) => cells[0] === "Route")
      expect(rows[header], "table header").toEqual(["Route", "Original site (kB)", "Light theme (kB)"])

      for (const route of ["/", "/chat"]) {
        const row = rows.slice(header + 1).find((cells) => cells[0] === route)
        expect(row, `a row for ${route}`).toBeTruthy()
        const original = Number(row![1])
        const recorded = Number(row![2])
        expect(original, `${route}: original size`).toBeGreaterThan(0)
        expect(recorded, `${route}: light size`).toBeGreaterThan(0)
        expect(recorded, `${route}: light is not larger than the original`).toBeLessThanOrEqual(original)

        // A context of its own, so nothing comes from the cache
        const context = await browser.newContext({ viewport: size, baseURL })
        const page = await context.newPage()
        const scripts = recordScripts(page)
        await prepare(page, baseURL!, "light")
        await page.goto(route)
        await page.waitForLoadState("networkidle")
        const unique = new Map((await scripts.all()).map(({ url, body }) => [url, body]))
        const sent = [...unique.values()].reduce((sum, body) => sum + gzipSync(body).length, 0) / 1000
        await context.close()
        expect
          .soft(Math.abs(sent - recorded) / sent, `${route}: recorded ${recorded} kB, sent ${sent.toFixed(1)} kB`)
          .toBeLessThanOrEqual(0.1)
      }
    })
  })
}
