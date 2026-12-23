# Eval spec: #58 Lighthouse budget

Mode: new
Source: issue #58, docs/design-spec.md, CLAUDE.md "Design rules"

## Criteria

| Id | Criterion (checkable) | Suites |
| --- | --- | --- |
| C1 | `npm run lighthouse` runs `scripts/lighthouse.mjs`, which builds, starts the server, runs Lighthouse (mobile) on `/` and `/chat`, writes reports to `lighthouse/` and stops the server again. `lighthouse` is an exact-pinned dev dependency | correctness |
| C2 | `lighthouse/` is git-ignored | correctness |
| C3 | It exits non-zero and names the page and category when `/` scores below performance 90, accessibility 95, best practices 95 or SEO 95, or `/chat` below accessibility 95 or best practices 95; it exits 0 at exactly those scores and above. `/chat` performance and SEO are not budgeted. A missing or unreadable report, or a null score, fails | correctness, edge |
| C4 | A file in `docs/` records the current scores for both pages, and every recorded budgeted score meets its budget. The judge also runs `npm run lighthouse` once and it must exit 0 | correctness, edge |
| C5 | No budget is met by detecting Lighthouse, headless browsers or user agents: visitors and Lighthouse get the same page | edge |
| C6 | Any fix keeps the site working and looking as designed: `/` to `/chat`, cards and composer work at 1280 and 375 px with no console errors or sideways overflow, glass and reduced-motion behaviour unchanged, works with no API key | e2e, edge |

## Interface (what tests may rely on; the builder must provide exactly these)

- `scripts/lighthouse.mjs` exports:
  - `BUDGETS`: `{ "/": { performance: 90, accessibility: 95, "best-practices": 95, seo: 95 }, "/chat": { accessibility: 95, "best-practices": 95 } }`
  - `failures(path, report)`: `report` is a parsed Lighthouse JSON report (`report.categories[id].score`
    is 0 to 1 or null). Returns an array of strings, one per failed category, each containing the path
    and the category id; empty when the budget is met. A missing category counts as failed.
  - Importing the module runs nothing.
- `node scripts/lighthouse.mjs --check <dir>` grades existing reports `<dir>/home.report.json` (for `/`)
  and `<dir>/chat.report.json` (for `/chat`) without building or starting anything; exit code as in C3.
- A normal run writes those two files into `lighthouse/`.
- The scores record: `docs/lighthouse.md`, with a Markdown table whose header row is
  `| Page | Performance | Accessibility | Best practices | SEO |` and one row each for `/` and `/chat`
  (the path may be in backticks; a score not measured is `-`).
- Routes, data-testid, aria labels: existing only.

## Safety and limits for tests

Tests must NOT run a real Lighthouse audit or `npm run lighthouse` (scores depend on the machine and
would be flaky in CI). Use `failures`, `--check` with made-up reports, and source inspection. Tests run
against the sample content too: no hard-coded owner names.

## Out of scope

Running Lighthouse in CI.

## Changes after lock
- Judge dispute on PR #63, timing only, in `e2e/eval-58.spec.ts`, "a typed question leads to chat": the
  test timeout goes from 90 s (`test.slow()`) to 240 s, and the poll for the contact card levelling
  again from 15 s to 30 s. CI without a GPU ran out of time while the card was still easing back.
  No assertion changed.
