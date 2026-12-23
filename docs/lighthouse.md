# Lighthouse budget

```bash
npm run lighthouse
```

It builds the site, serves it, audits `/` and `/chat` with Lighthouse's mobile settings, writes HTML
and JSON reports to `lighthouse/` (not committed) and exits with an error when a score is under budget.
`node scripts/lighthouse.mjs --check lighthouse` grades the reports again without rebuilding.

It uses the Chromium that Playwright installed (`npx playwright install chromium`). Set
`CHROME_PATH` to use another browser.

## Budget

| | `/` | `/chat` |
| --- | --- | --- |
| Performance | 90 | not budgeted |
| Accessibility | 95 | 95 |
| Best practices | 95 | 95 |
| SEO | 95 | not budgeted |

## Current scores

Measured on 23 December 2026 with Lighthouse 12.8.2, demo content, on an Apple M1 laptop.

| Page | Performance | Accessibility | Best practices | SEO |
| --- | --- | --- | --- | --- |
| `/` | 96 | 100 | 100 | 100 |
| `/chat` | 77 | 100 | 100 | 100 |

The site met the budget as it was, so nothing in it was changed for these scores.

## Reading the performance score

- It depends on the machine and on what else it is doing. Seven audits of `/` in a row gave 96 six
  times and 94 once.
- The very first audit on this machine gave 53, with 3.2 s of blocking time, and no later one did.
  The likely cause is the graphics driver compiling the glass shaders for the first time. If a first
  run fails on performance alone, run it once more.
- On a machine without a GPU the glass is drawn by the CPU, and performance scores far lower than
  on real devices. That is why the audit is not part of CI.
