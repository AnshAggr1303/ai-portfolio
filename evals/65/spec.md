# Eval spec: #65 Theme foundation: cookie, data-theme, useTheme

Mode: new
Source: issue #65, docs/themes-spec.md §"How the theme is chosen"

## Criteria

| Id | Criterion (checkable) | Suites |
| --- | --- | --- |
| C1 | `portfolio.config.ts` has `defaultTheme` ("dark" for this site), typed `"light" \| "dark"`; `themeSchema` (zod) accepts exactly those two values and the configured value is validated with it | correctness, edge |
| C2 | The server renders `<html data-theme>` from the `theme` cookie; with no cookie, or any other value, it uses `defaultTheme` | correctness, edge, e2e |
| C3 | `ThemeProvider` / `useTheme()` expose `theme` and `setTheme`; `setTheme` writes the `theme` cookie (1 year, SameSite=Lax, whole site) and updates `data-theme` on `<html>` | correctness, edge |
| C4 | No flash: the first HTML response (no JavaScript) already has the right `data-theme` for each cookie value, on `/` and `/chat` | e2e |
| C5 | In the dark theme the look is unchanged (same `--page-bg` #141517 and tokens, existing e2e still pass) | correctness, e2e |
| C6 | `/` and `/chat` load with either cookie, at 1280 and 375 px, without a real key and with no console or hydration errors; `npm run setup` still produces a config with a valid `defaultTheme` | edge, e2e |

## Interface (what tests may rely on; the builder must provide exactly these)

- `app/lib/theme.ts` (no React, no "use client") exports:
  - `type Theme = "light" | "dark"`
  - `themeSchema`: zod schema for `Theme`
  - `THEME_COOKIE = "theme"`
  - `resolveTheme(cookieValue: string | undefined, fallback: Theme): Theme`
  - `themeCookie(theme: Theme): string`: the `document.cookie` assignment string (`theme=<t>`, `Path=/`, `Max-Age=31536000`, `SameSite=Lax`)
  - `applyTheme(theme: Theme, doc?: Document): void`: assigns `themeCookie(theme)` to `doc.cookie` and sets `doc.documentElement.dataset.theme`. `doc` defaults to the global `document`.
- `app/components/ThemeProvider.tsx` exports `ThemeProvider` (props `initialTheme: Theme`, `children`) and `useTheme(): { theme: Theme; setTheme: (theme: Theme) => void }`. `setTheme` uses `applyTheme`.
- `portfolio.config.ts`: `defaultTheme` field.
- Routes: `/`, `/chat`. Attribute: `html[data-theme]`.

## Out of scope

The switch button (#66), any light-theme styling (#67 onwards), `themeSwitch` option and setup question (#73).
Tests must not assert what the light theme looks like.

## Changes after lock
(none)
