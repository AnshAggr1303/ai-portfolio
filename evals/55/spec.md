# Eval spec: #55 Add .env.example

Mode: new
Source: issue #55, CLAUDE.md "Security rules"

## Criteria

| Id | Criterion (checkable) | Suites |
| --- | --- | --- |
| C1 | `.env.example` at the repo root is tracked by git and lists every `process.env` name the code reads, including `GEMINI_API_KEY_1` to `GEMINI_API_KEY_6` (also names built from a template or list) | correctness, edge |
| C2 | Each variable line is `NAME=` with an empty value and has its own one-line `#` comment directly above it; no name is listed twice | correctness, edge |
| C3 | A test run by `npm test` fails when the code reads a `process.env` name that `.env.example` does not list, and passes on the current code | correctness, edge |
| C4 | README.md and docs/make-your-own.md both contain `cp .env.example .env.local` | correctness, e2e |
| C5 | `npm run setup` still writes `.env.local`, and leaves `.env.example` present and unchanged | correctness, edge |
| C6 | Nothing else breaks: a copy of `.env.example` with its empty values behaves as "no key": `/` and `/chat` load and work at 1280 and 375 px | edge, e2e |

"The code" means tracked `.js`, `.mjs`, `.ts`, `.tsx` files, excluding `tests/`, `e2e/` and `evals/`.
`playwright.config.ts`, `next.config.js` and `scripts/` count as code.

## Interface (what tests may rely on; the builder must provide exactly these)

- Files and exports: `.env.example` (repo root); `tests/env-example.test.ts` exports nothing and is
  the C3 test. It exits non-zero under `node --test` when a name is missing, and finds the repo root
  relative to its own location, so a copy of the repo with an added `process.env.EVAL_UNLISTED` read
  makes it fail. Run it the same way `npm test` runs the other tests.
- Routes: `/`, `/chat` (existing)
- data-testid / aria labels: existing only
- Content fields: none

## Safety for tests

Never read `.env`, `.env.local` or any real env file in the repo. `.env.example` is the only env file
a test may open. Setup tests work in a temporary copy with a placeholder key.

## Out of scope

Changing how the code reads variables.

## Changes after lock
(none)
