#!/usr/bin/env bash
# Runs the orchestrator in fresh Claude Code sessions until the autobuild backlog is done.
# Start it with:  caffeinate -dims ./scripts/overnight.sh
set -u

cd "$(dirname "$0")/.."
mkdir -p logs

MAX_ROUNDS=${MAX_ROUNDS:-40}        # hard stop
PER_ROUND=${PER_ROUND:-4}           # issues each session may finish before handing over
NO_PROGRESS_LIMIT=3                 # stop if this many rounds in a row close nothing
WAIT_ON_LIMIT=1800                  # seconds to wait after a usage-limit / error exit

open_count() {
  gh issue list --label autobuild --state open --limit 200 --json number,labels \
    --jq '[.[] | select(([.labels[].name] | index("blocked")) | not)] | length'
}

closed_count() {
  gh issue list --label autobuild --state closed --limit 200 --json number --jq 'length'
}

stale=0
for round in $(seq 1 "$MAX_ROUNDS"); do
  git fetch origin --quiet
  git switch redesign --quiet && git pull --ff-only --quiet

  before=$(open_count)
  closed_before=$(closed_count)
  if [ "$before" -eq 0 ]; then
    echo "$(date '+%F %T') backlog empty, done." | tee -a logs/overnight.log
    break
  fi

  log="logs/round-$(printf '%02d' "$round")-$(date +%H%M).log"
  echo "$(date '+%F %T') round $round: $before open issues" | tee -a logs/overnight.log

  claude -p "/build-all $PER_ROUND" \
    --permission-mode acceptEdits \
    --max-turns 400 \
    --output-format text > "$log" 2>&1
  code=$?

  after=$(open_count)
  closed_after=$(closed_count)
  echo "$(date '+%F %T') round $round exit=$code open: $before -> $after, merged so far: $closed_after" | tee -a logs/overnight.log

  if [ "$code" -ne 0 ]; then
    # Usually a usage limit or a network drop: wait, then carry on.
    echo "  non-zero exit, sleeping ${WAIT_ON_LIMIT}s" | tee -a logs/overnight.log
    sleep "$WAIT_ON_LIMIT"
    continue   # a usage limit or network drop is not "no progress"
  fi

  if [ "$closed_after" -le "$closed_before" ]; then
    stale=$((stale + 1))
    if [ "$stale" -ge "$NO_PROGRESS_LIMIT" ]; then
      echo "  nothing merged in $stale rounds, stopping for a human look." | tee -a logs/overnight.log
      break
    fi
  else
    stale=0
  fi
done

git worktree prune
echo "$(date '+%F %T') finished. See logs/summary.md and the blocked issues." | tee -a logs/overnight.log
