# Eval spec: #56 Template hygiene: a clone gets no owner files or build tooling

Mode: new
Source: issue #56, CLAUDE.md "Product rules"

## Criteria

| Id | Criterion (checkable) | Suites |
| --- | --- | --- |
| C1 | `test-intent-analyzer.ts` is gone from the repo root (deleted, or a real test under `tests/`) | correctness |
| C2 | After setup on a fresh clone, `assets/originals/` and every demo-owner picture or document in `public/` (all of `public/` except `placeholder*`) are gone; `public/placeholder*` and `public/me/` remain | correctness, edge |
| C3 | The result is a working starter: content loads, `portfolio.config.ts` points only at files that exist, no content or config refers to a removed file, `/` and `/chat` work at 1280 and 375 px | correctness, e2e |
| C4 | Setup asks, as its last question, whether to remove the agent tooling. Enter (default) or "y" removes every `TOOLING_PATHS` entry; "n" keeps them all. Owner pictures are removed either way | correctness, edge |
| C5 | Nothing the user made is lost: quitting before the last answer changes nothing; declining to replace content removes no owner file; a later second run does not delete pictures the user added or replaced in `public/`, including one named like a demo file (`public/profile.webp`) | edge |
| C6 | The agent tooling stays in this repo and README.md has a "How this was built" section that lists it, naming at least `KIT-README.md`, `backlog/`, `scripts/overnight.sh` and `scripts/create-issues.mjs` | correctness |
| C7 | The `template` job in `.github/workflows/ci.yml` runs `scripts/check-template.mjs` after `make-template.mjs`, not skippable or allowed to fail; the script exits non-zero and names the file when an owner or tooling path is present, and exits 0 on a fresh setup | correctness, edge |
| C8 | `scripts/make-template.mjs` still refuses (deleting nothing) when a path it would delete, including tooling, has changes git has not saved | edge |

## Interface (what tests may rely on; the builder must provide exactly these)

- `scripts/owner-files.mjs` exports two arrays of repo-relative paths (files or folders, no leading
  `./`): `OWNER_PATHS` (includes at least `assets/originals` or `assets`, and covers every non-placeholder
  file tracked in `public/`) and `TOOLING_PATHS` (covers at least `KIT-README.md`, `backlog`,
  `scripts/overnight.sh`, `scripts/create-issues.mjs`, `.claude`, `CLAUDE.md`, `evals`,
  `scripts/eval-lock.mjs`, and the `tests/eval-*` and `e2e/eval-*` files, listed individually or by a
  containing path; globs are not used).
- `scripts/setup.mjs`: `runSetup({ root, input, output })` as today, and `npm run setup` runs it. The
  existing questions keep their order; the tooling question is added after them, contains the word
  "tooling", and takes one line of input.
- `node scripts/check-template.mjs` checks the repo that contains the script.
- `node scripts/make-template.mjs --yes` as today; it removes the tooling too.
- Routes: `/`, `/chat`. data-testid / aria labels: existing only. Content fields: none.

## Safety for tests

Setup and make-template delete files. Run them ONLY in a temporary copy made from `git ls-files`
(never copy `node_modules` or `.next`; symlink `node_modules`), never against the real repo, and delete
the copy afterwards. Never read any `.env*` file; pass `--input` answers with a placeholder key.

## Out of scope

Screenshots in `docs/`, `repoUrl`, LICENSE text. `examples/starter-content/` is unchanged.

## Changes after lock
(none)
