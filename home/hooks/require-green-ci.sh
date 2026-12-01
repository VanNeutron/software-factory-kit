#!/usr/bin/env bash
# PreToolUse hook: refuse `gh pr merge` while the PR's CI is not green.
#
# Why this exists: CI *running* is not CI *blocking*. Branch protection is the
# normal enforcement, but it requires GitHub Pro on private repositories, so on
# a free plan nothing stops a red PR being merged. This hook is the substitute —
# the harness runs it, so it does not depend on anyone (human or agent)
# remembering to check first.
#
# It denies when the checks are red or pending, and also when it cannot read
# them: if gh cannot read the PR, `gh pr merge` on that PR cannot work either.
# A PR with no checks at all passes.
#
# No escape: `gh pr merge --admin` and `gh pr merge --auto` get the same check as
# every other merge. Nothing is ever merged on a red or pending check.
set -uo pipefail

payload=$(cat)
cmd=$(printf '%s' "$payload" | jq -r '.tool_input.command // ""')

# Fast exit for each Bash call that cannot merge. The match is loose on purpose
# (`gh -R o/r pr merge`, two spaces, a chain): what passes here is checked below.
case "$cmd" in
  *gh*merge*) ;;
  *) exit 0 ;;
esac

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

form="Merge with a command of its own: gh pr merge <number> [flags], with no cd, no env prefix and no chain."
# Quoted values (a subject, a body) become one word, in one pass from the left.
# A new line ends a command, as `;` does. Then the spaces are made single.
flat=$(printf '%s' "$cmd" | tr '\n\t' '; ' | sed -E "s/'[^']*'|\"([^\"\\\\]|\\\\.)*\"/Q/g; s/ +/ /g; s/^[ ;]+//; s/[ ;]+$//")
printf '%s' "$flat" | grep -Eq '(^|[^[:alnum:]_.-])gh( [^ ;&|]+)* api [^;&|]*pulls/[^ ;&|]*/merge' \
  && deny "require-green-ci: a merge through gh api is not checked. ${form}"
n=$(printf '%s' "$flat" | grep -o 'gh pr merge' | wc -l | tr -d ' ')
# Any other form of a gh merge (`gh -R o/r pr merge`, two merges in one command).
if printf '%s' "$flat" | grep -Eq '(^|[^[:alnum:]_.-])gh( [^ ;&|]+)* merge([ ;&|)]|$)'; then
  [ "$n" = 1 ] || deny "require-green-ci: this merge command cannot be checked. ${form}"
elif [ "$n" = 0 ]; then
  exit 0
fi
# The merge must be the whole command, so that the hook checks the same repo and
# PR that gh merges: no cd before it, no GH_REPO=, no chain, no subshell.
printf '%s' "$flat" | grep -Eq '^gh pr merge[^;&|`$()<>]*$' \
  || deny "require-green-ci: this merge command cannot be checked. ${form}"
# Read the checks in the folder of the session, where the merge runs.
dir=$(printf '%s' "$payload" | jq -r '.cwd // ""')
[ -n "$dir" ] && { cd "$dir" 2>/dev/null || deny "require-green-ci: cannot enter $dir to read the checks."; }

GH=/opt/homebrew/bin/gh
[ -x "$GH" ] || GH=$(command -v gh) || deny "require-green-ci: gh not found; the checks cannot be read."

# The arguments of the merge, up to the end of its command. The first word that
# is not a flag (or the value of a flag) is the PR; without one, gh uses the PR
# of the current branch, as `gh pr merge` does.
args=$(printf '%s' "$flat" | sed -E 's/.*gh pr merge//; s/[;&|)].*//')
target=""; repo=""; want=""
for w in $args; do
  case "$want" in
    repo) repo="$w"; want=""; continue ;;
    skip) want=""; continue ;;
  esac
  case "$w" in
    -R|--repo) want=repo ;;
    --repo=*) repo="${w#--repo=}" ;;
    -R?*) repo="${w#-R}" ;;
    -t|--subject|-b|--body|-F|--body-file|-A|--author-email|--match-head-commit) want=skip ;;
    -*) ;;
    *) [ -z "$target" ] && target="$w" ;;
  esac
done

if ! rollup=$("$GH" pr view ${target:+"$target"} ${repo:+-R "$repo"} --json number,statusCheckRollup 2>/dev/null); then
  deny "require-green-ci: could not read the checks of the PR. ${form}"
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
  deny "CI is still running on PR #${number} (${pending} of ${total} checks incomplete). Wait for it (\`gh run watch\`)."
fi

exit 0
