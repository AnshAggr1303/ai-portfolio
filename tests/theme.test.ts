import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"
import type { AccentPreset } from "../portfolio.config"

const css = readFileSync(join(__dirname, "..", "app", "globals.css"), "utf8")

// A Record, so that adding a preset to the type without adding it here fails the type check
const SELECTORS: Record<AccentPreset, string> = {
  blue: ":root",
  violet: ':root[data-accent="violet"]',
  teal: ':root[data-accent="teal"]',
}

function colour(selector: string, name: string) {
  const block = css.slice(css.indexOf(`\n${selector} {`)).split("}")[0]
  const hex = new RegExp(`${name}: (#[0-9a-f]{6});`).exec(block)?.[1]
  assert.ok(hex, `${selector} has no ${name}`)
  return hex
}

// WCAG contrast ratio
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

test("every accent preset has readable bubbles, buttons and links", () => {
  const white = colour(":root", "--text-primary")
  const background = colour(":root", "--page-bg")
  for (const [preset, selector] of Object.entries(SELECTORS)) {
    assert.ok(contrast(colour(selector, "--accent"), white) >= 4.5, `${preset}: white text on the accent`)
    assert.ok(contrast(colour(selector, "--link"), background) >= 4.5, `${preset}: link on the page`)
  }
})
