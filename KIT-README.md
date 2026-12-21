# Autobuild kit

Copy everything in this folder into the root of the ai-portfolio repo on the `redesign` branch.
Full plan and setup steps: the "Portfolio overnight build plan" doc.

| Path | What it is |
| --- | --- |
| `CLAUDE.md` | Rules every Claude Code session reads first (branches, safety, design, template) |
| `.claude/commands/build-all.md` | The orchestrator. Run `/build-all` (optionally `/build-all 1`) |
| `.claude/agents/builder.md` | Worker: one issue → branch → code → checks → PR into `redesign` |
| `.claude/agents/verifier.md` | Read-only reviewer: PASS/FAIL against the issue's "Done when" list |
| `.github/workflows/ci.yml` | Required check `ci` (lint, types, build, tests, e2e, secret scan) + template job |
| `backlog/issues.json` | The 28 issues, with dependencies and acceptance criteria |
| `scripts/create-issues.mjs` | Creates labels and issues from the backlog: `node scripts/create-issues.mjs` |
| `scripts/overnight.sh` | Runs the orchestrator in fresh sessions until the backlog is done |
| `docs/design-spec.md` | The approved design, written out for the agents |
| `docs/reference/` | Working code for the glass project cards and the fluid cursor |
| `public/brand/` | Your drawn logo, black (light backgrounds) and white (dark) |

`.claude/settings.json` is the command allowlist for unattended runs. Read it before the first night
and add anything the dry run asked you to approve.

`logs/` is where the overnight script writes; add `logs/` to `.gitignore`.
