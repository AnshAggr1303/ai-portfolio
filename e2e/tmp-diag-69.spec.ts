import { test, type Page } from "@playwright/test"
import { content } from "../generated/content"

// TEMPORARY: logs why two #69 checks fail on Linux CI only. Delete once the cause is known.

const log = (label: string, data: unknown) => console.log(`DIAG ${label} ${JSON.stringify(data)}`)

async function visitProjects(page: Page) {
  await page.context().addCookies([{ name: "theme", value: "light", url: "http://localhost:3100" }])
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
  await page.goto("/")
  await page.getByRole("button", { name: "Projects", exact: true }).click()
  await page.getByText("Mocked reply.").waitFor()
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(1, 1)
}

// What the contrast helper of the suite does between steps: a screenshot, then another tab and back
async function otherTab(page: Page) {
  await page.screenshot({ animations: "disabled" })
  const lab = await page.context().newPage()
  await lab.close()
  await page.bringToFront()
}

for (const width of [1280, 375]) {
  for (const tabs of [true, false]) {
    test(`diag C4 images at ${width}, other tabs ${tabs}`, async ({ page }) => {
      test.setTimeout(180_000)
      await page.setViewportSize({ width, height: width > 500 ? 800 : 812 })
      const start = Date.now()
      const at = () => Date.now() - start
      const images = (url: string) => url.includes("/_next/image")
      page.on("request", (r) => images(r.url()) && log("request", { at: at(), url: r.url() }))
      page.on("response", (r) => images(r.url()) && log("response", { at: at(), url: r.url(), status: r.status() }))
      page.on("requestfinished", (r) => images(r.url()) && log("finished", { at: at(), url: r.url() }))
      page.on("requestfailed", (r) => images(r.url()) && log("failed", { at: at(), url: r.url(), why: r.failure() }))

      await visitProjects(page)
      const project = content.projects.find((p) => p.title === "Study Buddy")!
      await page.getByRole("button", { name: `Open ${project.title}`, exact: true }).click()
      const sheet = page.getByRole("dialog", { name: project.title })
      await sheet.getByRole("button", { name: "Close" }).waitFor()
      if (tabs) for (let i = 0; i < 6; i++) await otherTab(page)
      await sheet.getByRole("link", { name: "GitHub" }).scrollIntoViewIfNeeded()

      for (const image of project.media.images) {
        const picture = sheet.getByRole("img", { name: image.alt, exact: true })
        await picture.scrollIntoViewIfNeeded()
        const from = Date.now()
        const state = () =>
          picture.evaluate((img: HTMLImageElement) => {
            const box = img.getBoundingClientRect()
            return {
              complete: img.complete,
              naturalWidth: img.naturalWidth,
              currentSrc: img.currentSrc,
              loading: img.getAttribute("loading"),
              top: box.top,
              bottom: box.bottom,
              viewport: window.innerHeight,
              visibility: document.visibilityState,
            }
          })
        log("image-first", { width, tabs, src: image.src, at: at(), ...(await state()) })
        let now = await state()
        let atFive: typeof now | undefined
        while (!(now.complete && now.naturalWidth > 0) && Date.now() - from < 30_000) {
          await page.waitForTimeout(100)
          now = await state()
          if (!atFive && Date.now() - from >= 5000) atFive = now
        }
        if (atFive) log("image-at-5s", { width, tabs, src: image.src, ...atFive })
        log("image-end", { width, tabs, src: image.src, took: Date.now() - from, ...now })
      }
    })
  }
}

async function swipe(page: Page, x: number, y: number) {
  const session = await page.context().newCDPSession(page)
  await session.send("Input.synthesizeScrollGesture", { x, y, xDistance: -220, gestureSourceType: "touch" })
  await session.detach()
}

test.describe("diag swipe", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

  for (const variant of ["as shipped", "no snap"]) {
    test(`diag C3 swipe, ${variant}`, async ({ page }) => {
      await visitProjects(page)
      const row = page.getByTestId("project-row")
      await row.scrollIntoViewIfNeeded()
      if (variant === "no snap") await row.evaluate((el) => (el.style.scrollSnapType = "none"))

      const box = (await page.getByRole("button", { name: /^Open / }).first().boundingBox())!
      const x = Math.round(Math.min(375 - 30, box.x + box.width - 20))
      const y = Math.round(box.y + box.height / 2)
      const before = await page.evaluate(
        ({ x, y }) => {
          const row = document.querySelector<HTMLElement>('[data-testid="project-row"]')!
          const hit = document.elementFromPoint(x, y)
          const events: string[] = []
          ;(window as unknown as { diag: string[] }).diag = events
          for (const type of ["pointerdown", "pointercancel", "touchstart", "touchend", "scroll"]) {
            document.addEventListener(
              type,
              (e) => {
                const target = e.target as HTMLElement
                events.push(`${type}:${target.dataset?.testid ?? target.tagName}:${Math.round(row.scrollLeft)}`)
              },
              { capture: true, passive: true },
            )
          }
          return {
            hit: hit && `${hit.tagName} ${hit.getAttribute("class")}`,
            inRow: !!hit && row.contains(hit),
            hitBox: hit?.getBoundingClientRect().toJSON(),
            rowBox: row.getBoundingClientRect().toJSON(),
            viewport: [window.innerWidth, window.innerHeight],
            scrollWidth: row.scrollWidth,
            clientWidth: row.clientWidth,
            scrollLeft: row.scrollLeft,
          }
        },
        { x, y },
      )
      log("swipe-before", { variant, x, y, card: box, ...before })
      await swipe(page, x, y)
      for (const wait of [0, 500, 2000]) {
        await page.waitForTimeout(wait)
        log("swipe-after", { variant, wait, scrollLeft: await row.evaluate((el) => el.scrollLeft) })
      }
      log("swipe-events", { variant, events: await page.evaluate(() => (window as unknown as { diag: string[] }).diag) })
    })
  }

  // Control: can this gesture scroll anything at all here?
  test("diag swipe on a plain div", async ({ page }) => {
    await page.setContent(
      '<meta name="viewport" content="width=device-width"><body style="margin:0">' +
        '<div id="d" style="overflow-x:auto;width:343px;height:400px"><div style="width:1200px;height:400px"></div></div>',
    )
    for (const attempt of [1, 2]) {
      await swipe(page, 265, 200)
      await page.waitForTimeout(1000)
      log("plain-div", { attempt, scrollLeft: await page.locator("#d").evaluate((el) => el.scrollLeft) })
    }
  })
})
