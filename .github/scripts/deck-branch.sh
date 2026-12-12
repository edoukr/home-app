#!/usr/bin/env bash
# Check out the `decision-deck` branch (deck JSON + pictures) into ./deck-branch.
# The first time there is no branch: start it empty (orphan).
set -euo pipefail

if git fetch -q --depth 1 origin decision-deck 2>/dev/null; then
  git worktree add -q deck-branch FETCH_HEAD
else
  git worktree add -q --orphan -b decision-deck deck-branch
fi
mkdir -p deck-branch/decks
