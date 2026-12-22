import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Locator, type Page } from "@playwright/test"
import { spawn } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer, request as httpRequest } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { content } from "../generated/content"
import config from "../portfolio.config"

// Visitor journeys for #57: a stranger lands, asks, opens things, with a mouse or only a keyboard,
// at 1280x800 and 375x812. Every name and title comes from content, so sample content works too.

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]
const SHOTS = "test-results/eval-57"
const NOT_FOUND = "/no-such-page"

async function mockChat(page: Page) {
  let calls = 0
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: `Mocked reply ${++calls}.` } }))
}

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    // The browser logs the 404 page's own status, which is the point of that page
    if (message.type() === "error" && !message.location().url.endsWith(NOT_FOUND)) {
      errors.push(`${message.text()} ${message.location().url}`)
    }
  })
  return errors
}

const withoutWebGL2 = (page: Page) =>
  page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === "webgl2" ? null : Reflect.apply(getContext, this, [type, ...rest])
    } as typeof getContext
  })

// Lets slide and fade animations end, or half-faded text is measured as low contrast
const settle = (page: Page) => page.waitForTimeout(1500)

async function expectNoSeriousViolations(page: Page, where: string) {
  await settle(page)
  const { violations } = await new AxeBuilder({ page }).analyze()
  // One element is let through: the giant faint first name behind the landing page. It is pure
  // decoration (hidden from screen readers, ~3% white by docs/design-spec.md), which WCAG 1.4.3 exempts.
  for (const violation of violations.filter((v) => v.id === "color-contrast")) {
    const kept = []
    for (const node of violation.nodes) {
      const watermark = await page
        .locator(node.target.join(" "))
        .first()
        .evaluate(
          (el, name) => el.getAttribute("aria-hidden") === "true" && el.textContent?.trim() === name,
          content.profile.firstName,
        )
      if (!watermark) kept.push(node)
    }
    violation.nodes = kept
  }
  const bad = violations
    .filter((v) => v.nodes.length > 0)
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)
  expect.soft(bad, `axe on ${where}`).toEqual([])
}

// The page and the chat's scrolling list never scroll sideways. The project row is meant to.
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
      { timeout: 15_000 },
    )
    .toEqual([])

const composerInput = (page: Page) => page.getByPlaceholder("Ask me anything")
const projectCards = (page: Page) => page.getByRole("button", { name: /^Open / })

// ---------- keyboard helpers ----------

const isFocused = (target: Locator) => target.evaluate((el) => el === document.activeElement)

// Presses Tab (from wherever focus is, wrapping round the page) until the control has focus
async function tabTo(page: Page, target: Locator, name: string) {
  await expect(target, name).toBeVisible()
  for (let press = 0; press < 80; press++) {
    await page.keyboard.press("Tab")
    if (await isFocused(target)) return
  }
  throw new Error(`Tab never reached ${name}`)
}

// Outline and shadow of the control and everything around it
const rings = (target: Locator) =>
  target.evaluate((el) => {
    const found: string[] = []
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = getComputedStyle(node)
      const outline =
        style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0
          ? `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`
          : "none"
      found.push(`${outline}|${style.boxShadow}`)
    }
    return found
  })

async function shotAround(page: Page, target: Locator) {
  const box = (await target.boundingBox())!
  const { width, height } = page.viewportSize()!
  const x = Math.max(0, box.x - 8)
  const y = Math.max(0, box.y - 8)
  const clip = {
    x,
    y,
    width: Math.min(width, box.x + box.width + 8) - x,
    height: Math.min(height, box.y + box.height + 8) - y,
  }
  return { png: (await page.screenshot({ clip })).toString("base64"), box }
}

const changedPixels = (page: Page, before: string, after: string) =>
  page.evaluate(
    async (shots) => {
      const [a, b] = await Promise.all(
        shots.map(async (png) => {
          const image = new Image()
          image.src = `data:image/png;base64,${png}`
          await image.decode()
          const canvas = document.createElement("canvas")
          canvas.width = image.width
          canvas.height = image.height
          const context = canvas.getContext("2d")!
          context.drawImage(image, 0, 0)
          return context.getImageData(0, 0, image.width, image.height).data
        }),
      )
      let changed = 0
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) changed++
      }
      return changed
    },
    [before, after],
  )

// Call with the control focused by Tab. Leaves it focused again.
async function expectFocusVisible(page: Page, target: Locator, name: string) {
  await page.mouse.move(0, 0)
  await page.waitForTimeout(400)
  const focused = await shotAround(page, target)
  const focusedRings = await rings(target)
  await target.evaluate((el) => (el as HTMLElement).blur())
  await page.waitForTimeout(400)
  const resting = await shotAround(page, target)
  const restingRings = await rings(target)

  const appeared = focusedRings.some((ring, i) => ring !== restingRings[i] && ring !== "none|none")
  if (!appeared) {
    // Enough pixels for a thin line along two sides of the control
    const wanted = Math.round(focused.box.width + focused.box.height)
    const changed = await changedPixels(page, resting.png, focused.png)
    expect.soft(changed, `${name} shows no focus indicator`).toBeGreaterThanOrEqual(wanted)
  }
  // Blurring keeps the place in the tab order: one step back and forth is keyboard focus again
  await page.keyboard.press("Tab")
  await page.keyboard.press("Shift+Tab")
  if (!(await isFocused(target))) await tabTo(page, target, name)
}

async function reach(page: Page, target: Locator, name: string) {
  await tabTo(page, target, name)
  await expectFocusVisible(page, target, name)
}

const focusInside = (dialog: Locator) => dialog.evaluate((el) => el.contains(document.activeElement))

// Records what a control tries to open, whether it uses window.open or a plain link
const recordOpens = (page: Page) =>
  page.addInitScript(() => {
    const opened: string[] = []
    Object.assign(window, { opened })
    window.open = (url) => {
      opened.push(String(url))
      return null
    }
    addEventListener("click", (event) => {
      const link = (event.target as Element).closest?.("a[href]")
      const href = link?.getAttribute("href") ?? ""
      if (link && !link.hasAttribute("download") && /^(mailto:|https?:)/.test(href)) {
        event.preventDefault()
        opened.push(href)
      }
    })
  })

const openedCount = (page: Page) => page.evaluate(() => (window as unknown as { opened: string[] }).opened.length)

// Types a question and sends it without touching the mouse
async function askByKeyboard(page: Page, question: string) {
  await tabTo(page, composerInput(page), "composer")
  await page.keyboard.type(question)
  await page.keyboard.press("Enter")
}

// ---------- C3: axe along the visitor's path ----------

const MODES = ["as usual", "with reduced motion", "without WebGL2"] as const

for (const viewport of VIEWPORTS) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport })

    for (const mode of MODES) {
      test(`C3: landing, projects and the 404 page have no serious axe violation ${mode} (${viewport.width}px)`, async ({
        page,
      }) => {
        test.slow()
        const errors = watchErrors(page)
        await mockChat(page)
        if (mode === "with reduced motion") await page.emulateMedia({ reducedMotion: "reduce" })
        if (mode === "without WebGL2") await withoutWebGL2(page)
        const shot = `${SHOTS}/axe-${mode.replace(/\s+/g, "-")}-${viewport.width}`

        await page.goto("/")
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
        await expectNoSeriousViolations(page, "/")
        await expectNoSideways(page)

        await page.getByRole("button", { name: "Projects", exact: true }).click()
        await expect(page).toHaveURL(/\/chat\?query=/)
        await expect(projectCards(page)).toHaveCount(content.projects.length)
        await expect(page.getByText("Mocked reply 1.")).toBeVisible()
        await expectNoSeriousViolations(page, "/chat with projects")
        await expectNoSideways(page)
        await page.screenshot({ path: `${shot}.png` })

        await page.goto(NOT_FOUND)
        await expect(page.getByRole("heading", { name: "404" })).toBeVisible()
        await expectNoSeriousViolations(page, "404")
        await expectNoSideways(page)
        await page.getByRole("link", { name: "Back home" }).click()
        await expect(page.getByRole("heading", { level: 1 })).toContainText("AI Portfolio")

        expect(errors).toEqual([])
      })
    }

    // ---------- C5, C6, C7: the same visit using only the keyboard ----------

    test(`C5: a keyboard visitor uses the landing page (${viewport.width}px)`, async ({ page }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)
      await page.emulateMedia({ reducedMotion: "reduce" })
      await page.goto("/")
      await settle(page)

      const tiles = [
        ["Me", "profile"],
        ["Projects", "projects"],
        ["Skills", "skills"],
        ["Fun", "fun"],
        ["Contact", "contact"],
      ] as const
      for (const [name, section] of tiles) {
        if (!config.sections[section]) continue
        await reach(page, page.getByRole("button", { name, exact: true }), `${name} tile`)
      }

      const input = composerInput(page)
      await tabTo(page, input, "question input")
      await page.keyboard.type("Who are you?")
      await reach(page, page.getByRole("button", { name: "Submit question" }), "Submit question")
      await page.screenshot({ path: `${SHOTS}/keyboard-landing-${viewport.width}.png` })
      await page.keyboard.press("Space")
      await expect(page).toHaveURL(/\/chat\?query=/)
      await expect(page.getByText("Mocked reply 1.")).toBeVisible()
      await expectNoSideways(page)
      expect(errors).toEqual([])
    })

    test(`C5: a keyboard visitor filters projects and C6: opens and closes a sheet (${viewport.width}px)`, async ({
      page,
    }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)
      await page.emulateMedia({ reducedMotion: "reduce" })
      await page.goto("/chat")
      await settle(page)

      const chip = page.getByRole("button", { name: "Projects", exact: true })
      await reach(page, chip, "Projects quick question")
      await page.keyboard.press("Enter")
      await expect(projectCards(page)).toHaveCount(content.projects.length)
      await expect(page.getByText("Mocked reply 1.")).toBeVisible()
      await settle(page)

      const filters = page.getByRole("group", { name: "Filter projects" })
      const ai = filters.getByRole("button", { name: "AI", exact: true })
      await reach(page, ai, "AI filter")
      await page.keyboard.press("Enter")
      await expect(projectCards(page)).toHaveCount(content.projects.filter((p) => p.category === "ai").length)
      const all = filters.getByRole("button", { name: "All", exact: true })
      await reach(page, all, "All filter")
      await page.keyboard.press("Space")
      await expect(projectCards(page)).toHaveCount(content.projects.length)

      const [project] = content.projects
      const card = page.getByRole("button", { name: `Open ${project.title}` })
      await reach(page, card, "project card")
      for (const key of ["Enter", "Space"]) {
        await page.keyboard.press(key)
        const sheet = page.getByRole("dialog", { name: project.title })
        await expect(sheet).toBeVisible()
        await expect.poll(() => focusInside(sheet), { message: "focus moves into the sheet" }).toBe(true)
        if (key === "Enter") {
          await reach(page, sheet.getByRole("button", { name: "Close" }), "sheet Close")
          await expectNoSideways(page)
          await page.screenshot({ path: `${SHOTS}/keyboard-sheet-${viewport.width}.png` })
        }
        await page.keyboard.press("Escape")
        await expect(sheet).toHaveCount(0)
        await expect(card).toBeFocused()
      }

      // Nothing is left over the page: the composer still answers
      await askByKeyboard(page, "Tell me something")
      await expect(page.getByText("Mocked reply 2.")).toBeVisible()
      expect(errors).toEqual([])
    })

    test(`C6: a keyboard visitor opens the More drawer, closes it and picks a row (${viewport.width}px)`, async ({
      page,
    }) => {
      test.skip(!config.sections.more, "the More section is switched off")
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)
      await page.emulateMedia({ reducedMotion: "reduce" })
      await page.goto("/chat")
      await settle(page)

      const more = page.getByRole("button", { name: "More", exact: true })
      const drawer = page.getByRole("dialog", { name: "More options" })
      await reach(page, more, "More quick question")
      await page.keyboard.press("Enter")
      await expect(drawer).toBeVisible()
      await expect.poll(() => focusInside(drawer), { message: "focus moves into the drawer" }).toBe(true)
      await page.keyboard.press("Escape")
      await expect(drawer).toBeHidden()
      await expect(more).toBeFocused()

      await page.keyboard.press("Space")
      await expect(drawer).toBeVisible()
      await settle(page)
      const [{ questions }] = content.quickQuestions
      const row = drawer.getByRole("button", { name: questions[0].label })
      await reach(page, row, "first More row")
      await expectNoSideways(page)
      await page.screenshot({ path: `${SHOTS}/keyboard-more-${viewport.width}.png` })
      await page.keyboard.press("Enter")
      await expect(drawer).toBeHidden()
      await expect(page.getByText(questions[0].question).first()).toBeVisible()
      await expect(page.getByText("Mocked reply 1.")).toBeVisible()
      expect(errors).toEqual([])
    })

    test(`C5: a keyboard visitor uses the composer and quick questions (${viewport.width}px)`, async ({ page }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)
      await page.emulateMedia({ reducedMotion: "reduce" })
      await page.goto("/chat")
      await settle(page)

      const chips = [
        ["About Me", "profile"],
        ["Skills", "skills"],
        ["Fun Facts", "fun"],
        ["Contact", "contact"],
      ] as const
      for (const [name, section] of chips) {
        if (!config.sections[section]) continue
        await reach(page, page.getByRole("button", { name, exact: true }), `${name} quick question`)
      }

      const hide = page.getByRole("button", { name: "Hide quick questions" })
      await reach(page, hide, "Hide quick questions")
      await page.keyboard.press("Enter")
      const show = page.getByRole("button", { name: "Show quick questions" })
      await reach(page, show, "Show quick questions")
      await page.keyboard.press("Space")
      await expect(hide).toBeVisible()

      await tabTo(page, composerInput(page), "composer")
      await expectFocusVisible(page, composerInput(page), "composer")
      await page.keyboard.type("Hello there")
      const send = page.getByRole("button", { name: "Send message" })
      await reach(page, send, "Send message")
      await page.keyboard.press("Enter")
      await expect(page.getByText("Mocked reply 1.")).toBeVisible()
      await expectNoSideways(page)
      await page.screenshot({ path: `${SHOTS}/keyboard-composer-${viewport.width}.png` })
      expect(errors).toEqual([])
    })

    test(`C5: a keyboard visitor uses the contact and internship cards (${viewport.width}px)`, async ({ page }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)
      await recordOpens(page)
      await page.emulateMedia({ reducedMotion: "reduce" })
      await page.goto("/chat")
      await settle(page)
      let opened = 0

      if (config.sections.contact) {
        await askByKeyboard(page, "Show me your contact details")
        const contact = page.getByTestId("contact-card")
        await expect(page.getByText("Mocked reply 1.")).toBeVisible()
        await settle(page)
        const actions = contact.getByRole("link").or(contact.getByRole("button"))
        const wanted = 1 + Object.keys(content.profile.links).length
        await expect(actions, "email and every social link are real controls").toHaveCount(wanted)
        for (let i = 0; i < wanted; i++) {
          await reach(page, actions.nth(i), `contact action ${i + 1}`)
          await page.keyboard.press("Enter")
          await expect.poll(() => openedCount(page), { message: `contact action ${i + 1} opens` }).toBe(++opened)
        }
        await expectNoSideways(page)
        await page.screenshot({ path: `${SHOTS}/keyboard-contact-${viewport.width}.png` })
      }

      if (config.sections.internship) {
        await page.goto("/chat")
        await settle(page)
        await askByKeyboard(page, "Are you available for internships?")
        const card = page.getByTestId("internship-card")
        await expect(card).toBeVisible()
        await expect(page.getByText(/^Mocked reply \d+\.$/)).toBeVisible()
        await settle(page)
        const contactMe = card.getByRole("button", { name: "Contact me" }).or(card.getByRole("link", { name: "Contact me" }))
        await reach(page, contactMe, "Contact me")
        await page.keyboard.press("Enter")
        await expect.poll(() => openedCount(page)).toBe(1)
        const seeMore = card.getByRole("link", { name: "See more" })
        await reach(page, seeMore, "See more")
        await page.screenshot({ path: `${SHOTS}/keyboard-internship-${viewport.width}.png` })
        await page.keyboard.press("Enter")
        await expect(page).toHaveURL(/\/chat\?query=/)
      }
      expect(errors).toEqual([])
    })

    test(`C5: a keyboard visitor downloads the resume and views a photo (${viewport.width}px)`, async ({ page }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)
      await page.emulateMedia({ reducedMotion: "reduce" })

      if (config.sections.resume) {
        await page.goto("/chat")
        await settle(page)
        await askByKeyboard(page, "Can I see your resume?")
        const card = page.getByTestId("resume-card")
        await expect(card).toBeVisible()
        await expect(page.getByText(/^Mocked reply \d+\.$/)).toBeVisible()
        await settle(page)
        const button = card.getByRole("button", { name: "Download resume" })
        await reach(page, button, "Download resume")
        for (const key of ["Enter", "Space"]) {
          const download = page.waitForEvent("download", { timeout: 10_000 })
          await page.keyboard.press(key)
          await download
        }
        await page.screenshot({ path: `${SHOTS}/keyboard-resume-${viewport.width}.png` })
      }

      if (config.sections.fun && content.fun.photos.length > 0) {
        await page.goto("/chat")
        await settle(page)
        await askByKeyboard(page, "Show me your adventure photos")
        const card = page.getByTestId("adventure-card")
        await expect(card).toBeVisible()
        await expect(page.getByText(/^Mocked reply \d+\.$/)).toBeVisible()
        await settle(page)
        const photo = card.getByRole("button").first()
        await reach(page, photo, "first photo")
        await page.keyboard.press("Enter")
        const close = page.getByRole("button", { name: "Close photo" })
        await reach(page, close, "Close photo")
        await expectNoSideways(page)
        await page.screenshot({ path: `${SHOTS}/keyboard-photo-${viewport.width}.png` })
        await page.keyboard.press("Enter")
        await expect(close).toBeHidden()
        await askByKeyboard(page, "Thanks")
        await expect(page.getByText("Thanks", { exact: true })).toBeVisible()
      }
      expect(errors).toEqual([])
    })
  })
}

// ---------- C2: the suite the issue asks for really guards the three pages ----------

// Sits in front of the test server. It notes which pages were visited at which width and, on the
// chosen page, adds a button with no name, which axe rates critical.
async function startProxy(target: URL) {
  const state = { poison: "", visits: new Set<string>() }
  const script = () => `<script>setInterval(() => {
    const path = location.pathname
    const page = path === "/" || path === "/chat" ? path : "404"
    fetch("/__seen?page=" + encodeURIComponent(page) + "&width=" + innerWidth)
    let bad = document.getElementById("eval-57-bad")
    if (page === ${JSON.stringify(state.poison)} && !bad) {
      bad = document.createElement("button")
      bad.id = "eval-57-bad"
      bad.style.cssText = "position:fixed;left:0;bottom:0;width:4px;height:4px;z-index:2147483647"
      document.body.appendChild(bad)
    } else if (page !== ${JSON.stringify(state.poison)} && bad) bad.remove()
  }, 50)</script>`

  const server = createServer((incoming, outgoing) => {
    const url = new URL(incoming.url ?? "/", "http://proxy")
    if (url.pathname === "/__seen") {
      state.visits.add(`${url.searchParams.get("page")} ${url.searchParams.get("width")}`)
      return outgoing.writeHead(204).end()
    }
    if (url.pathname === "/api/chat") {
      return outgoing.writeHead(200, { "content-type": "application/json" }).end('{"response":"Mocked reply."}')
    }
    const forward = httpRequest(
      {
        host: target.hostname,
        port: target.port,
        path: incoming.url,
        method: incoming.method,
        headers: { ...incoming.headers, "accept-encoding": "identity" },
      },
      (answer) => {
        if (!String(answer.headers["content-type"]).includes("text/html")) {
          outgoing.writeHead(answer.statusCode ?? 502, answer.headers)
          answer.pipe(outgoing)
          return
        }
        const chunks: Buffer[] = []
        answer.on("data", (chunk: Buffer) => chunks.push(chunk))
        answer.on("end", () => {
          const headers = { ...answer.headers }
          delete headers["content-security-policy"]
          delete headers["content-length"]
          delete headers["transfer-encoding"]
          outgoing.writeHead(answer.statusCode ?? 502, headers).end(Buffer.concat(chunks).toString() + script())
        })
      },
    )
    forward.on("error", () => outgoing.writeHead(502).end())
    incoming.pipe(forward)
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const url = `http://localhost:${(server.address() as AddressInfo).port}`
  return { url, state, close: () => (server.closeAllConnections(), server.close()) }
}

// Runs e2e/a11y.spec.ts, unchanged, against the given address
async function runA11ySuite(baseURL: string) {
  const dir = mkdtempSync(join(tmpdir(), "eval57-"))
  const report = join(dir, "report.json")
  const settings = {
    testDir: join(__dirname),
    testMatch: "a11y.spec.ts",
    timeout: 90_000,
    workers: 1,
    retries: 0,
    outputDir: join(dir, "output"),
    reporter: [["json", { outputFile: report }]],
    use: { baseURL },
  }
  writeFileSync(join(dir, "playwright.config.js"), `module.exports = ${JSON.stringify(settings)}`)
  const env = { ...process.env }
  for (const key of Object.keys(env)) {
    if (/^(PW_|TEST_|PLAYWRIGHT_(?!BROWSERS))/.test(key)) delete env[key]
  }
  try {
    let log = ""
    await new Promise<void>((resolve, reject) => {
      const cli = join(__dirname, "..", "node_modules", "@playwright", "test", "cli.js")
      const child = spawn(process.execPath, [cli, "test", "--config", join(dir, "playwright.config.js")], {
        cwd: join(__dirname, ".."),
        env,
        timeout: 420_000,
      })
      child.stdout.on("data", (data) => (log += data))
      child.stderr.on("data", (data) => (log += data))
      child.on("error", reject)
      child.on("close", () => resolve())
    })
    expect(existsSync(report), log).toBe(true)
    const text = readFileSync(report, "utf8")
    const { stats } = JSON.parse(text) as { stats: { expected: number; unexpected: number; skipped: number } }
    return { ...stats, text }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test("C2: e2e/a11y.spec.ts visits all three pages at both widths and fails on a critical violation on any one", async ({
  baseURL,
}) => {
  expect(existsSync(join(__dirname, "a11y.spec.ts")), "e2e/a11y.spec.ts exists").toBe(true)
  test.setTimeout(1_800_000)
  const proxy = await startProxy(new URL(baseURL!))
  try {
    const clean = await runA11ySuite(proxy.url)
    expect(clean.unexpected, "passes on the untouched site").toBe(0)
    expect(clean.skipped).toBe(0)
    expect(clean.expected).toBeGreaterThan(0)
    for (const width of [1280, 375]) {
      for (const page of ["/", "/chat", "404"]) {
        expect([...proxy.state.visits], `visits ${page} at ${width}px`).toContain(`${page} ${width}`)
      }
    }

    for (const page of ["/", "/chat", "404"]) {
      proxy.state.poison = page
      const broken = await runA11ySuite(proxy.url)
      expect(broken.unexpected, `fails when ${page} has a nameless button`).toBeGreaterThan(0)
      expect(broken.text, `names the violation on ${page}`).toContain("button-name")
    }
  } finally {
    proxy.close()
  }
})
