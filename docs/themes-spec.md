# Two themes: light = classic (the original design), dark = tactile glass

One app, one content folder, one chat API. Only the presentation changes with the theme.

| | Light (classic) | Dark (tactile glass) |
| --- | --- | --- |
| Look | The original site as it was on `main` (screenshots in `docs/reference/classic/`) | The redesign now on `redesign` |
| Logo | `public/brand/logo-black.webp` (hand-drawn hat) in the white tile | `public/brand/logo-white.webp` |
| Project cards | Black cards with near-white line logos, carousel as on `main` | Glass tilt cards, art from the same set |
| Glass / WebGL | none | yes, loaded only in this theme |

## How the theme is chosen
- Stored in a `theme` cookie (`light` | `dark`), read on the server in `app/layout.tsx`, so the page renders in the right theme with no flash.
- No cookie: use `portfolio.config.ts` `defaultTheme` (`"dark"` for this site). The first paint must match.
- `<html data-theme="light|dark">` is the single switch for CSS; components pick their variant with `useThemed(light, dark)`.

## Theme switch (reference: `docs/reference/theme-switch.dc.html`)
- Button just left of the GitHub Repo button on the landing page, and in the chat top bar.
- Light: 68 × 37 grey pill (#f3f4f6, 1 px #e5e7eb, radius 10), white knob under the sun. Dark: 64 × 32 glass pill, glass knob under the moon.
- Click: flip theme, set the cookie (1 year), update `data-theme`. The new theme grows from the switch as a circle (View Transitions API, 0.7 s); without that API or with Reduce Motion it swaps at once.
- One `<button>` with `aria-label` "Switch to dark theme" / "Switch to light theme", visible focus ring, 44 px hit area on touch.

## Project card art (`public/projects/`)
- `<slug>-dark.svg`: black card, #f8fafc line logo. `<slug>-light.svg`: white card, black logo. 265 × 378.
- Slugs: study-buddy, reconai, floatchat, smart-inventory, memory-mesh, sahayak.
- Classic carousel uses the `-dark` cards (black cards on the light page, like the original). Glass cards use the logo from the same set.
- Text on the card (category, title) is real text over the image, not part of the SVG.

## Rules
- Never duplicate content or logic: classic and glass components take the same props from `content/`.
- Classic components are restored from `main` (`git show origin/main:<path>`) and adapted to the content schema, not rewritten from memory.
- Each screen is checked in both themes by the e2e evals (desktop 1280 and phone 375).
