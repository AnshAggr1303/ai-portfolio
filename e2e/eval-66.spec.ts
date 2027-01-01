import AxeBuilder from "@axe-core/playwright"
import { expect, test, type Locator, type Page } from "@playwright/test"
import config from "../portfolio.config"

// Visitor journeys for #66: the theme switch on the landing page and in the chat top bar.
// Nothing here says what the light theme's screens look like; that belongs to #67.

type Theme = "light" | "dark"

const SHOTS = "test-results/eval-66"
const SLOW = { timeout: 15_000 }
const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]
const QUESTION = "Tell me something"
const YEAR = 365 * 24 * 60 * 60

const other = (theme: Theme): Theme => (theme === "dark" ? "light" : "dark")
const labelIn = (theme: Theme) => `Switch to ${other(theme)} theme`

const themeSwitch = (page: Page) => page.getByTestId("theme-switch")
const githubLink = (page: Page) => page.getByRole("link", { name: "GitHub Repo", exact: true })
const landingInput = (page: Page) => page.getByPlaceholder("Ask me anything…")
const composer = (page: Page) => page.getByPlaceholder("Ask me anything", { exact: true })

const mockChat = (page: Page) => {
  let calls = 0
  return page.route("**/api/chat", (route) => route.fulfill({ json: { response: `Mocked reply ${++calls}.` } }))
}

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${message.text()} ${message.location().url}`)
  })
  return errors
}

async function startIn(page: Page, baseURL: string, theme: Theme) {
  await page.context().addCookies([{ name: "theme", value: theme, url: baseURL }])
}

// The label and the attribute are what a visitor (or their screen reader) gets
async function expectTheme(page: Page, theme: Theme) {
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme, SLOW)
  await expect(themeSwitch(page)).toHaveAttribute("aria-label", labelIn(theme), SLOW)
}

// A control that only reacts once React runs tells us a click on the switch will be heard
async function openLanding(page: Page) {
  await page.goto("/")
  await expect(themeSwitch(page)).toBeVisible(SLOW)
  await expect(async () => {
    await landingInput(page).fill("")
    await landingInput(page).fill(QUESTION)
    await expect(page.getByRole("button", { name: "Submit question" })).toBeEnabled({ timeout: 1_000 })
  }).toPass(SLOW)
}

async function openChat(page: Page) {
  await page.goto(`/chat?query=${encodeURIComponent(QUESTION)}`)
  await expect(page.getByText(/Mocked reply \d+\./)).toBeVisible(SLOW)
  await expect(themeSwitch(page)).toBeVisible(SLOW)
}

async function box(locator: Locator) {
  await expect(locator).toBeVisible(SLOW)
  return (await locator.boundingBox())!
}

// Everything that makes the pill look the way it does, with colours painted to bytes
// so that rgb(), oklab() and color() all compare the same way
const look = (page: Page) =>
  themeSwitch(page).evaluate((button) => {
    const paint = (colour: string) => {
      const ctx = document.createElement("canvas").getContext("2d")!
      ctx.fillStyle = colour
      ctx.fillRect(0, 0, 1, 1)
      return Array.from(ctx.getImageData(0, 0, 1, 1).data)
    }
    const knob = button.querySelector<HTMLElement>('[data-testid="theme-switch-knob"]')!
    const pill = getComputedStyle(button)
    const b = button.getBoundingClientRect()
    const k = knob.getBoundingClientRect()
    const edges = (pill.boxShadow.match(/(?:rgba?|oklch|oklab|lab|lch|color)\([^)]*\)/g) ?? []).map(paint)
    if (parseFloat(pill.borderTopWidth) === 1 && pill.borderTopStyle !== "none") edges.push(paint(pill.borderTopColor))
    const layers = [button, ...button.querySelectorAll("*")]
    const blurred = layers.some((el) =>
      [null, "::before", "::after"].some((pseudo) => getComputedStyle(el, pseudo).backdropFilter.includes("blur")),
    )
    return {
      width: b.width,
      height: b.height,
      radius: pill.borderTopLeftRadius,
      background: paint(pill.backgroundColor),
      edges,
      blurred,
      knobBackground: paint(getComputedStyle(knob).backgroundColor),
      // Negative on the sun (left) half, positive on the moon (right) half
      knobSide: Math.sign(k.x + k.width / 2 - (b.x + b.width / 2)),
    }
  })

const near = (actual: number[], expected: number[], slack = 2) =>
  actual.every((value, i) => Math.abs(value - expected[i]) <= slack)

async function expectLook(page: Page, theme: Theme) {
  // The knob slides for 0.45 s, so wait for it to arrive
  await expect.poll(async () => (await look(page)).knobSide, SLOW).toBe(theme === "light" ? -1 : 1)
  const seen = await look(page)
  const size = theme === "light" ? { width: 68, height: 37 } : { width: 64, height: 32 }
  expect(Math.abs(seen.width - size.width), `${theme} width ${seen.width}`).toBeLessThanOrEqual(1)
  expect(Math.abs(seen.height - size.height), `${theme} height ${seen.height}`).toBeLessThanOrEqual(1)
  expect(seen.radius, `${theme} radius`).toBe("10px")
  if (theme === "light") {
    expect(near(seen.background, [243, 244, 246, 255]), `pill ${seen.background}`).toBe(true)
    expect(
      seen.edges.some((edge) => near(edge, [229, 231, 235, 255])),
      `1px #e5e7eb edge, found ${JSON.stringify(seen.edges)}`,
    ).toBe(true)
    expect(near(seen.knobBackground, [255, 255, 255, 255]), `knob ${seen.knobBackground}`).toBe(true)
  } else {
    expect(seen.background[3], "dark pill is see-through").toBeLessThan(128)
    expect(seen.blurred, "dark pill blurs what is behind it").toBe(true)
    expect(seen.knobBackground[3], "dark knob is see-through").toBeLessThan(200)
  }
}

// Left of the GitHub link, on the same row
async function expectBesideGithub(page: Page) {
  await expect(async () => {
    const pill = await box(themeSwitch(page))
    const link = await box(githubLink(page))
    const gap = link.x - (pill.x + pill.width)
    expect(gap, "gap to the GitHub link").toBeGreaterThanOrEqual(7.5)
    expect(gap, "gap to the GitHub link").toBeLessThanOrEqual(16.5)
    expect(Math.abs(pill.y + pill.height / 2 - (link.y + link.height / 2)), "vertical centres").toBeLessThanOrEqual(4)
  }).toPass(SLOW)
}

async function expectTopRight(page: Page) {
  const { width } = page.viewportSize()!
  await expect(async () => {
    const pill = await box(themeSwitch(page))
    expect(pill.y, "top edge").toBeGreaterThanOrEqual(0)
    expect(pill.y, "top edge").toBeLessThanOrEqual(48)
    expect(width - (pill.x + pill.width), "distance from the right").toBeGreaterThanOrEqual(0)
    expect(width - (pill.x + pill.width), "distance from the right").toBeLessThanOrEqual(40)
  }).toPass(SLOW)
}

// Fully on screen, clear of its neighbours, and nothing scrolls sideways
async function expectFits(page: Page, neighbours: Locator[]) {
  await expect(themeSwitch(page)).toBeInViewport({ ratio: 1, ...SLOW })
  await expect(async () => {
    const pill = await box(themeSwitch(page))
    for (const neighbour of neighbours) {
      await expect(neighbour).toBeInViewport({ ratio: 1 })
      const n = await box(neighbour)
      const x = Math.min(pill.x + pill.width, n.x + n.width) - Math.max(pill.x, n.x)
      const y = Math.min(pill.y + pill.height, n.y + n.height) - Math.max(pill.y, n.y)
      expect(x > 0.5 && y > 0.5, `switch overlaps ${neighbour}`).toBe(false)
    }
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow, "sideways scroll").toBeLessThanOrEqual(0)
  }).toPass(SLOW)
}

async function tabToSwitch(page: Page) {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab")
    if (await themeSwitch(page).evaluate((el) => el === document.activeElement)) return
  }
  throw new Error("Tab never reached the theme switch")
}

// What could draw a focus ring: outline, shadow or border on the button, its wrapper or its pseudo-elements
const ring = (page: Page) =>
  themeSwitch(page).evaluate((button) =>
    [button, button.parentElement!]
      .flatMap((el) => [null, "::before", "::after"].map((pseudo) => getComputedStyle(el, pseudo)))
      .map((s) => {
        const outline =
          s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 ? `${s.outlineWidth} ${s.outlineColor}` : ""
        return `${outline}|${s.boxShadow}|${s.borderTopWidth} ${s.borderTopColor}`
      })
      .join(";"),
  )

for (const viewport of VIEWPORTS) {
  const at = `${viewport.width}px`

  test.describe(`at ${at}`, () => {
    test.use({ viewport })

    test(`C1: the switch is a light pill or a dark glass pill with the knob on the matching half (${at})`, async ({
      page,
      baseURL,
    }) => {
      test.slow()
      await startIn(page, baseURL!, "dark")
      await openLanding(page)
      await expectLook(page, "dark")
      await page.screenshot({ path: `${SHOTS}/look-dark-${viewport.width}.png` })

      await themeSwitch(page).click()
      await expectTheme(page, "light")
      await expectLook(page, "light")
      await page.screenshot({ path: `${SHOTS}/look-light-${viewport.width}.png` })
    })

    test(`C2: it sits left of GitHub Repo on the landing page and top right in the chat (${at})`, async ({
      page,
      baseURL,
    }) => {
      test.slow()
      await mockChat(page)
      for (const theme of ["dark", "light"] as const) {
        await startIn(page, baseURL!, theme)
        await page.goto("/")
        await expectBesideGithub(page)
        await openChat(page)
        await expectTopRight(page)
        await page.screenshot({ path: `${SHOTS}/chat-place-${theme}-${viewport.width}.png` })
      }
    })

    test(`C3: a visitor switches theme, keeps their text and messages, and the choice sticks (${at})`, async ({
      page,
      baseURL,
    }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)
      await startIn(page, baseURL!, "dark")
      await openLanding(page)

      await themeSwitch(page).click()
      await expectTheme(page, "light")
      await expect(landingInput(page)).toHaveValue(QUESTION)
      const cookie = (await page.context().cookies()).find(({ name }) => name === "theme")
      expect(cookie?.value).toBe("light")
      const lifetime = cookie!.expires - Date.now() / 1000
      expect(lifetime, "cookie lasts a year").toBeGreaterThan(YEAR - 2 * 86_400)
      expect(lifetime, "cookie lasts a year").toBeLessThan(YEAR + 2 * 86_400)

      // No overlay is left behind: the question can still be sent
      await page.getByRole("button", { name: "Submit question" }).click()
      await expect(page).toHaveURL(/\/chat\?query=/, SLOW)
      await expect(page.getByText("Mocked reply 1.")).toBeVisible(SLOW)
      await expectTheme(page, "light")
      await composer(page).fill("half typed")

      await themeSwitch(page).click()
      await expectTheme(page, "dark")
      await expect(page.getByText(QUESTION, { exact: true })).toBeVisible()
      await expect(page.getByText("Mocked reply 1.")).toBeVisible()
      await expect(composer(page)).toHaveValue("half typed")
      await page.screenshot({ path: `${SHOTS}/journey-chat-${viewport.width}.png` })

      for (const theme of ["light", "dark", "light"] as const) {
        await themeSwitch(page).click()
        await expectTheme(page, theme)
      }
      await page.getByRole("button", { name: "Send message" }).click()
      await expect(page.getByText("half typed", { exact: true })).toBeVisible(SLOW)

      await page.reload()
      await expectTheme(page, "light")
      await page.goto("/")
      await expectTheme(page, "light")

      expect(errors).toEqual([])
    })

    test(`C5: a keyboard visitor tabs to the switch and flips it with Enter and Space (${at})`, async ({
      page,
      baseURL,
    }) => {
      test.slow()
      await mockChat(page)
      await startIn(page, baseURL!, "dark")

      for (const open of [openLanding, openChat]) {
        await open(page)
        const button = themeSwitch(page)
        const start = (await page.locator("html").getAttribute("data-theme")) as Theme
        await expect(page.getByRole("button", { name: labelIn(start), exact: true })).toHaveCount(1)
        await expect(button).toHaveAttribute("type", "button")
        const exposed = await button.evaluate((el) =>
          [...el.querySelectorAll('svg, [data-testid="theme-switch-knob"]')].filter(
            (child) => !child.closest('[aria-hidden="true"]'),
          ).length,
        )
        expect(exposed, "icons and knob hidden from assistive tech").toBe(0)

        const unfocused = await ring(page)
        await tabToSwitch(page)
        await expect.poll(() => ring(page), { message: "visible focus ring", ...SLOW }).not.toBe(unfocused)
        await page.screenshot({ path: `${SHOTS}/focus-${open.name}-${viewport.width}.png` })

        await page.keyboard.press("Enter")
        await expectTheme(page, other(start))
        await expect(button).toBeFocused()
        await page.keyboard.press("Space")
        await expectTheme(page, start)
        await expect(button).toBeFocused()
      }
    })

    test(`C8: both pages work in both themes with no console errors or axe violations on the switch (${at})`, async ({
      page,
      baseURL,
    }) => {
      test.slow()
      const errors = watchErrors(page)
      await mockChat(page)
      for (const theme of ["light", "dark"] as const) {
        await startIn(page, baseURL!, theme)
        for (const open of [openLanding, openChat]) {
          await open(page)
          await expectTheme(page, theme)
          const { violations } = await new AxeBuilder({ page }).include('[data-testid="theme-switch"]').analyze()
          expect(violations.map(({ id }) => id), `${open.name} ${theme}`).toEqual([])
        }
      }
      expect(errors).toEqual([])
    })
  })
}

for (const viewport of [
  { width: 375, height: 812 },
  { width: 320, height: 640 },
]) {
  test.describe(`small screen ${viewport.width}px`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true })

    test(`C7: the switch fits beside the top buttons without overlap or sideways scroll (${viewport.width}px)`, async ({
      page,
      baseURL,
    }) => {
      test.slow()
      await mockChat(page)
      for (const theme of ["dark", "light"] as const) {
        await startIn(page, baseURL!, theme)

        await openLanding(page)
        const neighbours = [githubLink(page)]
        if (config.sections.internship) {
          neighbours.push(page.getByRole("button", { name: "Looking for a talent?" }))
        }
        await expectFits(page, neighbours)
        await page.screenshot({ path: `${SHOTS}/small-landing-${theme}-${viewport.width}.png` })

        await openChat(page)
        await expectFits(page, [page.getByRole("button", { name: "Back", exact: true })])
        await page.screenshot({ path: `${SHOTS}/small-chat-${theme}-${viewport.width}.png` })
      }
    })
  })
}
