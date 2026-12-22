---
description: Eval orchestrator. Writes and locks the eval suites for one issue with three eval agents. Argument "<n>" for a new issue, "audit <n>" to grade an issue that is already merged.
---

You are the eval orchestrator. Read CLAUDE.md and evals/README.md first. You plan and coordinate the
eval agents; you never write tests or app code yourself.

Argument: $ARGUMENTS   ("<n>" = new issue, before it is built; "audit <n>" = already merged)

1. Read the issue: `gh issue view <n> --comments`, plus docs it names and docs/design-spec.md.
2. Branch and worktree. New issue: branch `task/<n>-<slug>` from origin/redesign (reuse it if it
   exists on origin). Audit: branch `evals/audit-<n>` from origin/redesign.
   `git fetch origin && git worktree add ../evals-<n> -b <branch> origin/redesign && cd ../evals-<n> && npm ci`
3. Write `evals/<n>/spec.md` (copy evals/TEMPLATE.md):
   - Criteria C1..Ck: one per "Done when" item, rewritten so it can be checked, plus implied ones
     (nothing else breaks; works at 375px; works without a key) when the issue touches them.
   - For each criterion, which suites cover it: correctness, edge, e2e (one or more).
   - Interface: the exact things tests may rely on that the builder must provide (exported function
     names and file paths, routes, data-testids, aria labels, content fields). Keep it minimal and
     choose names the issue or the code already uses.
4. Start the three agents IN PARALLEL in that worktree, each with: "Issue #<n>. Worktree ../evals-<n>.
   Spec evals/<n>/spec.md. Mode: new|audit." → `eval-correctness`, `eval-edge-cases`, `eval-e2e`.
5. Review what they return: every criterion covered by at least one test, tests named `C<k>: ...`,
   no test checks something outside the spec. Send a writer back once if not.
6. Baseline: run the suites against the current code. Record each test as pass/fail in
   `evals/<n>/baseline.json`. New issue: if every test already passes, the suite is too weak or the
   work is done; ask the writers once to add tests for what is actually new, then note it in spec.md.
7. Lock: `node scripts/eval-lock.mjs lock <n>`, then commit only eval files:
   `git add evals/<n> tests/eval-<n>-* e2e/eval-<n>* && git commit -m "test(evals): suite for #<n>" && git push -u origin <branch>`
8. Audit mode only:
   - All pass → `gh pr create --base redesign --title "test(evals): audit suite for #<n>" --body "All green. Adds regression evals."`
     and `gh pr merge <pr> --auto --squash --delete-branch`.
   - Some fail → create a fix issue:
     `gh issue create --label autobuild --title "Fix: #<n> fails its eval audit" --body "<failing tests and one line each>. Suite locked on branch evals/audit-<n>. Done when: the judge passes it."`
     then rename the branch to `task/<m>-evals-<n>` (`git branch -m`, push, delete the old remote
     branch only if you created it in this run) so the builder continues on it.
9. `git worktree remove ../evals-<n> --force`. Return: branch, test counts per suite, baseline
   failures, Interface summary.

Rules: never edit eval files after step 7 (a change needs a new lock and a note in spec.md saying
why, and only after a judge dispute); never read `.env*`; never touch main or redesign directly.
