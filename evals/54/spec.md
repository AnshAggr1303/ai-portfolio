# Eval spec: #54 Strict production builds

Mode: new
Source: issue #54

## Criteria

| Id | Criterion (checkable) | Suites |
| --- | --- | --- |
| C1 | The config exported by `next.config.js` sets neither `typescript.ignoreBuildErrors` nor `eslint.ignoreDuringBuilds` (keys absent or not `true`), and no other Next config file in the repo root sets them | correctness, edge |
| C2 | `npm run build` / `next build` exits non-zero when a type error exists under `app/`, and names the file | correctness |
| C3 | The current code builds and type-checks: the built site serves `/` and `/chat` at 1280 and 375 px; the `template` job in `.github/workflows/ci.yml` still runs setup, `npm run build` and `npx tsc --noEmit` with no step skipped or allowed to fail | edge, e2e |
| C4 | `docs/make-your-own.md` says what a failed build means (the site is not deployed / the build stops on a code or type error) and how to see the error (run `npm run build` locally, and read the deploy log on Netlify) | correctness, edge |
| C5 | Nothing else in the config is lost: the security headers and `images.formats` are unchanged, and the build still succeeds without a real Gemini key | edge, e2e |

## Interface (what tests may rely on; the builder must provide exactly these)

- Files and exports: `next.config.js` (CommonJS, `module.exports` is the config object); `docs/make-your-own.md`, which mentions `npm run build`, the word "fail" (or "fails"/"failed"), "Netlify" and "log" in the part about a failed build.
- Routes: `/`, `/chat` (existing).
- data-testid / aria labels: none new.
- Content fields: none.

## Notes for eval writers

- The C2 test may write one temporary file (`app/eval54-type-error.ts`) and run `npx next build`; it must
  delete the file in `finally` and use a timeout of at least 5 minutes. Run no other build in parallel with it.
- Playwright uses port 3100. Run it with `CI=1`; if the port is busy, another writer is using it: wait and retry.

## Out of scope

- Making lint errors fail the build (Next 16 `next build` does not lint; CI runs `npm run lint`).
- Any other change to the Netlify or CI setup.

## Changes after lock
- 2026-12-23, judge dispute on PR #60: `tests/eval-54-correctness.test.ts` now loads `next.config.js` with
  `await import()` instead of `require()`, which `npm run lint` rejects
  (`@typescript-eslint/no-require-imports`). The assertions are unchanged.
