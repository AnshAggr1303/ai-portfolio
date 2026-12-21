# AI Portfolio: rules for every Claude Code session

This repo is Ansh Agrawal's AI chat portfolio (Next.js, deployed on Netlify) and, from v2, a
template anyone can clone to make their own. Read this file fully before doing anything.

## Branches (never break these)
- `main` deploys to the live site. Never commit, push, merge or open auto-merge into `main`.
- `redesign` is the integration branch. Every task PR targets `redesign`.
- One branch per issue: `task/<issue-number>-<short-slug>`, cut from the latest `origin/redesign`.
- Never `git push --force`, never rewrite `redesign` history, never delete branches you did not create.

## Commands
- Install: `npm ci`
- Dev: `npm run dev`
- Checks (run all before opening a PR): `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test --if-present`
- E2E smoke: `npx playwright test` (tests live in `e2e/`)

## How work flows
1. Work comes only from open GitHub issues labelled `autobuild`. Each issue has a "Done when" list.
2. A builder implements one issue, opens a PR into `redesign` with `Closes #<n>` in the body.
3. The verifier reviews it. Only a PASS plus green CI may be auto-merged (`gh pr merge --auto --squash`).
4. Anything needing a human (accounts, payments, secrets, unclear design) → label the issue `blocked`,
   comment the exact question, move on.

## Product rules (template-first)
- No personal data in components. Names, bio, projects, links, prompts, images all come from
  `content/` and `portfolio.config.ts`. If you find hard-coded personal content, move it.
- `content/` holds Ansh's real content (the live demo). `examples/starter-content/` holds a generic
  sample used by `npm run setup` and by the template CI job. Both must always build.
- The chat's system prompt and knowledge base are generated from `content/` at build time.

## Design rules
- The approved design is described in `docs/design-spec.md`. Follow its sizes, colours and behaviour.
  Reference code for the glass cards and the fluid cursor is in `docs/reference/`.
- Dark theme only for the glass components (tactile-glass-ui is tuned for dark backgrounds).
- Every WebGL glass component needs a CSS fallback when WebGL2 is missing, and must respect
  `prefers-reduced-motion`.
- Never put CSS border, box-shadow, outline or an opaque background on a tactile-glass-ui hull.
  Keep `borderRadius` greater than `bevelWidth`.
- Components that render tactile-glass-ui start with `"use client"`.

## Security rules
- Never read, print, copy or commit `.env*` files or key values. Only key NAMES may appear
  (`GEMINI_API_KEY_1` … `GEMINI_API_KEY_6`).
- Never log request bodies or API keys. Errors returned to the browser are generic.
- Images: no wildcard `remotePatterns`.

## Code style
- TypeScript strict, small focused components, small readable comments that say why.
- Conventional commits: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`, `perf:`.
- Add or update a test for every behaviour you change when the area has tests.
