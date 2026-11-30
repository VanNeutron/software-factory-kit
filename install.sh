#!/usr/bin/env bash
# Installs the selected bundles of the kit into ~/.claude, by one symbolic link for each item.
#
#   ./install.sh                         shows what it will do, and changes nothing
#   ./install.sh --apply                 does it
#   --bundles core,night,style           the bundles; the default is the "bundles" list in answers.json, else core
#   --accept-dropped                     continue although your settings.json has a rule or hook that the kit's lacks
#
# Bundles: core (the rules, the reviewer, the merge hook), night (the runner and session-start; needs core),
# style (the STE100 writing style). Read README.md.
# Before it replaces a file or a link, it moves it to ~/.claude/kit-backup-<timestamp>/ with the same relative path,
# outside the folders that Claude Code loads. It never deletes.
# Your own skills, agents, hooks and rules stay where they are. It downloads nothing and runs no other script.
set -euo pipefail

KIT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
C="$HOME/.claude"
STAMP="$(date +%Y%m%d%H%M%S)"
BK="$C/kit-backup-$STAMP"
HOST="$(hostname -s)"
PROJECTS="${PROJECTS_DIR:-$HOME/Projects}"
APPLY=no; ACCEPT_DROPPED=no; BUNDLES=""
while [ $# -gt 0 ]; do
  case "$1" in
    --apply) APPLY=yes ;;
    --accept-dropped) ACCEPT_DROPPED=yes ;;
    --bundles) BUNDLES="${2:-}"; shift ;;
    *) echo "Unknown option: $1"; exit 2 ;;
  esac
  shift
done

say() { echo "$1"; }
stop() { say "STOP: $1"; exit 1; }
do_it() { if [ "$APPLY" = yes ]; then "$@"; fi; }

command -v jq >/dev/null 2>&1 || stop "jq is not on PATH. The hooks and this script need it."
if [ -z "$BUNDLES" ] && [ -f "$KIT/answers.json" ]; then BUNDLES="$(jq -r '(.bundles // []) | join(",")' "$KIT/answers.json")"; fi
BUNDLES="${BUNDLES:-core}"
has() { case ",$BUNDLES," in *",$1,"*) return 0 ;; *) return 1 ;; esac; }
has core || stop "the bundle 'core' is necessary. The other bundles need it."
for b in ${BUNDLES//,/ }; do case "$b" in core|night|style) ;; *) stop "unknown bundle '$b'." ;; esac; done

# The floor. These checks are not options.
HOSTDIR="$KIT/home/hosts/$HOST"
[ -f "$HOSTDIR/machine.md" ] || stop "no host folder for '$HOST'. Copy home/hosts/_template to home/hosts/$HOST and fill it first."
blanks="$(grep -l '{{FILL' "$KIT/home/CLAUDE.md" "$HOSTDIR/machine.md" "$KIT/workspace/CLAUDE.md" 2>/dev/null || true)"
[ -z "$blanks" ] || stop "these files still have {{FILL: ...}} blanks. Do the interview in INSTALL_PROMPT.md first: $blanks"
jq -e . "$KIT/home/settings.json" >/dev/null || stop "home/settings.json is not valid JSON."
if has night; then
  jq -e '.parallel >= 1 and .memoryTargetGb > 0 and .memoryCeilingGb >= .memoryTargetGb' "$HOSTDIR/runner.json" >/dev/null 2>&1 \
    || stop "home/hosts/$HOST/runner.json has no valid memory numbers. The runner does not start without them."
fi
if ! has style && [ "$(jq -r '.outputStyle // ""' "$KIT/home/settings.json")" = "STE100" ]; then
  stop "home/settings.json selects the STE100 style, but the bundle 'style' is not selected."
fi
for dir in agents hooks skills rules templates output-styles; do
  if [ -L "$C/$dir" ]; then stop "$C/$dir is a link to another folder. Make it a real folder first, or tell Claude how to merge it."; fi
done

# Your settings.json: the kit's file replaces it, so each rule, hook and key of yours must be in the kit's file.
if [ -e "$C/settings.json" ] && [ "$(readlink "$C/settings.json" || true)" != "$KIT/home/settings.json" ]; then
  # Each setting of yours as one line "path = value", and each hook as one line with its event, matcher, if and
  # command. A line of yours that is not in the kit's file is dropped or changed. Env values and apiKeyHelper are
  # compared but not printed, because they can hold a secret.
  dropped="$(jq -rn --slurpfile old "$C/settings.json" --slurpfile new "$KIT/home/settings.json" '
    def hooks(s): [s.hooks // {} | to_entries[] | .key as $e | .value[]? | (.matcher // "") as $m | .hooks[]?
      | {k: "hooks.\($e) matcher=\($m) if=\(.if // "") command=\(.command // "")", v: ""}];
    def leaves(s): [s | del(.hooks) | paths(scalars) as $p
      | {k: ($p | map(if type == "number" then "[]" else tostring end) | join(".")), v: (getpath($p) | tostring)}];
    def all(s): hooks(s) + leaves(s);
    (all($old[0]) - all($new[0]))[]
    | if (.k | startswith("env.")) or .k == "apiKeyHelper" then "\(.k) (value differs or is missing; not shown)"
      elif .v == "" then .k else "\(.k) = \(.v)" end')" || stop "$C/settings.json is not valid JSON. Correct it first."
  say "REPLACE:   $C/settings.json is replaced by the kit's file. Your file goes to $BK/settings.json."
  if [ -n "$dropped" ]; then
    say "These settings of yours are missing or have another value in home/settings.json:"
    printf '%s\n' "$dropped" | sed 's/^/           /'
    [ "$ACCEPT_DROPPED" = yes ] || stop "merge them into home/settings.json, or run again with --accept-dropped if you drop them on purpose."
  fi
fi

link() {
  local src="$1" dst="$2"
  if [ -L "$dst" ] && [ "$(readlink "$dst")" = "$src" ]; then say "ok:        $dst"; return; fi
  if [ -e "$dst" ] || [ -L "$dst" ]; then
    local rel="${dst#$C/}"
    say "backup:    $dst -> $BK/$rel"
    do_it mkdir -p "$(dirname "$BK/$rel")"
    do_it mv "$dst" "$BK/$rel"
  fi
  say "link:      $dst -> $src"
  do_it ln -s "$src" "$dst"
}

[ "$APPLY" = yes ] || say "DRY RUN. Nothing changes. Add --apply to do these steps. Bundles: $BUNDLES"
do_it mkdir -p "$C/agents" "$C/hooks" "$C/skills" "$C/rules" "$C/templates"

# core
link "$KIT/home/CLAUDE.md"     "$C/CLAUDE.md"
link "$KIT/home/settings.json" "$C/settings.json"
link "$KIT/home/agents/reviewer.md" "$C/agents/reviewer.md"
for h in require-green-ci.sh block-reviewer-git-writes.sh; do link "$KIT/home/hooks/$h" "$C/hooks/$h"; done
for s in dev-process ship session-end review-code review-ux review-security; do link "$KIT/home/skills/$s" "$C/skills/$s"; done
for t in "$KIT"/home/templates/*; do link "$t" "$C/templates/$(basename "$t")"; done
link "$KIT/home/rules/memory-budget.md" "$C/rules/memory-budget.md"
link "$HOSTDIR/machine.md" "$C/rules/machine.md"

# night
if has night; then
  for s in runner session-start; do link "$KIT/home/skills/$s" "$C/skills/$s"; done
fi

# style
if has style; then
  do_it mkdir -p "$C/output-styles"
  link "$KIT/home/output-styles/ste100.md" "$C/output-styles/ste100.md"
fi

# The workspace file lists the projects of this machine. Copy it once; never replace it.
if [ -e "$PROJECTS/CLAUDE.md" ]; then
  say "keep:      $PROJECTS/CLAUDE.md (it is there already; not changed)"
else
  say "copy:      $KIT/workspace/CLAUDE.md -> $PROJECTS/CLAUDE.md"
  do_it mkdir -p "$PROJECTS"
  do_it cp "$KIT/workspace/CLAUDE.md" "$PROJECTS/CLAUDE.md"
fi
[ -d "$BK" ] && say "Backups are in $BK."
say "done. Then run ./check-install.sh."
