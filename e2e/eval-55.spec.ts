import { expect, test, type Page } from "@playwright/test"
import { execSync, spawn, type ChildProcess } from "node:child_process"
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { createServer, type AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { parseEnv } from "node:util"

// Visitor journeys for #55: someone follows the docs (`cp .env.example .env.local`), fills nothing
// in, and opens the site. The server playwright.config.ts starts has a placeholder key, so these
// tests run a second `next start` on the same build with the copied, empty values instead.

const ROOT = resolve(__dirname, "..")
const COMMAND = "cp .env.example .env.local"
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]

// Runs the documented command in an empty directory, so no real env file is ever touched
function followTheDocs(): Record<string, string> {
  expect(existsSync(join(ROOT, ".env.example")), ".env.example exists at the repo root").toBe(true)
  const dir = mkdtempSync(join(tmpdir(), "eval-55-"))
  try {
    copyFileSync(join(ROOT, ".env.example"), join(dir, ".env.example"))
    execSync(COMMAND, { cwd: dir })
    return parseEnv(readFileSync(join(dir, ".env.local"), "utf8")) as Record<string, string>
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const freePort = () =>
  new Promise<number>((done) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => done(port))
    })
  })

async function startSite(values: Record<string, string>) {
  const env: NodeJS.ProcessEnv = { ...process.env }
  // Blank first: a key from the shell or a local env file must not leak into the "no key" run
  for (let n = 1; n <= 6; n++) env[`GEMINI_API_KEY_${n}`] = ""
  Object.assign(env, values)
  // As with a real .env.local, Next chooses NODE_ENV itself
  delete (env as Record<string, string | undefined>).NODE_ENV

  const port = await freePort()
  const server = spawn(process.execPath, [join(ROOT, "node_modules/next/dist/bin/next"), "start", "-p", `${port}`], {
    cwd: ROOT,
    env,
    stdio: "ignore",
  })
  const url = `http://localhost:${port}`
  await expect
    .poll(() => fetch(url).then((r) => r.status, () => 0), { timeout: 20_000, message: "site starts" })
    .toBe(200)
  return { server, url }
}

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${message.text()} ${message.location().url}`)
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

for (const doc of ["README.md", "docs/make-your-own.md"]) {
  test(`C4: a newcomer finds the copy command in ${doc}`, () => {
    expect(readFileSync(join(ROOT, doc), "utf8")).toContain(COMMAND)
  })
}

test("C4: the documented command gives a new owner an empty .env.local to fill in", () => {
  const values = followTheDocs()
  for (let n = 1; n <= 6; n++) expect(values).toHaveProperty(`GEMINI_API_KEY_${n}`, "")
})

test.describe("with the copied file left empty", () => {
  let server: ChildProcess | undefined
  let site = ""

  test.beforeAll(async () => {
    if (!existsSync(join(ROOT, ".env.example"))) return // each test reports the missing file
    ;({ server, url: site } = await startSite(followTheDocs()))
  })
  test.afterAll(() => {
    server?.kill()
  })

  for (const viewport of VIEWPORTS) {
    test.describe(`at ${viewport.width}px`, () => {
      test.use({ viewport })

      test(`C6: a visitor asks from the landing page and keeps chatting (${viewport.width}px)`, async ({ page }) => {
        test.slow()
        expect(site, ".env.example exists, so the site could be started from its copy").not.toBe("")
        const errors = watchErrors(page)

        const landing = await page.goto(`${site}/`)
        expect(landing?.status()).toBe(200)
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
        await expectNoSideways(page)

        await page.getByPlaceholder("Ask me anything…").fill("Who are you?")
        const followUp = page.waitForResponse((r) => r.url().endsWith("/api/chat"))
        await page.getByRole("button", { name: "Submit question" }).click()
        await expect(page).toHaveURL(/\/chat\?query=/)
        await expect(page.getByTestId("profile-card").getByRole("heading", { level: 1 })).toBeVisible()
        // The card's written follow-up comes next; typing before it lands would be ignored
        expect((await followUp).status()).toBe(200)
        await expect(page.getByLabel("Loading")).toHaveCount(0)

        // An open question gets the no-key notice from the real route, not an error
        const input = page.getByPlaceholder("Ask me anything")
        await input.click()
        await input.fill("Tell me something")
        const reply = page.waitForResponse(
          (r) => r.url().endsWith("/api/chat") && !!r.request().postData()?.includes("Tell me something"),
        )
        await page.getByRole("button", { name: "Send message" }).click()
        expect((await reply).status()).toBe(200)
        await expect(page.getByText("This is a demo for now.")).toBeVisible()
        await expect(input).toHaveValue("")
        await expect(page.getByTestId("composer")).toBeInViewport({ ratio: 1 })
        await expectNoSideways(page)

        await page.screenshot({ path: `test-results/eval-55/landing-to-chat-${viewport.width}.png` })
        expect(errors).toEqual([])
      })

      test(`C6: a visitor opens /chat directly and uses a card button (${viewport.width}px)`, async ({ page }) => {
        test.slow()
        expect(site, ".env.example exists, so the site could be started from its copy").not.toBe("")
        const errors = watchErrors(page)

        const chat = await page.goto(`${site}/chat`)
        expect(chat?.status()).toBe(200)
        await page.getByRole("button", { name: "About Me" }).click()
        await expect(page.getByTestId("profile-card")).toBeVisible()

        // Nothing is left covering the composer: it takes focus and accepts typing
        const input = page.getByPlaceholder("Ask me anything")
        await input.click()
        await expect(input).toBeFocused()
        await input.fill("Still here?")
        await expect(input).toHaveValue("Still here?")
        await expectNoSideways(page)

        await page.screenshot({ path: `test-results/eval-55/chat-card-${viewport.width}.png` })
        expect(errors).toEqual([])
      })
    })
  }
})
