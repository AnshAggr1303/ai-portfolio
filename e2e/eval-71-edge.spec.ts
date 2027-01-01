import { expect, test, type Page } from "@playwright/test"
import { content } from "../generated/content"

// Edge cases for issue #71: the card art under bad conditions. The chat API is always mocked.

type WithArt = { title: string; art?: { dark: string; light: string } }
const projects = content.projects as WithArt[]
const names = projects.map((p) => `Open ${p.title}`)

const cards = (page: Page) => page.getByRole("button", { name: /^Open / })
const card = (page: Page, title: string) => page.getByRole("button", { name: `Open ${title}`, exact: true })
const art = (page: Page) => page.getByTestId("project-art")

async function showProjects(page: Page) {
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
  await page.goto(`/chat?query=${encodeURIComponent("What are your projects?")}`)
  await expect(cards(page)).toHaveCount(projects.length)
}

// One decorative image per card, with the project's own dark file
async function expectArt(page: Page) {
  expect(projects.filter((p) => p.art).length, "no project in the content has art").toBeGreaterThan(0)
  for (const project of projects) {
    const images = card(page, project.title).getByTestId("project-art")
    await expect(images).toHaveCount(project.art ? 1 : 0)
    if (!project.art) continue
    await expect(images).toHaveAttribute("src", project.art.dark)
    await expect(images).toHaveAttribute("alt", "")
  }
}

const loaded = (page: Page) =>
  art(page).evaluateAll((all) => all.map((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0))

async function expectOpensAndCloses(page: Page, title: string, open: () => Promise<void>) {
  await open()
  const sheet = page.getByRole("dialog", { name: title })
  await expect(sheet).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(sheet).toHaveCount(0)
}

const noWebGL2 = (page: Page) =>
  page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === "webgl2" ? null : Reflect.apply(getContext, this, [type, ...rest])
    } as typeof getContext
  })

test("C6: the art adds nothing to any card's name and is not announced as an image", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await showProjects(page)
  await expectArt(page)
  expect(await cards(page).evaluateAll((all) => all.map((el) => el.getAttribute("aria-label")))).toEqual(names)
  for (const project of projects) {
    await expect(card(page, project.title)).toHaveAccessibleName(`Open ${project.title}`)
    await expect(card(page, project.title).getByRole("img")).toHaveCount(0)
  }
})

test("C6: filtering back and forth and reloading never doubles or loses the art", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await showProjects(page)
  for (const tab of ["AI", "Data", "SaaS", "All", "AI", "All"]) {
    await page.getByRole("button", { name: tab, exact: true }).click()
  }
  await expect(cards(page)).toHaveCount(projects.length)
  await expectArt(page)

  await page.reload()
  await expect(cards(page)).toHaveCount(projects.length)
  await expectArt(page)
})

test("C7: at 375px on glass the art stays inside a 224x320 card, loads, and a tap on it opens", async ({ page }) => {
  test.slow()
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.setViewportSize({ width: 375, height: 800 })
  await showProjects(page)
  await expect(page.locator(".tactile-credit-card")).toHaveCount(projects.length)
  await expectArt(page)

  for (const project of projects) {
    const one = card(page, project.title)
    await one.scrollIntoViewIfNeeded()
    // Layout sizes, which a tilt or scale in progress does not change
    const size = await one.evaluate((el) => [(el as HTMLElement).offsetWidth, (el as HTMLElement).offsetHeight])
    expect(size, project.title).toEqual([224, 320])
    const spill = await one.evaluate((el) => {
      const img = el.querySelector<HTMLElement>('[data-testid="project-art"]')
      return img ? [img.offsetWidth - (el as HTMLElement).offsetWidth, img.offsetHeight - (el as HTMLElement).offsetHeight] : [0, 0]
    })
    expect(Math.max(...spill), `${project.title}: art is larger than its card`).toBeLessThanOrEqual(1)
  }
  await expect.poll(async () => (await loaded(page)).every(Boolean)).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)

  const first = card(page, projects[0].title)
  await first.scrollIntoViewIfNeeded()
  // The middle of the card is where the logo sits
  await expectOpensAndCloses(page, projects[0].title, () => first.click())
  expect(errors).toEqual([])
})

test("C7: without WebGL2 the CSS cards show loaded art and open on a click on it", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await noWebGL2(page)
  await showProjects(page)
  await expect(cards(page).locator("[data-glass=fallback]")).toHaveCount(projects.length)
  await expectArt(page)
  await expect.poll(async () => (await loaded(page)).every(Boolean)).toBe(true)
  await expectOpensAndCloses(page, projects[0].title, () => card(page, projects[0].title).click())
  expect(errors).toEqual([])
})

test("C7: art that fails to load leaves every card named, readable and openable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  const paths = new Set(projects.flatMap((p) => (p.art ? [p.art.dark, p.art.light] : [])))
  let aborted = 0
  await page.route(
    (url) => paths.has(decodeURIComponent(url.pathname)),
    (route) => {
      aborted++
      return route.abort()
    },
  )
  await showProjects(page)
  await expectArt(page)
  await expect.poll(() => aborted).toBeGreaterThan(0)
  for (const project of content.projects) {
    const one = card(page, project.title)
    await expect(one).toHaveAccessibleName(`Open ${project.title}`)
    await expect(one.getByText(project.title, { exact: true })).toBeVisible()
    await expect(one.getByText(project.year, { exact: true })).toBeVisible()
  }
  await expectOpensAndCloses(page, projects[0].title, () => card(page, projects[0].title).click())
})

test("C7: a card opens while its art is still on a slow network", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  const paths = new Set(projects.flatMap((p) => (p.art ? [p.art.dark] : [])))
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route(
    (url) => paths.has(decodeURIComponent(url.pathname)),
    async (route) => {
      await held
      await route.continue()
    },
  )
  // The page's load event waits for images, so it cannot be waited for while they are held
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
  await page.goto(`/chat?query=${encodeURIComponent("What are your projects?")}`, { waitUntil: "domcontentloaded" })
  await expect(cards(page)).toHaveCount(projects.length)
  await expectArt(page)
  await expectOpensAndCloses(page, projects[0].title, () => card(page, projects[0].title).click())
  release()
  await expect.poll(async () => (await loaded(page)).every(Boolean)).toBe(true)
})

test("C7: keyboard only, Enter and Space open a card with art and focus comes back", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await showProjects(page)
  await expectArt(page)
  const first = card(page, projects[0].title)
  // The art must not add a tab stop of its own
  await expect(first.locator("a, button, input, [tabindex]")).toHaveCount(0)
  await first.focus()
  for (const key of ["Enter", " "]) {
    await expectOpensAndCloses(page, projects[0].title, () => page.keyboard.press(key))
    await expect(first).toBeFocused()
  }
  if (projects.length > 1) {
    await page.keyboard.press("Tab")
    await expect(card(page, projects[1].title)).toBeFocused()
  }
})

test("C7: double clicks and quick repeats on the art open one sheet at a time", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await showProjects(page)
  await expectArt(page)
  const first = card(page, projects[0].title)
  await first.dblclick()
  // The second click may land outside the sheet and close it; what it may not do is open a second
  expect(await page.getByRole("dialog").count()).toBeLessThanOrEqual(1)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  for (let i = 0; i < 4; i++) await expectOpensAndCloses(page, projects[0].title, () => first.click())
})
