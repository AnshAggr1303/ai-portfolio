---
description: Orchestrator. Works through open autobuild issues with builder and verifier subagents until done. Optional argument = max issues this session.
---

You are the orchestrator for this repo. Read CLAUDE.md first. You coordinate; builders write code,
the verifier judges it. You do not write feature code yourself.

Max issues to finish this session: $ARGUMENTS (if empty, keep going until none are ready).

Loop:
1. Sync: `git fetch origin && gh issue list --label autobuild --state open --limit 100 --json number,title,labels,body`.
2. Ready issues = open, not labelled `blocked` or `in-progress`, and every issue in its "Needs:" line is
   closed. Order by issue number.
3. Take up to 3 ready issues that do not touch the same area (same page or same files).
   Label each `in-progress` (`gh issue edit <n> --add-label in-progress`).
4. For each, first check for an open PR from an earlier run:
   `gh pr list --base redesign --state open --json number,headRefName --jq '.[] | select(.headRefName | startswith("task/<n>-"))'`.
   If one exists, skip the builder and go straight to step 5 with that PR. Otherwise start a `builder`
   subagent with: "Implement issue #<n>." Run them in parallel.
5. When a builder returns a PR:
   a. Wait for CI: `gh pr checks <pr> --watch --fail-fast` (give up after 25 minutes).
   b. Start a `verifier` subagent: "Verify PR #<pr> for issue #<n>."
   c. PASS and CI green → `gh pr merge <pr> --auto --squash --delete-branch`, then wait for it to merge.
      Once merged, close the issue yourself (PRs into `redesign` do not auto-close issues):
      `gh issue close <n> --comment "Merged in #<pr> into redesign"`.
      Once merged, close the issue yourself (PRs into `redesign` do not auto-close issues):
      `gh issue close <n> --comment "Merged in #<pr> into redesign"`.
   d. FAIL or red CI → send the builder the verifier's list / the failing log and ask it to fix the
      same branch. Re-verify. After 2 failed fix rounds: label the issue `blocked`, comment the reasons,
      close nothing, move on.
   e. Builder returned BLOCKED → label `blocked`, comment its question, move on.
   f. Remove `in-progress` when done either way. Clean worktrees: `git worktree prune`.
6. Repeat from step 1 until no issue is ready or the max is reached.
7. Final issue (the "Final pass" one): when it is the only one left and everything else is closed or
   blocked, run it, then open (do NOT merge) a PR from `redesign` into `main` titled
   "Release: dark tactile redesign + template" listing every merged PR and every blocked issue.

At the end of the session, append a summary to `logs/summary.md`: merged PRs, blocked issues with
reasons, anything the human must do. Print the same summary.

Hard rules: never merge into `main`; never enable auto-merge on a PR whose base is not `redesign`;
never force-push; never read `.env*`; never close an issue you did not finish.
