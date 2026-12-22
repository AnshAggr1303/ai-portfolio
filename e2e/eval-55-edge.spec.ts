// Edge evals for issue #55: the site run with a copy of .env.example, its values still empty.
// The shared web server has a placeholder key, so a second one is started on the same build.
import { expect, test, type Page } from "@playwright/test"
import { spawn, type ChildProcess } from "node:child_process"
import { readFileSync } from "node:fs"
import { createServer } from "node:net"
import { join } from "node:path"
import { parseEnv } from "node:util"

const ROOT = join(__dirname, "..")
let server: ChildProcess | undefined
let base = ""

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer().on("error", reject)
    probe.listen(0, () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })

test.beforeAll(async () => {
  const env: NodeJS.ProcessEnv = { ...process.env }
  for (const name of Object.keys(env)) if (name.startsWith("GEMINI_")) delete env[name]
  // Already-set variables win over env files, so this is the example's values and no others
  Object.assign(env, parseEnv(readFileSync(join(ROOT, ".env.example"), "utf8")))

  const port = await freePort()
  base = `http://localhost:${port}`
  server = spawn(process.execPath, [join("node_modules", "next", "dist", "bin", "next"), "start", "-p", `${port}`], {
    cwd: ROOT,
    env,
    stdio: "ignore",
  })
  await expect
    .poll(() => fetch(base).then((r) => r.status, () => 0), { timeout: 20_000 })
    .toBe(200)
})

test.afterAll(() => {
  server?.kill()
})

const composer = (page: Page) => page.getByPlaceholder("Ask me anything")
const demoReply = (page: Page) => page.getByText(/this is a demo/i)
const scrollsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)

function pageErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  return errors
}

for (const width of [375, 1280]) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 812 } })

    test(`C6: / and /chat load with no key at ${width}px`, async ({ page }) => {
      const errors = pageErrors(page)
      for (const path of ["/", "/chat"]) {
        const response = await page.goto(base + path)
        expect(response?.status(), path).toBe(200)
        await expect(composer(page), path).toBeVisible()
        expect(await scrollsSideways(page), path).toBe(false)
      }
      expect(errors).toEqual([])
    })

    test(`C6: a question typed on / gets the demo answer at ${width}px`, async ({ page }) => {
      const errors = pageErrors(page)
      await page.goto(base)
      await composer(page).fill("zebra quantum marmalade 🚀")
      await composer(page).press("Enter")
      await expect(page).toHaveURL(/\/chat\?query=/)
      await expect(demoReply(page).first()).toBeVisible({ timeout: 15_000 })
      expect(await scrollsSideways(page)).toBe(false)
      expect(errors).toEqual([])
    })
  })
}

test.describe("on a 375px phone without WebGL or motion", () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test("C6: with no key, /chat still answers by keyboard and survives a reload", async ({ page }) => {
    const errors = pageErrors(page)
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
        return type.startsWith("webgl") ? null : (original as Function).call(this, type, ...rest)
      } as typeof original
    })
    await page.emulateMedia({ reducedMotion: "reduce" })
    for (const round of [1, 2]) {
      if (round === 1) await page.goto(`${base}/chat`)
      else await page.reload()
      await composer(page).fill("zebra quantum marmalade")
      const answered = page.waitForResponse("**/api/chat")
      await composer(page).press("Enter")
      expect((await answered).status()).toBe(200)
      await expect(demoReply(page).first()).toBeVisible()
    }
    expect(errors).toEqual([])
  })
})
