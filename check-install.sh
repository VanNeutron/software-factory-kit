#!/usr/bin/env bash
# Checks that the installed setup in ~/.claude fits together. Run it after ./install.sh --apply.
#   ./check-install.sh            checks ~/.claude and $PROJECTS_DIR/CLAUDE.md (default ~/Projects)
# It changes nothing outside a temporary folder. Exit 0: all checks pass. Exit 1: a check failed.
# It checks the mechanical part only. A contradiction between two rules needs a person or Claude to read them.
set -uo pipefail

C="$HOME/.claude"
PROJECTS="${PROJECTS_DIR:-$HOME/Projects}"
KIT_SKILLS="dev-process ship session-end session-start runner review-code review-ux review-security"
fails=0
pass() { echo "PASS  $1"; }
fail() { echo "FAIL  $1"; fails=$((fails + 1)); }
installed_skill() { [ -f "$C/skills/$1/SKILL.md" ]; }

# 1. The bundles and their dependencies.
for s in dev-process ship session-end review-code review-ux review-security; do
  installed_skill "$s" || fail "core skill '$s' is not installed"
done
[ -f "$C/agents/reviewer.md" ] || fail "the reviewer agent is not installed"
for f in CLAUDE.md settings.json rules/memory-budget.md rules/machine.md hooks/require-green-ci.sh hooks/block-reviewer-git-writes.sh; do
  [ -e "$C/$f" ] || fail "$C/$f is missing"
done
if installed_skill session-start && ! installed_skill runner; then fail "session-start is installed without the runner"; fi
if installed_skill runner && ! installed_skill session-start; then fail "the runner is installed without session-start"; fi
pass "bundle check done"

# 2. Each kit skill that is installed has its frontmatter, with its own name.
for s in $KIT_SKILLS; do
  installed_skill "$s" || continue
  head -1 "$C/skills/$s/SKILL.md" | grep -q '^---$' && grep -q "^name: $s\$" "$C/skills/$s/SKILL.md" \
    || fail "skills/$s/SKILL.md has no frontmatter with 'name: $s'"
done
pass "frontmatter check done"

# 3. No blank of the interview is left.
left="$(grep -ln '{{FILL' "$C/CLAUDE.md" "$C"/rules/*.md "$PROJECTS/CLAUDE.md" 2>/dev/null)"
if [ -n "$left" ]; then fail "blanks are left in: $(echo $left)"; else pass "no {{FILL blank is left"; fi

# 4. No dead reference in the installed instruction files of the kit.
files=("$C/CLAUDE.md" "$C"/rules/*.md "$C/agents/reviewer.md")
for s in $KIT_SKILLS; do installed_skill "$s" && files+=("$C/skills/$s/SKILL.md"); done
[ -f "$C/skills/runner/instructions.md" ] && files+=("$C/skills/runner/instructions.md")
dead=""
for f in "${files[@]}"; do
  [ -f "$f" ] || continue
  # A named skill: `name` skill, the skill `name`, /name. Plugin skills (with a colon) are not checked.
  while IFS=: read -r line name; do
    [ -n "$name" ] || continue
    installed_skill "$name" || dead+="$f:$line: skill '$name' is not installed"$'\n'
  done < <(grep -noE '`/?[a-z0-9-]+` skill|skill `[a-z0-9-]+`' "$f" | sed -E 's/^([0-9]+):.*`\/?([a-z0-9-]+)`.*/\1:\2/')
  # A kit skill named alone in backticks, for example `runner`.
  for s in $KIT_SKILLS; do
    installed_skill "$s" && continue
    while IFS=: read -r line _; do dead+="$f:$line: names '$s', which is not installed"$'\n'; done < <(grep -nE "\`/?$s\`" "$f")
  done
  # A path in ~/.claude. A path with a placeholder or a wildcard is not checked.
  while IFS=: read -r line p; do
    case "$p" in *'<'*|*'*'*) continue ;; esac
    p="${p%[.,;)]}"
    [ -e "$C/${p#\~/.claude/}" ] || dead+="$f:$line: path '$p' does not exist"$'\n'
  done < <(grep -noE '~/\.claude/[A-Za-z0-9_./*<>-]+' "$f")
done
# The commands in settings.json.
while read -r cmd; do
  for p in $(printf '%s' "$cmd" | grep -oE '\$HOME/\.claude/[A-Za-z0-9_./-]+'); do
    [ -e "$HOME/${p#\$HOME/}" ] || dead+="settings.json: the command path '$p' does not exist"$'\n'
  done
done < <(jq -r '.. | objects | .command? // empty' "$C/settings.json" 2>/dev/null)
style="$(jq -r '.outputStyle // ""' "$C/settings.json" 2>/dev/null)"
if [ "$style" = "STE100" ] && [ ! -f "$C/output-styles/ste100.md" ]; then dead+="settings.json: outputStyle STE100 is selected, but output-styles/ste100.md is not installed"$'\n'; fi
if [ -n "$dead" ]; then fail "dead references:"; printf '%s' "$dead" | sed 's/^/      /'; else pass "no dead reference"; fi

# 5. The hooks are configured, and they run. Harmless inputs: a plain command, and a git write by the reviewer.
jq -e . "$C/settings.json" >/dev/null 2>&1 && pass "settings.json is valid JSON" || fail "settings.json is not valid JSON"
merge_cmd="$(jq -r '[.hooks.PreToolUse[]?.hooks[]?.command // empty | select(contains("require-green-ci.sh"))][0] // empty' "$C/settings.json" 2>/dev/null)"
if [ -n "$merge_cmd" ]; then pass "settings.json has the PreToolUse hook require-green-ci.sh"; else fail "settings.json has no PreToolUse hook with require-green-ci.sh"; fi
grep -q 'block-reviewer-git-writes.sh' "$C/agents/reviewer.md" 2>/dev/null \
  && pass "reviewer.md has the hook block-reviewer-git-writes.sh" || fail "reviewer.md has no hook block-reviewer-git-writes.sh"
# The escape switch, by the command line of settings.json. With the escapes off, a --admin merge must go on to the
# check of the pull request; in a folder that is not a repository, gh cannot read it, so the hook warns. A real deny
# needs gh and a pull request with a red check, so it is not tested here.
if [ -n "$merge_cmd" ]; then
  tmp="$(mktemp -d)"
  out="$(cd "$tmp" && printf '%s' '{"tool_input":{"command":"gh pr merge 1 --admin"}}' | sh -c "$merge_cmd" 2>&1)"
  rm -rf "$tmp"
  case "$merge_cmd" in
    *REQUIRE_GREEN_CI_ESCAPES=off*)
      if printf '%s' "$out" | grep -q 'require-green-ci'; then pass "escapes are off: --admin does not pass the merge hook"; else fail "escapes are off in settings.json, but --admin passed the merge hook"; fi ;;
    *)
      if [ -z "$out" ]; then pass "escapes are on: --admin passes the merge hook (as configured)"; else fail "escapes are on, but the merge hook answered: $out"; fi ;;
  esac
fi
out="$(printf '%s' '{"tool_input":{"command":"ls"}}' | "$C/hooks/require-green-ci.sh" 2>&1)"; code=$?
if [ $code -eq 0 ] && [ -z "$out" ]; then pass "require-green-ci.sh allows a command that is not a merge"; else fail "require-green-ci.sh: exit $code, output: $out"; fi
printf '%s' '{"tool_input":{"command":"git status"}}' | "$C/hooks/block-reviewer-git-writes.sh" >/dev/null 2>&1 \
  && pass "block-reviewer-git-writes.sh allows git status" || fail "block-reviewer-git-writes.sh refuses git status"
printf '%s' '{"tool_input":{"command":"git commit -m x"}}' | "$C/hooks/block-reviewer-git-writes.sh" >/dev/null 2>&1
[ $? -eq 2 ] && pass "block-reviewer-git-writes.sh refuses git commit" || fail "block-reviewer-git-writes.sh does not refuse git commit"

# 6. With the night bundle: the runner reads the memory budget of this machine.
if installed_skill runner; then
  tmp="$(mktemp -d)"
  (cd "$tmp" && git init -q && echo ".runner/" > .gitignore)
  st="$(cd "$tmp" && "$C/skills/runner/run" status 2>&1)"
  rm -rf "$tmp"
  if printf '%s' "$st" | grep -q '^Machine: at most'; then pass "runner status: $(printf '%s' "$st" | grep '^Machine:')"
  else fail "runner status does not report a memory budget: $(printf '%s' "$st" | head -3)"; fi
fi

echo
if [ $fails -eq 0 ]; then echo "All checks pass."; exit 0; else echo "$fails check(s) failed."; exit 1; fi
