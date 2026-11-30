#!/usr/bin/env bash
# PreToolUse hook: refuse `gh pr merge` while the PR's CI is not green.
#
# Why this exists: CI *running* is not CI *blocking*. Branch protection is the
# normal enforcement, but it requires GitHub Pro on private repositories, so on
# a free plan nothing stops a red PR being merged. This hook is the substitute —
# the harness runs it, so it does not depend on anyone (human or agent)
# remembering to check first.
#
# Deliberately precise rather than paranoid: it denies only when it can
# positively determine the checks are not green. If status cannot be read (not a
# repo, no PR, gh error) it allows and warns, so it never produces a false block.
#
# Escape hatches, both explicit:
#   gh pr merge --admin   -> allowed (unambiguous "I mean it")
#   gh pr merge --auto     -> allowed (auto-merge already waits for checks)
# Set REQUIRE_GREEN_CI_ESCAPES=off (for example in the "env" block of settings.json) to turn both off.
set -uo pipefail

payload=$(cat)
cmd=$(printf '%s' "$payload" | jq -r '.tool_input.command // ""')

# Belt and braces: settings.json also filters with `if`, but a hook that fires
# on every Bash call must be certain before doing anything.
case "$cmd" in
  *"gh pr merge"*) ;;
  *) exit 0 ;;
esac

if [ "${REQUIRE_GREEN_CI_ESCAPES:-on}" != off ]; then
  case "$cmd" in
    *--admin*|*--auto*) exit 0 ;;
  esac
fi

allow_with_warning() {
  jq -cn --arg m "$1" '{systemMessage: $m}'
  exit 0
}

deny() {
  jq -cn --arg r "$1" '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: $r
    }
  }'
  exit 0
}

GH=/opt/homebrew/bin/gh
[ -x "$GH" ] || GH=$(command -v gh) || allow_with_warning "require-green-ci: gh not found; merge not verified."

# An explicit PR number/URL in the command wins; otherwise gh infers from the branch.
target=$(printf '%s' "$cmd" | sed -n 's/.*gh pr merge[[:space:]]\{1,\}\([^[:space:]-][^[:space:]]*\).*/\1/p')

if ! rollup=$("$GH" pr view ${target:+"$target"} --json number,statusCheckRollup 2>/dev/null); then
  allow_with_warning "require-green-ci: could not read PR checks; merge not verified."
fi

number=$(printf '%s' "$rollup" | jq -r '.number // "?"')

# Normalise both node shapes the rollup can contain: CheckRun (status/conclusion)
# and StatusContext (state).
read -r total bad pending <<EOF
$(printf '%s' "$rollup" | jq -r '
  [ (.statusCheckRollup // [])[] |
    if .__typename == "StatusContext"
    then {name: (.context // "status"), s: (.state // "")}
    else {name: (.name // "check"),
          s: (if (.status // "") == "COMPLETED" then (.conclusion // "") else (.status // "") end)}
    end
  ] as $c
  | [ $c | length,
      ([$c[] | select(.s | IN("FAILURE","ERROR","CANCELLED","TIMED_OUT","ACTION_REQUIRED","STARTUP_FAILURE"))] | length),
      ([$c[] | select(.s | IN("IN_PROGRESS","QUEUED","PENDING","WAITING","REQUESTED","EXPECTED"))] | length)
    ] | @tsv')
EOF

# No checks configured at all — nothing to verify, so nothing to block.
[ "${total:-0}" -eq 0 ] && exit 0

if [ "${bad:-0}" -gt 0 ]; then
  failing=$(printf '%s' "$rollup" | jq -r '
    [ (.statusCheckRollup // [])[] |
      if .__typename == "StatusContext"
      then {name: (.context // "status"), s: (.state // "")}
      else {name: (.name // "check"),
            s: (if (.status // "") == "COMPLETED" then (.conclusion // "") else (.status // "") end)}
      end
      | select(.s | IN("FAILURE","ERROR","CANCELLED","TIMED_OUT","ACTION_REQUIRED","STARTUP_FAILURE"))
      | "\(.name)=\(.s)" ] | join(", ")')
  deny "CI is not green on PR #${number}: ${failing}. Fix it and let the checks pass — do not merge red."
fi

if [ "${pending:-0}" -gt 0 ]; then
  hint=", or use --auto to merge when it passes"
  [ "${REQUIRE_GREEN_CI_ESCAPES:-}" = "off" ] && hint=""
  deny "CI is still running on PR #${number} (${pending} of ${total} checks incomplete). Wait for it (\`gh run watch\`)${hint}."
fi

exit 0
