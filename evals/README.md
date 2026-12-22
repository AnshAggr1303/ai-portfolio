# Evals

Every autobuild issue is graded against tests written **before** the code, by agents that never see
the implementation.

```
/eval-suite <n>          eval orchestrator ── spec.md (criteria C1..Ck + Interface)
   ├─ eval-correctness   tests/eval-<n>-correctness.test.ts   normal path of each criterion
   ├─ eval-edge-cases    tests/eval-<n>-edge.test.ts, e2e/eval-<n>-edge.spec.ts   limits, bad input, 375px, no key, no WebGL
   └─ eval-e2e           e2e/eval-<n>.spec.ts                 full visitor journey, 1280 and 375
   → baseline.json, lock.json (SHA-256 of every eval file)
builder                  builds on the same branch, may not touch eval files
judge                    gates + weighted score → PASS / FAIL, posted on the PR
```

## Layout

| File | Written by |
| --- | --- |
| `evals/<n>/spec.md` | eval orchestrator |
| `evals/<n>/baseline.json` | eval orchestrator: which tests failed before the build |
| `evals/<n>/lock.json` | `node scripts/eval-lock.mjs lock <n>` |
| `tests/eval-<n>-*.test.ts` | correctness and edge agents (node:test, run by `npm test`) |
| `e2e/eval-<n>*.spec.ts` | edge and e2e agents (Playwright, run by `npx playwright test`) |

The suites stay in the repo after merge, so CI runs every past issue's evals as regression tests.

## Judge rubric

Gates (any fail = FAIL): G1 eval files match the lock · G2 lint, types, build, all tests green ·
G3 no secrets · G4 nothing skipped or disabled to pass · G5 no personal content outside `content/` ·
G6 every criterion has a passing test.

| Score (0-10) | Weight |
| --- | --- |
| Correctness tests passed | 30% |
| Edge tests passed | 20% |
| E2E tests passed | 25% |
| Spec fit (reads the diff; gaming a test = 0) | 15% |
| Code quality | 10% |

PASS = gates pass, all correctness and e2e tests pass, edge >= 90%, total >= 8.0. Flaky tests count as
failed. A test the judge thinks is wrong is "disputed": its writer reviews it once, and any fix needs a
re-lock and a note in spec.md.

## Commands

- `/eval-suite <n>`: write and lock the suite for an issue (build-all does this for you)
- `/eval-suite audit <n>`: grade an issue that is already merged; failures become a fix issue
- `/build-all [max]`: eval suite → builder → CI → judge → merge, issue by issue
