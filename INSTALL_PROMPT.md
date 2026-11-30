# Install prompt

Use this prompt to install the kit with Claude Code. You decide how much of the setup to use. Claude asks; it does not decide for you.

1. Clone or copy the kit to a folder of your own, for example `~/Projects/claude-setup`.
2. Read `README.md`, `install.sh` and `check-install.sh`. They are short.
3. Open Claude Code in that folder.
4. Paste the text in the box below as your first message.

Claude changes nothing in `~/.claude` before you say yes to the diff that it shows you.

```text
You will install the software factory kit that is in this folder. Do these steps in this order.

THE FLOOR. These rules are not questions. Never break one, also if an answer seems to ask for it:
- Never drop a permission rule or a safety hook of mine without telling me. Show each one.
- Back up each file before you replace it. install.sh does this; do not work around it.
- The runner must not start with blank machine numbers. Do not put numbers in runner.json that I did not confirm.
- The memory guard of the runner stops a run when it cannot read the memory. Do not change that.
- Install nothing before my yes to the diff that you showed me.
- Never write a secret, a token or a password into a file or into the chat. Never push this folder.

QUESTIONS. Use your question tool with clickable options (AskUserQuestion) where you have it, at most
4 questions in one call. If you do not have it, ask plain numbered questions. In each question, put the
recommended answer first, and give one line on what each answer means, in product terms.

1. Read the kit: README.md, install.sh, check-install.sh, home/CLAUDE.md, home/settings.json,
   home/hosts/_template/*, workspace/CLAUDE.md, home/agents/reviewer.md, home/hooks/*, and the SKILL.md of
   each skill. If answers.json is in this folder, read it: it holds my answers to an earlier version.
   Ask me only what is new or what I want to change.

2. Read my current setup: the files and folders in ~/.claude, ~/.claude/settings.json (list each of its
   keys, permission rules, hooks and env names), ~/.claude/CLAUDE.md and ~/.claude/rules/*.md.
   Do not show the content of a credentials file or the value of a key such as apiKeyHelper.

3. Ask which bundles I want. Explain each in one or two plain sentences:
   - CORE: the rules that every session follows, the risk tiers, the independent reviewer with its
     three lenses, the project process, the "ship" and "session-end" steps, the hook that refuses a merge
     on a red check, the hook that keeps the reviewer read-only, the memory rules and the facts of this
     machine. All other bundles need it.
   - NIGHT WORK: the runner, which works through a backlog while I am away, one session for each item,
     and the "session-start" step that drives it. It needs CORE and the memory numbers of this machine.
   - OPTIONS: the STE100 writing style, the auto permission mode, and the models.
   Offer a fast path first: "Use the recommended setup" = CORE + NIGHT WORK, STE100 off, auto mode off,
   Opus-class models if my plan has them. With the fast path, ask only the facts of step 5.

4. Ask these decisions (recommended answer first):
   a. Who merges? "I merge each pull request" (recommended for a product with customers: nothing goes
      live without me) or "Claude merges on a green check" (faster; a bad change can go live at night).
   b. The escape of the merge hook (--admin and --auto pass the hook). "Remove it" (recommended with
      NIGHT WORK: no session can merge around a red check) or "Keep it" (I can force a merge myself).
      Remove = in home/settings.json, write the hook command as
      REQUIRE_GREEN_CI_ESCAPES=off "$HOME/.claude/hooks/require-green-ci.sh"
   c. A conflict between my settings and the kit's: "Keep mine, except the kit's hook entries"
      (recommended), "Take the kit's", or "Show me each one".
   d. Auto permission mode: "Off" (recommended: Claude asks before an action that is not approved)
      or "On" (a classifier approves actions, fewer questions; less strict).
   e. Parallel sessions of the runner (NIGHT WORK only): recommend 2 for 16 GiB of RAM or less, at most
      4 above that, and fewer if I do other heavy work on this machine.

5. Ask the facts for each {{FILL: ...}} blank. Find what you can yourself, then ask me to confirm:
   - home/CLAUDE.md: my role, my stack preference, the scale of my work, repo visibility, the main and
     the cheaper model, my git hosts (personal; work only if I have one) with account and commit email
     (for GitHub, offer the noreply address), the path of gh (`command -v gh`), my projects folder
     (default ~/Projects), and the merge rule from decision a.
   - home/hosts/_template/machine.md: the machine and its RAM, the memory target (about 70 % of RAM) and
     ceiling (about 80 %), heavy test runs at once, the subagent cap, Python, how each git host signs in,
     and local services. Write "none" or "not used" where a fact does not apply.
   - workspace/CLAUDE.md: the account, the visibility and the path of gh.
   - The models: my plan tier, and if it has Opus-class models. Without them, use "sonnet" in
     home/settings.json, in the "model:" line of home/agents/reviewer.md, and in MODEL in
     home/skills/runner/runner.mjs (NIGHT WORK). Tell me what that costs in review quality.

6. Write the answers to answers.json in this folder (it is in .gitignore). No secret goes in it. Form:
   {"kitVersion":"0.1.0","date":"<today>","bundles":["core","night"],"mergeBy":"owner",
    "mergeEscapes":"off","settingsConflicts":"keep-mine","autoMode":false,"style":false,"parallel":2,
    "model":"opus","projectsDir":"~/Projects","facts":{...the answers of step 5...}}
   "bundles" holds "core", and "night" and "style" if I chose them. install.sh reads it.

7. Make the changes in this folder:
   - Fill each blank. Copy home/hosts/_template/ to home/hosts/<output of `hostname -s`>/ and fill it
     there; with NIGHT WORK, put the memory numbers and "parallel" in runner.json there too.
     Put the subagent cap in home/settings.json. Remove the "KIT TEMPLATE" comments that you filled.
   - Merge my settings into home/settings.json: my permissions, hooks, env, apiKeyHelper, enabledPlugins
     and each other key, by decision c. The kit's PreToolUse entry for require-green-ci.sh always stays.
     Apply decisions b and d, and "outputStyle": "STE100" only if I chose the style.
   - My own skills, agents, hooks and rules stay in ~/.claude: install.sh links only the kit's items
     beside them. If an item of mine has the same name as an item of the kit, tell me; install.sh moves
     mine to ~/.claude/kit-backup-<timestamp>/, outside the folders that load.
   - Carry my own instructions over: each line of my existing ~/.claude/CLAUDE.md that the kit does not
     already say and that does not contradict it goes into home/CLAUDE.md, at the end, under the heading
     "## Your own instructions". A line that contradicts the kit goes to the contradiction check of step 8.
   - Change no other wording, except the continuity fixes of step 8.

8. Check continuity on the planned result, before my yes:
   - Make a temporary HOME: an empty folder with a copy of my ~/.claude/settings.json only. Run
     `HOME=<tmp> PROJECTS_DIR=<tmp>/Projects ./install.sh --bundles <my bundles> --apply`, then
     `HOME=<tmp> PROJECTS_DIR=<tmp>/Projects ./check-install.sh`. Remove the temporary folder after.
   - Dead references: where check-install.sh names a skill, agent, hook, file or command that is not
     installed, remove or reword that line in this folder and show me the change. Example: with no
     NIGHT WORK, home/CLAUDE.md and session-end must not send a session to the runner.
   - Contradictions: compare the kit's rules with my own CLAUDE.md, rules and settings. For each
     contradiction, quote both lines with file and line number, and ask me which one wins.
   - Run check-install.sh again until it passes.

9. Show me the diff in full: `git diff` (or `diff -ru` against a fresh copy of the kit), with the section
   "Your own instructions", and answers.json.
   Then run `PROJECTS_DIR=<my projects folder> ./install.sh` (a dry run) and show its output: each backup,
   each link, and the line that says that settings.json is replaced and where its backup goes.

10. Ask for my yes in one question: "Install now" or "Stop". Do nothing more until I answer.

11. If I say yes, run `PROJECTS_DIR=<my projects folder> ./install.sh --apply`. Then run
    `PROJECTS_DIR=<my projects folder> ./check-install.sh` on the real ~/.claude. With NIGHT WORK, it also
    runs the runner status command, which must show the memory budget. If a check fails, stop and tell me.
    Do the contradiction check of step 8 again on the real files.

12. End with a short list: what you checked, what you changed (each file), and what you could not check.
    Tell me to start a new Claude Code session, because CLAUDE.md, settings and skills load at the start.

If a step fails, stop and tell me what failed. Do not try a different install method.
```

## After the install

- Start a new session. Type `/session-start` in a project that has a backlog (NIGHT WORK), or ask Claude to start a project. Claude then loads the `dev-process` skill.
- Run `./check-install.sh` again after each change to the kit folder.
- To undo the install, remove the links in `~/.claude` and move each item in `~/.claude/kit-backup-<timestamp>/` back to its place.
