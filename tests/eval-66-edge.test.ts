// Logic edges for #66 (theme switch): what the server sends before any script runs.
// Expected values come from evals/66/spec.md. Behaviour is in e2e/eval-66-edge.spec.ts.
import assert from "node:assert/strict"
import test from "node:test"
import { createElement, type ComponentType } from "react"
import { renderToStaticMarkup } from "react-dom/server"

// Node cannot load stylesheets, and the component is free to use a CSS module
require.extensions[".css"] = (module) => {
  module.exports = new Proxy({}, { get: (_, key) => (key === "__esModule" ? undefined : String(key)) })
}

// require, not import: it goes through the stylesheet stub above, and loads inside the test
function serverMarkup(initialTheme: "light" | "dark") {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { ThemeProvider } = require("../app/components/ThemeProvider")
  const ThemeSwitch: ComponentType = require("../app/components/ThemeSwitch").default
  /* eslint-enable @typescript-eslint/no-require-imports */
  const Provider = ThemeProvider as ComponentType<{ initialTheme: "light" | "dark"; children?: unknown }>
  return renderToStaticMarkup(createElement(Provider, { initialTheme }, createElement(ThemeSwitch)))
}

for (const [theme, label] of [
  ["light", "Switch to dark theme"],
  ["dark", "Switch to light theme"],
] as const) {
  test(`C5: server render in ${theme} is one type=button already labelled "${label}"`, () => {
    const html = serverMarkup(theme)
    const buttons = html.match(/<button\b[^>]*>/g) ?? []
    assert.equal(buttons.length, 1, html)
    assert.match(buttons[0], /\stype="button"/)
    assert.match(buttons[0], /\sdata-testid="theme-switch"/)
    assert.ok(buttons[0].includes(`aria-label="${label}"`), buttons[0])
    assert.match(html, /data-testid="theme-switch-knob"/)
  })
}

test("C8: rendering on the server needs no browser globals and no API key, and is repeatable", () => {
  assert.equal(typeof document, "undefined")
  assert.equal(serverMarkup("light"), serverMarkup("light"))
  assert.equal(serverMarkup("dark"), serverMarkup("dark"))
})
