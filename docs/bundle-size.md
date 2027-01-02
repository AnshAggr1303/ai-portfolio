# First-load JavaScript

The light theme must not send more JavaScript than the original site did. Numbers are gzip kB
(1 kB = 1000 bytes) of all the JavaScript requested on a fresh load, until the network is idle.

| Route | Original site (kB) | Light theme (kB) |
| --- | --- | --- |
| / | 207.5 | 206.0 |
| /chat | 487.6 | 273.1 |

## How both were measured

With the same script, `scripts/measure-js.mjs`, on the same machine. It runs `npm run build` and
`next start`, opens each route in a fresh headless Chromium (1280 × 800, cookie `theme=light`),
waits for the network to be idle and adds up the gzipped size of every script that arrived.

- Light theme: `npm ci && node scripts/measure-js.mjs` in this repo.
- Original site: the same on a checkout of `origin/main` (commit `1e64f1f`) with its own lockfile:
  `git worktree add --detach ../original origin/main`, `npm ci` there, then
  `node scripts/measure-js.mjs ../original` from this repo. It has no themes and ignores the cookie.

## What keeps the light theme small

- `tactile-glass-ui` and the fluid cursor are downloaded only in the dark theme.
- The syntax highlighter is downloaded only when a reply contains code.
- The browser gets neither zod (through the theme code) nor, on `/`, the whole content file.
