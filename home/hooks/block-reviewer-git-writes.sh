#!/usr/bin/env bash
# PreToolUse hook for the reviewer personas (senior-dev-reviewer, security-analyst,
# ux-designer). Reviewers read, run checks and post comments; they never commit,
# push, merge, rewrite history or change a PR. Exit 2 blocks the Bash call and
# shows the reason to the agent.
set -euo pipefail

cmd="$(jq -r '.tool_input.command // empty')"

# A command word boundary: start of string, whitespace, ; & | ( or a path slash.
b='(^|[[:space:];&|(/])'
if printf '%s' "$cmd" | grep -Eq "${b}git([[:space:]]+-[Cc][[:space:]]+[^[:space:]]+)*[[:space:]]+(commit|push|merge|rebase|tag|cherry-pick|revert)([[:space:]]|$)" \
  || printf '%s' "$cmd" | grep -Eq "${b}gh[[:space:]]+pr[[:space:]]+(merge|close|create|edit|ready|reopen)([[:space:]]|$)"; then
  echo "Blocked: reviewers do not commit, push, merge, rewrite history or change a PR. Report it in the review instead." >&2
  exit 2
fi
exit 0
