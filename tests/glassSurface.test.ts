import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { GLASS_PROPS, GlassSurface } from "../app/components/ui/GlassSurface"

test("glass props are the ones in the design spec", () => {
  const spec = readFileSync("docs/design-spec.md", "utf8")
  const list = spec.match(/## Glass cards[\s\S]*?Props: `([^`]+)`/)![1]
  const expected = Object.fromEntries(
    list.split(",").map((pair) => {
      const [name, value] = pair.trim().split(/\s+/)
      return [name, Number(value)]
    }),
  )
  assert.deepEqual(GLASS_PROPS, expected)
})

test("server render is the CSS fallback with the content, and no canvas", () => {
  const html = renderToStaticMarkup(createElement(GlassSurface, null, "Card content"))
  assert.match(html, /data-glass="fallback"/)
  assert.match(html, /bg-card shadow-surface/)
  assert.match(html, /Card content/)
  assert.doesNotMatch(html, /<canvas/)
})
