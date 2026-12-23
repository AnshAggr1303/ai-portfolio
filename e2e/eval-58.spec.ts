import { expect, test, type Locator, type Page } from "@playwright/test"
import { spawn, type ChildProcess } from "node:child_process"
import { createServer } from "node:net"
import { join } from "node:path"
import { content } from "../generated/content"
import config from "../portfolio.config"

// Visitor journeys for #58. Speeding the site up must not change what a visitor gets: the same
// pages, cards, glass and motion, with or without an API key. Lighthouse itself is never run here.
// Names and titles come from content, so the sample content works too.

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]
const SHOTS = "test-results/eval-58"
// The glass sizes itself and draws on the CPU here, so it can take a while to appear
const SLOW = { timeout: 15_000 }

const tiles = (["profile", "projects", "skills", "fun", "contact"] as const).filter((s) => config.sections[s])

async function mockChat(page: Page) {
  let calls = 0
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: `Mocked reply ${++calls}.` } }))
}

// Console errors, page crashes and any file the page asked for and did not get
function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${message.text()} ${message.location().url}`)
  })
  page.on("response", (response) => {
    if (response.status() >= 400) errors.push(`${response.status()} ${response.url()}`)
  })
  return errors
}

// Neither the page nor a vertically scrolling list may scroll sideways. The project row is meant to.
const expectNoSideways = (page: Page) =>
  expect
    .poll(
      () =>
        page.evaluate(() =>
          [document.documentElement, ...document.body.querySelectorAll<HTMLElement>("*")]
            .filter((el) => {
              const scroller =
                el === document.documentElement ||
                (["auto", "scroll"].includes(getComputedStyle(el).overflowY) &&
                  !el.matches('[data-testid="project-row"], pre, pre *'))
              return scroller && el.scrollWidth > el.clientWidth + 1
            })
            .map((el) => `${el.tagName} ${el.getAttribute("data-testid") ?? ""} ${el.scrollWidth}>${el.clientWidth}`),
        ),
      SLOW,
    )
    .toEqual([])

// Every picture on screen inside the scope has really arrived
async function expectPicturesLoaded(scope: Locator) {
  for (const img of await scope.locator("img").all()) {
    if (!(await img.isVisible())) continue
    await img.scrollIntoViewIfNeeded()
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth), SLOW).toBeGreaterThan(0)
  }
}

const composer = (page: Page) => page.getByPlaceholder("Ask me anything")
const projectButtons = (page: Page) => page.getByRole("button", { name: /^Open / })
const reply = (page: Page, n: number) => page.getByText(`Mocked reply ${n}.`)

async function ask(page: Page, question: string) {
  await composer(page).fill(question)
  await page.getByRole("button", { name: "Send message" }).click()
}

const cursorDrawn = (page: Page) =>
  page
    .getByTestId("fluid-cursor")
    .evaluate((canvas: HTMLCanvasElement) =>
      canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data.some((byte) => byte > 0),
    )

async function sweepPointer(page: Page) {
  const { width, height } = page.viewportSize()!
  await page.mouse.move(width * 0.1, height * 0.3)
  await page.mouse.move(width * 0.9, height * 0.6, { steps: 8 })
}

for (const viewport of VIEWPORTS) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport })

    test(`C6: landing to projects keeps its look, glass and controls (${viewport.width}px)`, async ({ page }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)
      await page.goto("/")

      const title = page.getByRole("heading", { level: 1, name: "AI Portfolio" })
      await expect(title).toBeVisible()
      await expect(title).toHaveCSS("font-family", /Inter/i)
      await expect
        .poll(() => page.evaluate(() => [...document.fonts].some((f) => /inter/i.test(f.family) && f.status === "loaded")))
        .toBe(true)
      await expect(page.getByRole("img", { name: `${content.profile.firstName} Logo` })).toBeVisible()
      await expectPicturesLoaded(page.locator("body"))

      // Glass arrives by itself, on the question input and each tile, and really has a canvas
      const glass = page.locator('[data-glass="webgl"]')
      await expect(glass).toHaveCount(1 + tiles.length, SLOW)
      await expect(glass.first().locator("canvas").first()).toBeVisible(SLOW)

      // The fluid cursor still follows the pointer
      await expect
        .poll(async () => {
          await sweepPointer(page)
          return cursorDrawn(page)
        }, SLOW)
        .toBe(true)
      await expectNoSideways(page)
      await page.screenshot({ path: `${SHOTS}/landing-${viewport.width}.png` })

      await page.getByRole("button", { name: "Projects", exact: true }).click()
      await expect(page).toHaveURL(/\/chat\?query=/)
      await expect(projectButtons(page)).toHaveCount(content.projects.length, SLOW)
      await expect(reply(page, 1)).toBeVisible(SLOW)
      await expect(page.locator(".tactile-credit-card")).toHaveCount(content.projects.length, SLOW)
      await expect(page.getByTestId("composer").locator('[data-glass="webgl"]')).toBeAttached(SLOW)
      await expect(page.getByTestId("composer-glint")).toBeVisible()
      await expectNoSideways(page)

      const filters = page.getByRole("group", { name: "Filter projects" })
      await filters.getByRole("button", { name: "AI", exact: true }).click()
      await expect(projectButtons(page)).toHaveCount(content.projects.filter((p) => p.category === "ai").length)
      await filters.getByRole("button", { name: "All", exact: true }).click()
      await expect(projectButtons(page)).toHaveCount(content.projects.length)

      const [project] = content.projects
      const card = page.getByRole("button", { name: `Open ${project.title}` })
      await card.click()
      const sheet = page.getByRole("dialog", { name: project.title })
      await expect(sheet).toBeVisible()
      await expectPicturesLoaded(sheet)
      await expectNoSideways(page)
      await page.screenshot({ path: `${SHOTS}/projects-sheet-${viewport.width}.png` })
      await sheet.getByRole("button", { name: "Close" }).click()
      await expect(sheet).toHaveCount(0)
      await expect(card).toBeFocused()

      await ask(page, "Tell me something")
      await expect(reply(page, 2)).toBeVisible(SLOW)
      await expectNoSideways(page)
      expect(errors).toEqual([])
    })

    test(`C6: a typed question leads to chat, where every card and the composer work (${viewport.width}px)`, async ({
      page,
    }) => {
      // The longest walk: about 1.5 min on a CI runner without a GPU
      test.setTimeout(240_000)
      const errors = watchErrors(page)
      await mockChat(page)
      await page.goto("/")
      await page.getByPlaceholder("Ask me anything…").fill("Tell me something")
      await page.getByRole("button", { name: "Submit question" }).click()
      await expect(page).toHaveURL(/\/chat\?query=/)
      await expect(reply(page, 1)).toBeVisible(SLOW)

      let replies = 1
      // Each step waits for its follow-up line, the last thing to arrive
      const answered = async () => {
        await expect(reply(page, ++replies)).toBeVisible(SLOW)
        await expectNoSideways(page)
      }
      // Arriving with a question, the quick questions may be folded away
      const chip = async (name: string) => {
        const show = page.getByRole("button", { name: "Show quick questions" })
        if (await show.isVisible()) await show.click()
        await page.getByRole("button", { name, exact: true }).click()
      }

      if (config.sections.profile) {
        await chip("About Me")
        const card = page.getByTestId("profile-card")
        await expect(card.getByRole("img")).toBeVisible(SLOW)
        await answered()
        await expectPicturesLoaded(card)
      }
      if (config.sections.skills) {
        await chip("Skills")
        await expect(page.getByTestId("skill-chip").first()).toBeVisible(SLOW)
        await answered()
      }
      if (config.sections.resume) {
        await ask(page, "Can I see your resume?")
        const card = page.getByTestId("resume-card")
        await expect(card).toBeVisible(SLOW)
        await answered()
        await expectPicturesLoaded(card)
        await expect(card.locator('[data-glass="webgl"]').first()).toBeAttached(SLOW)
        const download = page.waitForEvent("download", { timeout: 10_000 })
        await card.getByRole("button", { name: "Download resume" }).click()
        await download
      }
      if (config.sections.internship) {
        await ask(page, "Are you available for internships?")
        await expect(page.getByTestId("internship-card").locator('[data-glass="webgl"]')).toBeAttached(SLOW)
        await answered()
      }
      if (config.sections.fun && content.fun.photos.length > 0) {
        await chip("Fun Facts")
        const card = page.getByTestId("adventure-card")
        await expect(card).toBeVisible(SLOW)
        await answered()
        await expectPicturesLoaded(card)
      }
      if (config.sections.contact) {
        await chip("Contact")
        const card = page.getByTestId("contact-card")
        await expect(card).toBeVisible(SLOW)
        await answered()
        await expect(card.locator('[data-glass="webgl"]')).toBeAttached(SLOW)
        // The card leans to the pointer and levels again
        const lean = () => card.evaluate((el) => (el as HTMLElement).style.transform)
        await card.hover({ position: { x: 24, y: 24 } })
        await expect.poll(lean, SLOW).toContain("perspective")
        await page.mouse.move(1, 1)
        // The card eases back a step per frame, and CPU-drawn frames are slow
        await expect.poll(lean, { timeout: 30_000 }).toBe("")
      }
      await page.screenshot({ path: `${SHOTS}/chat-cards-${viewport.width}.png` })

      if (config.sections.more) {
        await chip("More")
        const drawer = page.getByRole("dialog", { name: "More options" })
        await expect(drawer).toBeVisible()
        await expectNoSideways(page)
        await page.keyboard.press("Escape")
        await expect(drawer).toBeHidden()
        await expect(page.getByTestId("more-overlay")).toHaveCount(0)
      }

      await composer(page).fill("One last thing")
      await composer(page).press("Enter")
      await answered()
      await expect(composer(page)).toBeInViewport({ ratio: 1 })
      expect(errors).toEqual([])
    })

    for (const mode of ["with reduced motion", "without WebGL2"] as const) {
      test(`C6: ${mode} the glass stays off and the journey still works (${viewport.width}px)`, async ({ page }) => {
        test.slow()
        const errors = watchErrors(page)
        await mockChat(page)
        if (mode === "with reduced motion") await page.emulateMedia({ reducedMotion: "reduce" })
        else {
          await page.addInitScript(() => {
            const getContext = HTMLCanvasElement.prototype.getContext
            HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
              return type === "webgl2" ? null : Reflect.apply(getContext, this, [type, ...rest])
            } as typeof getContext
          })
        }
        const expectFlat = async () => {
          await expect(page.locator('[data-glass="webgl"], .tactile-credit-card')).toHaveCount(0)
        }

        await page.goto("/")
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
        await expect(page.locator('[data-glass="fallback"]')).toHaveCount(1 + tiles.length)
        if (mode === "with reduced motion") {
          await sweepPointer(page)
          await expect(page.getByTestId("fluid-cursor")).toBeHidden()
        }

        await page.getByRole("button", { name: "Projects", exact: true }).click()
        await expect(projectButtons(page)).toHaveCount(content.projects.length, SLOW)
        await expect(reply(page, 1)).toBeVisible(SLOW)
        await expectFlat()
        if (mode === "with reduced motion") {
          await expect(page.getByTestId("composer-glint")).toBeHidden()
          const card = projectButtons(page).first()
          await card.hover({ position: { x: 24, y: 24 } })
          await expect(card.locator('[data-glass="fallback"]')).toHaveCSS("transform", "none")
        }

        if (config.sections.contact) {
          await ask(page, "How can I contact you?")
          await expect(page.getByTestId("contact-card")).toBeVisible()
          await expect(reply(page, 2)).toBeVisible(SLOW)
          await expectFlat()
        }
        await expectNoSideways(page)
        await page.screenshot({ path: `${SHOTS}/${mode.replace(/\s+/g, "-")}-${viewport.width}.png` })
        expect(errors).toEqual([])
      })
    }
  })
}

// The shared server has a placeholder key, so the demo needs a second one over the same build
test.describe("with no API key", () => {
  let site = ""
  let server: ChildProcess | undefined

  test.beforeAll(async () => {
    const port = await new Promise<number>((resolve, reject) => {
      const probe = createServer().on("error", reject)
      probe.listen(0, () => {
        const { port } = probe.address() as { port: number }
        probe.close(() => resolve(port))
      })
    })
    site = `http://localhost:${port}`
    // Empty rather than absent: Next then leaves them empty whatever is on disk
    const env: NodeJS.ProcessEnv = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" }
    for (let n = 1; n <= 6; n++) env[`GEMINI_API_KEY_${n}`] = ""
    const next = join("node_modules", "next", "dist", "bin", "next")
    server = spawn(process.execPath, [next, "start", "-p", String(port)], {
      cwd: join(__dirname, ".."),
      env,
      stdio: "ignore",
    })
    await expect.poll(() => fetch(site).then((r) => r.status, () => 0), { timeout: 25_000 }).toBe(200)
  })

  test.afterAll(() => {
    server?.kill()
  })

  for (const viewport of VIEWPORTS) {
    test(`C6: a visitor still gets cards and a demo answer (${viewport.width}px)`, async ({ page }) => {
      test.slow()
      await page.setViewportSize(viewport)
      const errors = watchErrors(page)
      await page.goto(site)
      await page.getByRole("button", { name: "Projects", exact: true }).click()
      await expect(page).toHaveURL(/\/chat\?query=/)
      await expect(projectButtons(page)).toHaveCount(content.projects.length, SLOW)

      await ask(page, "Tell me something")
      await expect(page.getByText("This is a demo for now.")).toBeVisible(SLOW)
      await expect(composer(page)).toBeEditable()
      await expectNoSideways(page)
      await page.screenshot({ path: `${SHOTS}/no-key-${viewport.width}.png` })
      expect(errors).toEqual([])
    })
  }
})
