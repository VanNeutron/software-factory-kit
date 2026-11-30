# CLAUDE.md

<!-- Copy to the root of your repository and commit it — the whole team's Claude
     sessions load it. Start under 60 lines; grow it only from real corrections.
     Copy this FIRST, then run /init: with a CLAUDE.md already present it suggests
     improvements instead of overwriting, so it fills in your real build and test
     commands and leaves this structure intact. The other way round, you hand-merge. -->

## What This Is
<!-- One paragraph, plain language: what the project does and who it's for. -->
- Devices: <!-- the devices and screen sizes the product serves, e.g. "desktop only, 1366–1920 px". Designs and reviews check only these. -->

## How we work
<!-- The same three parts as ~/.claude/CLAUDE.md. This file is Claude's working notes: the owner
     does not read it and corrects the course in conversation. -->
### Objective
<!-- Two or three lines: what the owner wants from this project and from the way of work. -->

### Hard limits (change one only with the owner's yes in chat)
<!-- Only what is costly or cannot be undone HERE, on top of the global list. Keep it under eight lines. -->
- Never commit: <!-- e.g., .env files, data exports, anything in /secrets -->
- The owner's yes first: <!-- e.g., schema changes, new dependencies, a deploy, anything that costs money -->

### Defaults
<!-- Everything else in this file is a default: a session departs from one when the objective is
     better served, and says so in one line. A new default replaces an old one. -->

## Read first
<!-- Ordered, and say which ones hold decisions and which are background. -->
1. The spec for the change, when it has one (a Sensitive change always has one)
2. <!-- e.g. docs/DATA_MODEL.md — binding: every field name, type, and rule -->
3. <!-- e.g. docs/ARCHITECTURE.md — background: why it's shaped the way it is -->

## Commands
<!-- The exact commands, not descriptions. These are the highest-value lines in the file. -->
- Install: `<command>`
- Run locally: `<command>`
- Test: `<command>`
- Lint/format: `<command>`

## What counts as proof it works
<!-- Agents have reported tests they never ran. Decide what you'll accept as evidence
     now — not later, while you're looking at a confident summary. -->
- The check that decides: `<command>`
- Never accept pasted output as proof. Read the CI check run on the exact head, or re-run it yourself.
- Must be run by hand, and why: <!-- e.g. needs real data, so nothing can automate it -->

## Structure
<!-- Only what's non-obvious. Five lines max — Claude can read the tree itself. -->
- `src/…` — <!-- what lives here -->
- `docs/…` — <!-- what lives here -->

## Conventions
<!-- Only rules a linter/formatter does NOT already enforce. Be concrete:
     "API handlers live in src/api/handlers/" beats "keep files organized". -->

## Sensitive here
<!-- Your standing review rules live in ~/.claude/CLAUDE.md and apply to every project.
     This section only ADDS to the generic list there (sign-in, personal data, payments,
     file uploads), so a change to these paths is Sensitive in THIS repo and gets the security lens.
     Leave it out entirely if the generic list already covers you — you still get reviewed. -->
- <!-- e.g., anything that reads or writes customer records, or could put one in a log -->

<!-- If this repo is also worked on by other AI tools (Cursor, Copilot, Codex),
     consider putting the content above in AGENTS.md instead, and making this
     file a single line: @AGENTS.md -->
