import { expect, test, type Locator, type Page } from "@playwright/test"
import { content } from "../generated/content"

// Issue #71, project card art: the visitor's journey from the landing page to the cards and back

const SIZES = [
  { width: 1280, height: 800 },
  { width: 375, height: 812 },
]
const MODES = ["glass", "fallback"] as const
type Mode = (typeof MODES)[number]

const projects = content.projects as ((typeof content.projects)[number] & { art?: { dark: string; light: string } })[]

const cards = (page: Page) => page.getByRole("button", { name: /^Open / })
const cardFor = (page: Page, title: string) => page.getByRole("button", { name: `Open ${title}`, exact: true })

function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${message.text()} ${message.location().url}`)
  })
  return errors
}

// Lands on the home page and asks for the projects with the quick-question tile
async function visitProjects(page: Page, mode: Mode = "glass") {
  await page.context().addCookies([{ name: "theme", value: "dark", url: "http://localhost:3100" }])
  // Reduce Motion is one of the two ways a visitor gets the CSS cards
  if (mode === "fallback") await page.emulateMedia({ reducedMotion: "reduce" })
  await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
  await page.goto("/")
  await page.getByRole("button", { name: "Projects", exact: true }).click()
  await expect(page).toHaveURL(/\/chat/)
  await expect(cards(page)).toHaveCount(projects.length)
  await expect(page.getByText("Mocked reply.")).toBeVisible()
  await expect(page.locator(".tactile-credit-card")).toHaveCount(mode === "glass" ? projects.length : 0)
  await page.evaluate(() => document.fonts.ready)
  await page.mouse.move(1, 1)
}

// The card has its art, loaded, and (on glass) the canvas under it has painted
async function readyCard(page: Page, title: string, mode: Mode) {
  const card = cardFor(page, title)
  await card.scrollIntoViewIfNeeded()
  const art = card.getByTestId("project-art")
  await expect(art, `${title} shows one art image`).toHaveCount(1)
  await expect
    .poll(() => art.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), {
      message: `${title} art never loaded`,
    })
    .toBe(true)
  await expect(art).toBeVisible()
  if (mode === "glass") {
    await expect
      .poll(
        () =>
          card.evaluate((el) => {
            const canvas = el.querySelector("canvas")
            if (!canvas || !canvas.width || !canvas.height) return false
            const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height)
            return data.some((value, i) => i % 4 === 3 && value > 0)
          }),
        { message: `${title} glass never painted`, timeout: 15_000 },
      )
      .toBe(true)
  }
  return { card, art }
}

async function expectNothingSideways(page: Page) {
  // The card row scrolls on purpose; nothing around it may
  await expect
    .poll(() =>
      cards(page).first().evaluate((card) => {
        const found: string[] = []
        const row = card.closest('[data-testid="project-row"]')!
        for (let el = row.parentElement; el; el = el.parentElement) {
          if (el.scrollWidth > el.clientWidth + 1) found.push(`${el.tagName} ${el.className}`)
        }
        const root = document.documentElement
        if (root.scrollWidth > root.clientWidth) found.push("document")
        return found
      }),
    )
    .toEqual([])
}

const shot = async (card: Locator) => (await card.screenshot({ animations: "disabled" })).toString("base64")
const setArt = (art: Locator, shown: boolean) =>
  art.evaluate((img: HTMLElement, visible) => {
    img.style.visibility = visible ? "" : "hidden"
  }, shown)

type Box = { x: number; y: number; width: number; height: number }

for (const size of SIZES) {
  test.describe(`at ${size.width}px`, () => {
    test.use({ viewport: size })

    test("C3: a visitor asks for projects and every glass card shows its own dark logo at 224x320", async ({ page }) => {
      test.slow()
      const errors = watchErrors(page)
      await visitProjects(page)

      for (const project of projects) {
        expect(project.art?.dark, `${project.slug} has dark art in content`).toBeTruthy()
        const { card, art } = await readyCard(page, project.title, "glass")
        await expect(art).toHaveAttribute("src", project.art!.dark)
        await expect
          .poll(async () => {
            const box = await card.boundingBox()
            return box && [Math.round(box.width), Math.round(box.height)]
          })
          .toEqual([224, 320])
      }

      await expectNothingSideways(page)
      await cards(page).first().scrollIntoViewIfNeeded()
      await page.screenshot({ path: `test-results/eval-71/cards-glass-${size.width}.png` })
      expect(errors).toEqual([])
    })

    for (const mode of MODES) {
      test(`C3: on the ${mode} cards the logo shows without a black rectangle over the card`, async ({ page }) => {
        test.slow()
        await visitProjects(page, mode)
        // A blank page of its own, so that the app's content policy has no say in decoding screenshots
        const lab = await page.context().newPage()
        await page.bringToFront()

        for (const project of projects) {
          const { card, art } = await readyCard(page, project.title, mode)
          const withArt = await shot(card)
          await setArt(art, false)
          const without = await shot(card)
          const again = await shot(card)
          await setArt(art, true)
          const cardBox = (await card.boundingBox())!
          const artBox = (await art.boundingBox())!
          const region: Box = { ...artBox, x: artBox.x - cardBox.x, y: artBox.y - cardBox.y }

          const result = await lab.evaluate(
            async ({ images, region }) => {
              const [a, b, c] = await Promise.all(
                images.map(async (data) => {
                  const image = new Image()
                  image.src = `data:image/png;base64,${data}`
                  await image.decode()
                  const canvas = document.createElement("canvas")
                  canvas.width = image.width
                  canvas.height = image.height
                  const context = canvas.getContext("2d")!
                  context.drawImage(image, 0, 0)
                  return context.getImageData(0, 0, image.width, image.height)
                }),
              )
              const diff = (p: ImageData, q: ImageData, i: number) =>
                Math.max(...[0, 1, 2].map((k) => Math.abs(p.data[i + k] - q.data[i + k])))
              let total = 0
              let changed = 0
              let strongest = 0
              for (let y = Math.max(0, Math.ceil(region.y)); y < Math.min(a.height, region.y + region.height); y++) {
                for (let x = Math.max(0, Math.ceil(region.x)); x < Math.min(a.width, region.x + region.width); x++) {
                  const i = (y * a.width + x) * 4
                  // Pixels that move on their own say nothing about the art
                  if (diff(b, c, i) > 6) continue
                  total++
                  const d = diff(a, b, i)
                  if (d > 6) changed++
                  strongest = Math.max(strongest, d)
                }
              }
              return { total, changed: changed / total, strongest }
            },
            { images: [withArt, without, again], region },
          )

          expect(result.total, `${project.title}: the art lies on the card`).toBeGreaterThan(2000)
          expect(result.changed, `${project.title}: a line logo is visible`).toBeGreaterThan(0.005)
          expect(result.strongest, `${project.title}: the logo stands out`).toBeGreaterThan(25)
          // A line logo touches a small part of its box; an opaque black card touches nearly all of it
          expect(result.changed, `${project.title}: the art's black background covers the card`).toBeLessThan(0.5)
        }

        await cards(page).first().scrollIntoViewIfNeeded()
        await page.screenshot({ path: `test-results/eval-71/cards-art-${mode}-${size.width}.png` })
      })

      test(`C3: on the ${mode} cards the logo leaves category, title, stack and year readable`, async ({ page }) => {
        test.setTimeout(180_000)
        await visitProjects(page, mode)
        const lab = await page.context().newPage()
        await page.bringToFront()

        for (const project of projects) {
          const { card, art } = await readyCard(page, project.title, mode)
          const texts = []
          for (const text of [project.label, project.title, ...project.stack, project.year]) {
            const element = card.getByText(text, { exact: true }).first()
            await expect(element).toBeVisible()
            texts.push(
              await element.evaluate((el) => {
                const card = el.closest('[role="button"]')!.getBoundingClientRect()
                const range = document.createRange()
                range.selectNodeContents(el)
                const text = range.getBoundingClientRect()
                // A truncated line draws only as far as its element
                const own = el.getBoundingClientRect()
                const x = Math.max(text.left, own.left)
                return {
                  text: el.textContent!,
                  color: getComputedStyle(el).color,
                  box: {
                    x: x - card.left,
                    y: text.top - card.top,
                    width: Math.min(text.right, own.right) - x,
                    height: text.height,
                  },
                }
              }),
            )
          }

          const hide = await page.addStyleTag({
            content:
              '[role="button"][aria-label^="Open "] *:not(img) { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; transition: none !important }',
          })
          const withArt = await shot(card)
          await setArt(art, false)
          const without = await shot(card)
          await setArt(art, true)
          await hide.evaluate((el) => (el as Element).remove())

          const ratios = await lab.evaluate(
            async ({ images, texts }) => {
              const decoded = await Promise.all(
                images.map(async (data) => {
                  const image = new Image()
                  image.src = `data:image/png;base64,${data}`
                  await image.decode()
                  return image
                }),
              )
              const canvas = document.createElement("canvas")
              canvas.width = decoded[0].width
              canvas.height = decoded[0].height
              const context = canvas.getContext("2d", { willReadFrequently: true })!
              const luminance = (rgb: number[]) => {
                const [r, g, b] = rgb.map((v) => {
                  const s = v / 255
                  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
                })
                return 0.2126 * r + 0.7152 * g + 0.0722 * b
              }
              return texts.map(({ text, color, box }) => {
                // Contrast against the bright end of what lies behind the text
                const [art, plain] = decoded.map((image) => {
                  context.clearRect(0, 0, canvas.width, canvas.height)
                  context.drawImage(image, 0, 0)
                  const { data } = context.getImageData(box.x, box.y, Math.ceil(box.width), Math.ceil(box.height))
                  const pixels: number[][] = []
                  for (let i = 0; i < data.length; i += 4) pixels.push([data[i], data[i + 1], data[i + 2]])
                  pixels.sort((p, q) => luminance(p) - luminance(q))
                  const behind = pixels[Math.floor(pixels.length * 0.95)]
                  // The browser resolves any CSS colour syntax, alpha included, by painting it over the background
                  context.fillStyle = `rgb(${behind.join(",")})`
                  context.fillRect(0, 0, 1, 1)
                  context.fillStyle = color
                  context.fillRect(0, 0, 1, 1)
                  const ink = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)
                  const [low, high] = [luminance(behind), luminance(ink)].sort((p, q) => p - q)
                  return (high + 0.05) / (low + 0.05)
                })
                return { text, art, plain }
              })
            },
            { images: [withArt, without], texts },
          )

          for (const { text, art, plain } of ratios) {
            expect(art, `${project.title}: "${text}" contrast over the logo (without it ${plain.toFixed(2)})`)
              .toBeGreaterThanOrEqual(Math.min(3, plain * 0.7))
          }
        }
      })
    }

    for (const mode of MODES) {
      test(`C6: the art on the ${mode} cards is decorative and each card is still named Open <title>`, async ({ page }) => {
        test.setTimeout(180_000)
        const errors = watchErrors(page)
        await visitProjects(page, mode)

        for (const project of projects) {
          const { card, art } = await readyCard(page, project.title, mode)
          await expect(art).toHaveAttribute("alt", "")
          await expect(card).toHaveAccessibleName(`Open ${project.title}`)
          await expect(card.getByRole("img")).toHaveCount(0)
        }
        await cards(page).first().scrollIntoViewIfNeeded()
        await page.screenshot({ path: `test-results/eval-71/names-${mode}-${size.width}.png` })
        expect(errors).toEqual([])
      })

      test(`C7: a ${mode} card with art opens from its logo, closes, returns focus and leaves the page usable`, async ({
        page,
      }) => {
        test.slow()
        const errors = watchErrors(page)
        await visitProjects(page, mode)
        const [project] = projects
        const { card, art } = await readyCard(page, project.title, mode)
        const sheet = page.getByRole("dialog", { name: project.title })

        // A click where the logo is drawn: the image must not swallow it
        const box = (await art.boundingBox())!
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
        await expect(sheet).toBeVisible()
        expect(await sheet.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
        await page.screenshot({ path: `test-results/eval-71/sheet-${mode}-${size.width}.png` })
        await sheet.getByRole("button", { name: "Close" }).click()
        await expect(page.getByRole("dialog")).toHaveCount(0)

        await card.press("Enter")
        await expect(sheet).toBeVisible()
        await page.keyboard.press("Escape")
        await expect(page.getByRole("dialog")).toHaveCount(0)
        await expect(card).toBeFocused()

        // No stuck overlay: the filter and the chat input still answer
        await page.getByRole("button", { name: "AI", exact: true }).click()
        await expect(cards(page)).toHaveCount(projects.filter((p) => p.category === "ai").length)
        await page.getByRole("button", { name: "All", exact: true }).click()
        await expect(cards(page)).toHaveCount(projects.length)
        await expectNothingSideways(page)
        const input = page.getByPlaceholder("Ask me anything")
        await input.fill("thanks")
        await expect(input).toHaveValue("thanks")
        expect(errors).toEqual([])
      })
    }

    test("C7: without WebGL2 the CSS cards show the art, open, and log no errors", async ({ page }) => {
      const errors = watchErrors(page)
      await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
          return type === "webgl2" ? null : Reflect.apply(getContext, this, [type, ...rest])
        } as typeof getContext
      })
      // Motion is on here, so only the missing WebGL2 can be the reason for the CSS cards
      await page.context().addCookies([{ name: "theme", value: "dark", url: "http://localhost:3100" }])
      await page.route("**/api/chat", (route) => route.fulfill({ json: { response: "Mocked reply." } }))
      await page.goto("/")
      await page.getByRole("button", { name: "Projects", exact: true }).click()
      await expect(cards(page).locator("[data-glass=fallback]")).toHaveCount(projects.length)
      await expect(page.locator(".tactile-credit-card")).toHaveCount(0)

      for (const project of projects) {
        const { art } = await readyCard(page, project.title, "fallback")
        await expect(art).toHaveAttribute("src", project.art!.dark)
      }
      await expectNothingSideways(page)
      await cards(page).first().click()
      await expect(page.getByRole("dialog", { name: projects[0].title })).toBeVisible()
      await page.keyboard.press("Escape")
      await expect(page.getByRole("dialog")).toHaveCount(0)
      await page.screenshot({ path: `test-results/eval-71/no-webgl2-${size.width}.png` })
      expect(errors).toEqual([])
    })
  })
}
