import { expect, test, type Page } from "@playwright/test"
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process"
import {
  appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync,
} from "node:fs"
import { createServer } from "node:net"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

// Visitor journeys for #56: what someone sees on the site a stranger gets after `npm run setup`.
// The server from playwright.config.ts shows the demo, so this file builds its own: a temporary
// copy of the tracked files, set up with the wizard, served on a free port. The real repo is
// never set up or changed.

const ROOT = join(__dirname, "..")
const NEXT = join("node_modules", "next", "dist", "bin", "next")

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]

// Titles come from examples/starter-content, which this issue leaves unchanged
const starterProjects = readdirSync(join(ROOT, "examples", "starter-content", "content", "projects"))
  .filter((name) => name.endsWith(".md"))
  .map((name) =>
    /^title:\s*(.+)$/m
      .exec(readFileSync(join(ROOT, "examples", "starter-content", "content", "projects", name), "utf8"))![1]
      .trim(),
  )

let dir = ""
let site = ""
let server: ChildProcess | undefined

function cleanEnv() {
  const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" } as NodeJS.ProcessEnv
  for (const key of Object.keys(env)) if (key.startsWith("GEMINI_")) delete env[key]
  return env
}

function run(args: string[], input?: string) {
  const result = spawnSync(process.execPath, args, {
    cwd: dir, env: cleanEnv(), input, encoding: "utf8", timeout: 240_000,
  })
  if (result.status !== 0) throw new Error(`${args.join(" ")}\n${result.stdout}\n${result.stderr}`)
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer().on("error", reject)
    probe.listen(0, () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })

test.beforeAll(async () => {
  test.setTimeout(400_000)
  dir = mkdtempSync(join(tmpdir(), "eval56-e2e-"))

  const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: ROOT, encoding: "utf8",
  }).split("\0")
  for (const file of files) {
    // No env files, and no tests: the served site does not need them
    if (!file || /(^|\/)\.env/.test(file) || /^(tests|e2e|evals)\//.test(file)) continue
    if (!existsSync(join(ROOT, file))) continue
    mkdirSync(dirname(join(dir, file)), { recursive: true })
    cpSync(join(ROOT, file), join(dir, file))
  }
  symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"))

  // Replace content, name, role, email, GitHub, LinkedIn, Website, key, then Enter for the tooling
  run([join("scripts", "setup.mjs")], ["y", "Sam Sample", "Developer", "", "github.com/sam", "", "", "placeholder-key", ""].join("\n") + "\n")
  // A fresh deploy has no key file; removed unread
  rmSync(join(dir, ".env.local"), { force: true })

  run([join("scripts", "generate-content.mjs")])
  // Only in the copy: webpack accepts the linked node_modules, and no build cache saves disk
  appendFileSync(join(dir, "next.config.js"), "\nmodule.exports.webpack = (c) => ({ ...c, cache: false })\n")
  run([NEXT, "build", "--webpack"])

  const port = await freePort()
  site = `http://localhost:${port}`
  server = spawn(process.execPath, [NEXT, "start", "-p", String(port)], { cwd: dir, env: cleanEnv(), stdio: "ignore" })
  await expect
    .poll(async () => (await fetch(site).then((r) => r.status, () => 0)), { timeout: 60_000 })
    .toBe(200)
})

test.afterAll(() => {
  server?.kill()
  if (dir) rmSync(dir, { recursive: true, force: true })
})

// Numbered replies, so a second answer cannot be mistaken for the first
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
      { timeout: 15_000 },
    )
    .toEqual([])

// Every picture on screen has actually arrived (lazy ones outside the view are scrolled to first)
async function expectPicturesLoaded(page: Page, scope = page.locator("body")) {
  for (const img of await scope.locator("img").all()) {
    if (!(await img.isVisible())) continue
    await img.scrollIntoViewIfNeeded()
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => (el.complete && el.naturalWidth > 0 ? "loaded" : el.src)))
      .toBe("loaded")
  }
}

const expectNoOwner = async (page: Page) =>
  expect(await page.locator("body").innerText()).not.toMatch(/\bansh\b|agrawal/i)

// The composer takes a question and answers it, so nothing is stuck on top of the page
async function expectStillUsable(page: Page) {
  const input = page.getByPlaceholder("Ask me anything")
  await input.click()
  await input.fill("Tell me something")
  await page.getByRole("button", { name: "Send message" }).click()
  await expect(page.getByText("Tell me something")).toBeVisible()
  await expect(input).toHaveValue("")
  await expect(page.getByTestId("composer")).toBeInViewport({ ratio: 1 })
}

for (const viewport of VIEWPORTS) {
  test.describe(`at ${viewport.width}px`, () => {
    test.use({ viewport })

    test(`C3: a clone's visitor lands, asks who they are and keeps chatting (${viewport.width}px)`, async ({ page }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)

      const landing = await page.goto(`${site}/`)
      expect(landing?.status()).toBe(200)
      await expect(page.getByRole("heading", { level: 2 })).toContainText("Sam")
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      await expect(page.getByAltText("Sam Logo")).toBeVisible()
      await page.waitForLoadState("networkidle")
      await expectPicturesLoaded(page)
      await expectNoSideways(page)
      await expectNoOwner(page)

      await page.getByRole("button", { name: "Me", exact: true }).click()
      await expect(page).toHaveURL(/\/chat\?query=/)
      const card = page.getByTestId("profile-card")
      await expect(card.getByRole("heading", { level: 1 })).toContainText("Sam")
      await expect(page.getByText("Mocked reply 1.")).toBeVisible()
      await expectPicturesLoaded(page, card)
      await expectNoSideways(page)
      await expectNoOwner(page)

      await expectStillUsable(page)
      await expectNoSideways(page)
      await page.screenshot({ path: `test-results/eval-56/me-${viewport.width}.png` })
      expect(errors).toEqual([])
    })

    test(`C3: a clone's visitor browses the sample projects (${viewport.width}px)`, async ({ page }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)

      await page.goto(`${site}/chat`)
      await page.getByRole("button", { name: "Projects", exact: true }).click()
      await expect(page.getByRole("button", { name: /^Open / })).toHaveCount(starterProjects.length)
      await expect(page.getByText("Mocked reply 1.")).toBeVisible()
      await expectNoSideways(page)

      for (const title of starterProjects) {
        const open = page.getByRole("button", { name: `Open ${title}` })
        await open.press("Enter")
        const sheet = page.getByRole("dialog", { name: title })
        await expect(sheet).toBeVisible()
        await page.waitForLoadState("networkidle")
        await expectPicturesLoaded(page, sheet)
        await expectNoSideways(page)
        if (title === starterProjects[0]) {
          await page.screenshot({ path: `test-results/eval-56/project-${viewport.width}.png` })
        }
        await sheet.getByRole("button", { name: "Close" }).click()
        await expect(sheet).toHaveCount(0)
        await expect(open).toBeFocused()
      }

      await expectStillUsable(page)
      expect(errors).toEqual([])
    })

    test(`C3: a clone's visitor opens the resume, photos and contacts (${viewport.width}px)`, async ({ page }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)

      await page.goto(`${site}/chat`)
      await page.getByRole("button", { name: "More", exact: true }).click()
      await page.getByRole("button", { name: "View Resume" }).click()
      const resume = page.getByTestId("resume-card")
      await expect(resume).toContainText("Sam Sample")
      await expect(page.getByRole("dialog", { name: "More options" })).toBeHidden()
      await expectPicturesLoaded(page, resume)
      const download = page.waitForEvent("download")
      await resume.getByRole("button", { name: "Download resume" }).click()
      expect(await (await download).failure()).toBeNull()
      await expectNoSideways(page)

      // The chips may be folded away by now, so the visitor types the question
      await page.getByPlaceholder("Ask me anything").fill("How can I contact you?")
      await page.getByRole("button", { name: "Send message" }).click()
      const contact = page.getByTestId("contact-card")
      await expect(contact).toBeVisible()
      await expectNoSideways(page)

      await page.goto(`${site}/`)
      await page.getByRole("button", { name: "Fun", exact: true }).click()
      const photos = page.getByTestId("adventure-card")
      await expect(photos).toBeVisible()
      await page.waitForLoadState("networkidle")
      await expectPicturesLoaded(page, photos)
      await expectNoSideways(page)
      await expectNoOwner(page)
      await page.screenshot({ path: `test-results/eval-56/fun-${viewport.width}.png` })

      await expectStillUsable(page)
      expect(errors).toEqual([])
    })
  })
}

test("C2: a clone's site does not hand out the demo owner's resume or pictures", async ({ request }) => {
  for (const path of ["/Ansh_Agrawal_CV_P.pdf", "/profile.webp", "/kedarnath.webp", "/brand/logo-white.webp"]) {
    expect((await request.get(`${site}${path}`)).status(), path).toBe(404)
  }
})
