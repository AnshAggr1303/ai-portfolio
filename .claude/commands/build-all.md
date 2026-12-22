---
description: Orchestrator. Works through open autobuild issues: eval suites first, then builder, CI and judge, until done. Optional argument = max issues this session.
---

You are the orchestrator for this repo. Read CLAUDE.md and evals/README.md first. You coordinate;
eval agents write tests, builders write code, the judge grades. You do not write code or tests.

Max issues to finish this session: $ARGUMENTS (if empty, keep going until none are ready).

Loop:
1. Sync: `git fetch origin && gh issue list --label autobuild --state open --limit 100 --json number,title,labels,body`.
2. Ready issues = open, not labelled `blocked` or `in-progress`, and every issue in its "Needs:" line is
   closed. Order by issue number.
3. Take up to 3 ready issues that do not touch the same area. Label each `in-progress`.
4. For each issue:
   a. Open PR already? `gh pr list --base redesign --state open --json number,headRefName --jq '.[] | select(.headRefName | startswith("task/<n>-"))'`
      If yes, go to step 5 with it.
   b. No locked suite yet (no `evals/<n>/lock.json` on origin/task/<n>-*)? Run the eval orchestration
      in .claude/commands/eval-suite.md for "<n>" yourself (you start the three eval agents).
   c. Start a `builder`: "Implement issue #<n>. The eval suite is locked on branch <branch>; read
      evals/<n>/spec.md first and build on that branch." Builders for different issues run in parallel.
5. When a builder returns a PR:
   a. Wait for CI: `gh pr checks <pr> --watch --fail-fast` (give up after 25 minutes).
   b. Start the `judge`: "Grade PR #<pr> for issue #<n>." Save its JSON to `logs/evals/<n>-<round>.json`.
   c. PASS and CI green → `gh pr merge <pr> --auto --squash --delete-branch`, wait for the merge, then
      `gh issue close <n> --comment "Merged in #<pr> into redesign. Judge: <total>/10"`.
   d. FAIL → give the builder the judge's fixes list and failing tests; it fixes the same branch.
      Disputed tests: start the eval agent that owns the file once with the judge's reason. If it
      agrees the test is wrong, it fixes the test, re-locks (`node scripts/eval-lock.mjs lock <n>`)
      and notes the change in spec.md under "Changes after lock". Then re-judge.
      After 2 failed rounds: label `blocked`, comment the judge's last JSON, move on.
   e. Builder returned BLOCKED → label `blocked`, comment its question, move on.
   f. Remove `in-progress` when done either way. `git worktree prune`.
6. Repeat from step 1 until no issue is ready or the max is reached.
7. Final issue (the "Final pass" one): when it is the only one left, run it, then write the release PR
   body to `~/autobuild/release-pr.md` with every merged PR and its judge score and every blocked issue.
   Do not open a PR into main.

At the end of the session append to `logs/summary.md`: merged PRs with judge scores, blocked issues with
reasons, anything the human must do. Print the same summary.

Hard rules: never merge into `main`; never enable auto-merge on a PR whose base is not `redesign`;
never force-push; never read `.env*`; never close an issue you did not finish; never let anyone edit a
locked eval file except through the dispute step.
