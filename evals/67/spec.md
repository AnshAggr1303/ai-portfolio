# Eval spec: #67 Classic theme: restore landing and chat shell

Mode: new
Source: issue #67, docs/themes-spec.md, docs/reference/classic/landing.jpg and profile.jpg (1211 px wide),
original code on `origin/main` (`app/page.tsx`, `app/components/chat/`).

## Criteria

All "light" criteria are checked with cookie `theme=light`.

| Id | Criterion (checkable) | Suites |
| --- | --- | --- |
| C1 | Light landing as in landing.jpg: white page (#ffffff), no dark dot-grid/glow background, dark text; big faint first-name watermark at the bottom (from content, not hard-coded); white pill "Looking for a talent?" with green dot at top left; GitHub Repo link at top right in a light grey style, theme switch beside it; white pill composer with grey border and a round blue send button; light grey quick-question tiles with coloured icons (one row of five at desktop width). | correctness, e2e |
| C2 | The light logo tile is a white rounded square (about 80 to 96 px, soft shadow) above the greeting, showing `config.logo.light` (`/brand/logo-black.webp`). The Avengers asset `public/ansh-logo.webp` is deleted and nothing refers to it or to the old remote Avengers image. | correctness, edge, e2e |
| C3 | Light chat shell as in profile.jpg: light background (near white), plain dark back arrow at top left, user messages in blue bubbles with white text, assistant text dark on the light page, "Show quick questions" in grey, light grey pill composer with a round blue send button. The theme switch stays at the top right without covering messages' controls. | correctness, e2e |
| C4 | Light renders no WebGL glass and no fluid cursor: no `canvas` and no `[data-glass="webgl"]` on the light landing, and no `[data-glass="webgl"]` in the light chat shell (composer, bubbles, quick questions). | edge |
| C5 | Same behaviour in both themes (only components differ): quick-question tiles and the talent pill send the same questions, free text submits, the `MAX_MESSAGE_CHARS` (1000) cap, the chat's send/Enter, loading state, replies, quick questions toggle, the More drawer button and error/rate-limit (429) messages all work. Switching theme keeps the messages and typed text. | correctness, edge, e2e |
| C6 | Every card the chat can show (profile, projects, skills, contact, resume, fun, internship, more) still appears in light with readable text (text contrast at least 4.5:1 against what is behind it) and no console errors. Their classic redesign is #68/#69 and is NOT tested here. | edge, e2e |
| C7 | The dark theme is unchanged. | edge, e2e |
| C8 | Both routes work at 1280 and 375 px (and do not scroll sideways at 320 px) with no console or hydration errors, without a real key; axe finds no serious violations on the light landing and chat; `prefers-reduced-motion` is respected; the server's first HTML for `theme=light` is already the light design (no dark flash). | edge, e2e |

## Interface (what tests may rely on; the builder must provide exactly these)

- Routes: `/`, `/chat`, `/chat?query=...`. Cookie `theme`, attribute `html[data-theme]`.
- Existing names stay, in both themes: input `aria-label="Ask me anything"` on the landing and placeholder
  "Ask me anything" in the chat; buttons "Submit question", "Send message", "Back", "Show quick questions",
  "Hide quick questions"; link "GitHub Repo"; button "Looking for a talent?"; tiles "Me", "Projects",
  "Skills", "Fun", "Contact"; `data-testid="theme-switch"`; `data-testid="composer"` on the chat composer.
- `data-testid="logo-tile"`: the light landing's white logo tile, containing the logo `<img>` (light only).
- `data-testid="watermark"`: the big name behind the bottom of the landing page (its text may be drawn with
  CSS from a `data-name` attribute), in the light theme.
- `data-testid="user-bubble"`: each user message bubble in the chat (both themes).
- Content: name from `content/profile`, logo from `portfolio.config.ts` `logo.light`, repo from `repoUrl`.

## Testing notes

- Never call Gemini: mock `/api/chat` with `page.route`.
- Compare colours with tolerance; do not require pixel equality with the screenshots.
- WebGL is drawn in software on CI and is slow: give tests that open dark glass screens `test.setTimeout(180_000)`.

## Out of scope

Classic cards (#68), classic carousel/detail/More drawer (#69), lazy loading of glass code and network
checks (#70), the `themeSwitch` option and docs (#73). The Avengers logo in landing.jpg is NOT wanted.

## Changes after lock
- `e2e/eval-67-edge.spec.ts` C7 (dark/light switch): the white heading is now checked by painted colour channels, not the string `rgb(255, 255, 255)`, because Chromium reports the existing `color-mix()` token as `color(srgb 1 1 1)` (same white, fails on `redesign` too).
