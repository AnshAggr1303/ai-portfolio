# Eval spec: #66 Theme switch button

Mode: new
Source: issue #66, docs/themes-spec.md §"Theme switch", docs/reference/theme-switch.dc.html

## Criteria

| Id | Criterion (checkable) | Suites |
| --- | --- | --- |
| C1 | Two looks. Light: 68 × 37 px pill, background #f3f4f6, 1 px #e5e7eb edge (inset shadow or border), radius 10 px, white knob under the sun. Dark: 64 × 32 px translucent glass pill (backdrop blur), radius 10 px, translucent knob under the moon. The knob is on the left (sun) half in light and the right (moon) half in dark. | correctness, e2e |
| C2 | On `/` the switch is just left of the GitHub Repo link (same row, vertically centred within 4 px, gap 8 to 16 px). On `/chat` it is in the top bar at the top right (top edge within 48 px of the viewport top, right edge within 40 px of the viewport's right). | correctness, e2e |
| C3 | A click flips `html[data-theme]`, writes the `theme` cookie (1 year), and the choice survives a reload. It works in both directions, and repeated clicks stay consistent. The chat screen's messages and the landing input text are not lost by clicking. | correctness, edge, e2e |
| C4 | Reveal: when `document.startViewTransition` exists and Reduce Motion is off, the click calls it once and the theme change happens inside it (the new theme grows as a circle from the switch's centre, 0.7 s). Without the API, or with `prefers-reduced-motion: reduce`, the theme swaps at once and `startViewTransition` is not called. | correctness, edge |
| C5 | One `<button type="button">`. `aria-label` is "Switch to dark theme" in light and "Switch to light theme" in dark, and updates after each click. Reachable by Tab, flips with Enter and Space, shows a visible focus ring. Its icons and knob are hidden from assistive tech. | correctness, edge, e2e |
| C6 | On a touch phone (375 px) the hit area is at least 44 × 44 px: a tap 5 px above or below the visible pill's centre line edge still flips the theme. | edge |
| C7 | At 375 and 320 px the switch is fully on screen and does not overlap the GitHub Repo link, the "Looking for a talent?" button or the Back button; no horizontal scroll. The GitHub link keeps the accessible name "GitHub Repo" (it may show only its icon on small screens). | edge, e2e |
| C8 | Nothing else breaks: no console or hydration errors on `/` and `/chat` in either theme; axe finds no violations for the switch; works without a real API key. | edge, e2e |

## Interface (what tests may rely on; the builder must provide exactly these)

- `app/components/ThemeSwitch.tsx`, default export `ThemeSwitch`, a client component using `useTheme()`.
- The button: `data-testid="theme-switch"`, `aria-label` as in C5. Its box is the visible pill (the 44 px hit
  area may extend beyond it with a pseudo-element).
- The knob: `data-testid="theme-switch-knob"`, inside the button.
- Routes: `/`, `/chat` (the switch is also present on `/chat?query=...`). Attribute: `html[data-theme]`,
  cookie `theme` (from #65).
- The GitHub link keeps the accessible name "GitHub Repo"; the chat Back button keeps `aria-label="Back"`.

## Testing notes

- Unit tests run with node:test and have no DOM; test behaviour in Playwright unless it is pure.
- For C4, stub `document.startViewTransition` with `page.addInitScript` and record calls.
- Do not assert the light theme's page colours or layout (that is #67).

## Out of scope

Light-theme styling of the screens (#67 onwards), hiding the switch via config and the setup question (#73).
The reference's "first visit follows prefers-color-scheme" is NOT wanted: docs/themes-spec.md says no cookie
means `defaultTheme` (already built in #65).

## Changes after lock
- tests/eval-66-correctness.test.ts: added `navigator` to the stand-in DOM, because react-dom/client reads it on load and Node 20 (CI) has no global one, so all 12 tests failed whatever the app did. No assertion changed.
