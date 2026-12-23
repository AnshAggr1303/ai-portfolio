# Eval spec: #59 README: correct links and How this was built

Mode: new
Source: issue #59, CLAUDE.md "Product rules"

## Criteria

| Id | Criterion (checkable) | Suites |
| --- | --- | --- |
| C1 | `portfolio.config.ts` has a `siteUrl` whose value is `https://anshagrawal.netlify.app` (a trailing slash is fine), and the "Live demo" link in `README.md` is that same value. The old `ai-portfolio-main.netlify.app` address appears nowhere in `README.md` or `docs/`. The app still type-checks | correctness, edge, e2e |
| C2 | `README.md` keeps a short "How this was built" section (heading with exactly those words, under 450 words) that explains the orchestrator, the builders, the eval agents and the judge, and contains Markdown links whose targets are `evals/README.md` and `.claude/` (or `.claude`) | correctness, edge |
| C3 | Every relative link and image in `README.md` and in every `.md` file under `docs/` resolves to an existing file or folder, relative to the file that holds it; every `#anchor` (same page or cross page) matches a heading there, using GitHub's anchor rules | correctness, edge |
| C4 | The repo has its own test for C3, run by `npm test`: `tests/readme-links.test.ts`. It fails when a relative link in `README.md` or `docs/` is broken | edge |
| C5 | The template still works: after `npm run setup` (which may delete `CLAUDE.md`, `.claude/`, `evals/` and the rest of `TOOLING_PATHS` in `scripts/owner-files.mjs`), `tests/readme-links.test.ts` still passes, both with the tooling removed and with it kept. Links to removed tooling paths are tolerated only when the whole tooling is gone, never as a general skip. After setup replaces the content, `portfolio.config.ts` no longer contains `anshagrawal.netlify.app` | edge |

## Interface (what tests may rely on; the builder must provide exactly these)

- Files and exports:
  - `portfolio.config.ts`: default export gains `siteUrl?: string` on `PortfolioConfig`, set to the owner's address.
  - `tests/readme-links.test.ts`: a `node:test` file that checks the repo it sits in (paths taken from
    its own location, `join(__dirname, "..")`), imports only Node built-ins and files that survive
    setup, and reads `README.md` and every `.md` under `docs/`. Tests may copy it with `README.md`,
    `docs/` and the linked files into a temp directory and run it there with `npx tsx --test`.
  - `runSetup({ root, input, output })` in `scripts/setup.mjs` keeps its signature.
- Routes, data-testid, aria labels: existing only.
- Content fields: none.

## Safety and limits for tests

- Tests make no network requests. External (`http:`, `https:`, `mailto:`) links are not fetched.
- Never run `npm run setup` or `scripts/make-template.mjs` on the repo itself: copy to a temp directory.
- The evals are deleted from a clone by setup, so they may name the owner's address.
- E2E: the change has no page of its own. Keep it to a short journey proving the site still works at
  1280 and 375 px with `/api/chat` mocked.

## Out of scope

Checking that external links are live. Changing the app's metadata or pages.

## Changes after lock
- Judge dispute on PR #64, types only, in `tests/eval-59-edge.test.ts`: the `fn` parameter of the
  `after` callback passed to `cloneRepo` is now annotated `() => void`. `tsc --noEmit` failed without
  it (TS7006). No assertion changed.
