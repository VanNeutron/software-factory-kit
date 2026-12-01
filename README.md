# Software factory kit

Version 0.1.0, 2026-11-29.

This kit is a global Claude Code configuration. With it, Claude Code builds software for you as a small team does: it plans, builds, reviews, merges and reports. You direct the product. You do not write the code.

This is one person's tested setup, not a product. It works for its author every day. It is not tested on other machines, plans or ways of work. Read it, take what helps you, and change the rest.

## Who it is for

- A technical leader who directs the product and does not write the code: a founder, a CTO, a product owner.
- A person who builds prototypes and MVPs, some of them for handoff to a development team.
- A person who wants Claude to work for a long time without questions, and to ask only about product choices, money, secrets and things that are hard to undo.

## What it assumes

- Claude Code, in the desktop app or the CLI. Some parts use the desktop app (see "Limits").
- A Claude plan that allows long sessions, Opus-class models and several subagents at a time. On a smaller plan, the runner and the reviewer cost a lot of usage.
- GitHub, with the `gh` CLI signed in (`gh auth login`).
- `git`, `jq` and Node.js 20 or later on `PATH`. The hooks need `jq` and `gh`. The runner needs `node`.
- macOS. Most parts also work on Linux. The runner uses `osascript` for notifications and `caffeinate` to keep the machine awake, only on macOS. The `run` script adds the Homebrew paths to `PATH`.

## How it works

| Part | What it does |
|---|---|
| `home/CLAUDE.md` | The rules for every session: the objective, six hard limits, the defaults, three risk tiers (Light, Normal, Sensitive), the rules for evidence. |
| `reviewer` agent | One independent, read-only reviewer with a fresh context. It reviews a finished change through lenses: code (always), UX (users see the change), security (Sensitive). |
| `ship` skill | Takes a finished change through branch, pull request, CI, review and merge. |
| `runner` skill | Starts one headless Claude Code session for each backlog item, each in its own git worktree, under a memory budget. It can work through a backlog for a night. |
| `session-start`, `session-end` | Start a session that works through the backlog with the runner, and close a session so that the next one can start from the docs only. |
| `dev-process` skill | The phases of a project, the documentation set and the stack defaults. |
| Hooks | `require-green-ci.sh` refuses `gh pr merge` while a check is red or pending, also with `--admin` or `--auto`. It has no escape. It also refuses a merge whose checks it cannot read, and a merge command that it cannot parse. `block-reviewer-git-writes.sh` stops the reviewer from a commit, a push or a merge. |
| Memory rules | `memory-budget.md` and the `machine.md` of each host stop parallel work from a crash of the machine. |

## Install

Read `INSTALL_PROMPT.md`. It holds one prompt that you paste into Claude Code. Claude reads the kit and your current setup, asks you which bundles and options you want, fills the blanks, checks that the result fits together, shows you the diff and the dry run of `install.sh`, and installs only after your yes.

You select the bundles:

| Bundle | What you get | Needs |
|---|---|---|
| CORE | The rules for each session, the risk tiers, the reviewer with its three lenses, `dev-process`, `ship`, `session-end`, both hooks, the memory rules and the facts of your machine (`machine.md`), the project templates. | — |
| NIGHT WORK | The runner and `session-start`: a backlog done while you are away. | CORE, and valid memory numbers in `runner.json` |
| OPTIONS | The STE100 writing style, the auto permission mode, the models. | CORE |

The fast path, "use the recommended setup", is CORE and NIGHT WORK with the careful options. It asks only the facts. The full setup is the one that the author uses each day and has tested. A partial setup is less tested.

The floor. These rules are not options:
- No setting of yours is dropped or changed without a message. `install.sh` compares each value of your `settings.json` with the kit's file, and each hook by its event, matcher, `if` and command. It stops when one of yours is missing or has another value, and lists each one. Env values and `apiKeyHelper` are compared but not shown. `--accept-dropped` continues on purpose.
- Each file is backed up before a replace.
- The runner does not start with blank machine numbers.
- The memory guard of the runner stops the run when it cannot read the memory.
- Nothing is installed before your yes to the diff that Claude shows you.

**Caution:** `install.sh` replaces `~/.claude/settings.json` with the kit's file and moves yours to `~/.claude/kit-backup-<timestamp>/settings.json`. The interview first merges your keys, rules and hooks into the kit's file.

`install.sh` links each item of the selected bundles into `~/.claude`, one link for each skill, agent, hook and rule. Your own skills, agents, hooks and rules stay beside them. It moves each item that it replaces to `~/.claude/kit-backup-<timestamp>/`, with the same relative path, outside the folders that Claude Code loads. So no second copy of a skill loads. It downloads nothing. With no option, it changes nothing and shows its plan. It reads the bundles from `answers.json`, the record of your answers, so that a later version of the kit asks only what is new.

`check-install.sh` checks the installed setup: each blank is filled, each bundle has what it needs, no installed instruction names a skill, a file or a path that is not installed, each hook runs, and with NIGHT WORK the runner reports the memory budget. The interview runs it before your yes, on a test install, and again after the install.

**Caution:** after the interview, this folder holds your personal facts (your email, your accounts, your machine). Keep it private. Do not push it to a public remote. `.gitignore` keeps `home/hosts/<your host>/` and `answers.json` out of git, but `home/CLAUDE.md` and `workspace/CLAUDE.md` are tracked.

## Optional settings

`home/settings.json` holds only what the kit needs. The author also uses the settings below. JSON has no comments, so they are here. The interview asks about each one.

| Setting | The author's value | What it does, and the risk |
|---|---|---|
| `permissions.defaultMode` | `"auto"` | A classifier approves or refuses each action, so a session asks fewer questions. It is less strict than the default mode. Do not use `bypassPermissions`. The runner sets `auto` for its own sessions in `runner.mjs`. |
| `outputStyle` | `"STE100"` | Selects `home/output-styles/ste100.md`: Simplified Technical English, short sentences, one meaning per word. |
| `hooks.PermissionRequest` | `afplay /System/Library/Sounds/Glass.aiff 2>/dev/null \|\| true` (async) | Plays a sound when Claude asks for a permission. macOS only. |
| `extraKnownMarketplaces` | `anthropic-agent-skills` from GitHub `anthropics/skills` | Adds the public skill marketplace of Anthropic. |
| `tui` | `"fullscreen"` | The full-screen terminal interface. |
| `inputNeededNotifEnabled`, `agentPushNotifEnabled` | `true` | Notifications when a session needs you or an agent finishes. |
| `env.CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` | 3 on 16 GiB, 9 on 36 GiB | The cap for subagents at one time. The interview sets it from your RAM. |
| `model` | `"opus"` | The main model. On a plan without Opus-class models, use `"sonnet"` here, in `home/agents/reviewer.md` and in `MODEL` of `home/skills/runner/runner.mjs`. |

The kit has no `permissions.allow` rules. Add an allow rule only for a command that you understand. A project can add its own rules in its `.claude/settings.json`.

## Limits

- The runner starts headless sessions with `claude -p`. They use your plan usage. One night can use a large part of a weekly limit.
- The memory guard of the runner measures resident memory every 15 seconds. It does not see compressed memory, and it does not run during a long `git` or `gh` call. Set the ceiling below the real limit of your machine.
- `require-green-ci.sh` reads checks with `gh`. On a git host that `gh` cannot read, there is no `gh pr merge`, so the hook does not apply. A pull request with no checks at all passes. The hook sees only `gh` commands: a push to the default branch, or a merge in the web page, passes. It is a substitute for branch protection, not a full guard.
- Some steps use tools of the Claude desktop app: the built-in browser tools in `reviewer.md`, the session tools in `session-end`, Artifacts for procedure pages, and Remote Control for reports on a phone. In the CLI, Claude cannot do a step that needs such a tool. It must skip that step and say so.
- The skills speak of "the owner". That is you. The rules assume one owner for each project.
- The reviewer is one pass with one model. It finds a lot, not everything. A Sensitive change still needs your judgement.
- The kit has no CI of its own. Run `node --test home/skills/runner/runner.test.mjs` before you change the runner.

## File map

| Path | Installs to | What it is |
|---|---|---|
| `home/CLAUDE.md` | `~/.claude/CLAUDE.md` | Template with blanks |
| `home/settings.json` | `~/.claude/settings.json` | Reduced to what the kit needs |
| `home/agents/reviewer.md` | `~/.claude/agents/` | The reviewer (CORE) |
| `home/hooks/` | `~/.claude/hooks/` | The two hooks (CORE) |
| `home/skills/` | `~/.claude/skills/<name>` | `dev-process`, `runner`, `session-start`, `session-end`, `ship`, `review-code`, `review-ux`, `review-security` |
| `home/rules/memory-budget.md` | `~/.claude/rules/` | The memory rules (CORE) |
| `home/hosts/_template/` | Copy to `home/hosts/<hostname -s>/`; its `machine.md` links to `~/.claude/rules/machine.md` | Template with blanks. The runner reads `runner.json` from the folder of the host. |
| `home/output-styles/ste100.md` | `~/.claude/output-styles/` | Optional style |
| `home/templates/project-CLAUDE.md` | `~/.claude/templates/` | The start of each project `CLAUDE.md` |
| `home/templates/CONTRIBUTING.md`, `home/templates/github/` | `~/.claude/templates/` | Starters for a project: `CONTRIBUTING.md`, `.github/workflows/gates.yml`, `.github/PULL_REQUEST_TEMPLATE.md`. Copy `github/` to `.github/` in the project. |
| `workspace/CLAUDE.md` | Copied once to `~/Projects/CLAUDE.md` | The list of the projects of one machine |
| `install.sh` | — | The installer |
| `check-install.sh` | — | The check of the installed setup |
| `answers.json` | — | Your answers to the interview. Made by the interview, not in git. |
| `INSTALL_PROMPT.md` | — | The prompt for the install interview |

## How updates flow

`~/.claude` links to this folder. When you change `~/.claude/CLAUDE.md`, you change the file here. Commit the change in your own private copy. To take a new version of the kit, compare it with your copy and merge by hand. Your filled blanks are in the same files.

## License

MIT. See `LICENSE`.
