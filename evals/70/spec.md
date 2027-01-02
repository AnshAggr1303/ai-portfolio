# Eval spec: #70 Theme-aware screens and lazy glass

Mode: new
Source: issue #70, docs/themes-spec.md

## Criteria

| Id | Criterion (checkable) | Suites |
| --- | --- | --- |
| C1 | Every screen picks its classic or glass variant through the one helper `useThemed`. No other file under `app/` calls `useTheme()` except `ThemeProvider.tsx`, `ThemeSwitch.tsx` and `themed.ts`. The helper returns the first argument in light and the second in dark. | correctness |
| C2 | `tactile-glass-ui` and the fluid cursor are reached only through dynamic import: a light-theme load and use of `/` and `/chat` (profile, projects, detail sheet, skills, contact, resume, fun, More drawer) receives no JS containing either. A dark-theme load does receive both (positive control). | correctness, edge, e2e |
| C3 | Switching theme (either direction) on the chat screen with any card shown keeps every message, and the chat's scroll position (within 60px, or stays at the bottom if it was at the bottom). On the landing page the switch keeps typed input text. No reload. | edge, e2e |
| C4 | `docs/bundle-size.md` records the light-theme first-load JS (gzip kB) for `/` and `/chat` next to the original site's (`origin/main`) and how both were measured; light is not larger than the original on either route. The recorded light numbers match what the built app really sends (within 10%). | correctness, e2e |
| C5 | Nothing else breaks: dark theme still shows the glass cards and fluid cursor (on desktop), also after switching from light to dark without a reload; works at 375px; works without an API key; no console errors; with no WebGL2 or with reduced motion, dark still renders its fallbacks. | edge, e2e |

## Interface (what tests may rely on; the builder must provide exactly these)

- Files and exports:
  - `app/components/themed.ts` (`"use client"`): `useThemed<T>(light: T, dark: T): T`.
  - `createFluidCursor` in `app/lib/fluidCursor.ts` sets `data-engine="fluid-cursor-engine"` on its canvas. The string `fluid-cursor-engine` appears only in that file, so it marks the fluid cursor chunk in network responses.
  - The `tactile-glass-ui` chunk is recognised by strings taken from the installed package that survive minification; tests must prove their marker with the dark positive control.
- `docs/bundle-size.md` has a table with exactly these rows (numbers are gzip kB of all JS requested on a fresh load until network idle):

  | Route | Original site (kB) | Light theme (kB) |
  | --- | --- | --- |
  | / | <n> | <n> |
  | /chat | <n> | <n> |

- Theme: cookie `theme=light|dark`, `<html data-theme>`, switch button `aria-label` "Switch to dark theme" / "Switch to light theme" (already exist).
- data-testid: existing ones, including `fluid-cursor`.
- Tests mock `/api/chat` or use demo mode; never call Gemini.

## Out of scope

- New visuals in either theme; visual snapshots (#72); setup and docs for theme options (#73).

## Changes after lock
(none)
