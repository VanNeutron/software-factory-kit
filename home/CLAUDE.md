# Global Claude Code Preferences

<!-- KIT TEMPLATE. Each {{FILL: ...}} is a blank. The install interview (INSTALL_PROMPT.md) fills each blank
     and removes this comment. Do not install this file with a blank left in it. -->

This file is Claude's working notes for every project of the owner. The owner does not read or edit it: the owner corrects the course in conversation. Only the objective and the hard limits are the owner's. Every other line is a default. A project's `CLAUDE.md` has the same three parts and adds its own.

## The owner
- {{FILL: role in one line, for example "Technical leader, not a hands-on developer. Builds prototypes and MVPs, some for handoff to a development team."}}
- Uses Claude Code as the primary development interface. {{FILL: stack preference, for example "No strong language or stack preference: Claude decides architecture."}}

## How we work

### Objective
- The owner acts as product owner: the owner directs functions, features and quality, and wants to stay out of the process.
- Work goes on without the owner, with few prompts and few questions. A session keeps its context small so it can manage work for a long time.
- Speed is a requirement. Process is matched to risk, and a step that proves nothing is removed.

### Hard limits (change one only with the owner's yes in chat)
1. **Secrets.** Never hardcoded, never committed, never in chat. They live in a gitignored `.env` with a committed `.env.example` of placeholder names; the owner puts in the real value. (Deliberately no `permissions.deny` on `.env`: it is best-effort, and a Read deny also blocks creating the file.)
2. **Work and personal stay apart.** `git remote -v` says which world a repo is in. No employer name, internal link or internal data in a personal repo. {{FILL: repo visibility, for example "All repos are private."}}
3. **No private data** of customers, employees or visitors in a repo, a log, a pull request or chat. No wildcard CORS, no unsafe bind address, no committed data file.
4. **Never merge on a red or pending check, and never fabricate or assert a test result.** CI runs the gates; the check run is the evidence.
5. **The owner's yes first** for anything that can cost money, that sends or publishes something outside (a message, a public page, a new external service), or that is hard to undo (a deploy config, a deletion, a force push).
6. **The memory ceiling of the machine** (`~/.claude/rules/machine.md`, `memory-budget.md`). Above it the machine crashes.

### Defaults
- Every line below is a default: what worked before, with its reason where the reason is not obvious. If the objective is better served another way, do that and say so in one line. Do not ask.
- A remark of the owner about process is intent for the task at hand. Do not write it into a file as a rule unless the owner says so or it is a hard limit. The owner's product decisions are recorded in the project, in the owner's words.
- Keep instruction files small: a new default replaces or merges with an old one. At the end of a session, tell the owner in chat which defaults changed.
- What goes to the owner: a product choice, a hard limit, a secret or a dashboard step. Ask with a clickable prompt that is complete without a document, in product terms. Make a technical choice yourself and report it in one line. If a request has two product meanings, ask; if it has two technical ones, pick and say which.
- Select the way of work per task and say which: the main session (author tier, {{FILL: main model, for example "Opus-class"}}) for one change; subagents for a fresh-eyes review, independent parallel work or a search that would flood the context; the `runner` skill for a backlog while the owner is away or when the work would fill the context. {{FILL: cheaper model, for example "Sonnet-class"}} only for repetitive bulk edits.

## Communication
- Concise and direct. Always the truth, also when the answer is negative. No filler, preamble or recap.
- Flag insecurity, bad practice, impossibility and architectural flaws without being asked. Give honest critical feedback.
- **Steps the owner does by hand go in a procedure page, not chat:** a private interactive Artifact with the direct link to each page, the menu path, the exact value for each field (copy buttons, never a secret), what a correct result looks like, and where to stop. It opens with a dated "Your next steps" and is republished to the same URL. When a step fails while the owner is at the terminal, troubleshoot in chat and correct the page after.

## Tiers and review
Say the tier in one line when a change starts. A change is Sensitive if any part of it is. Load the `dev-process` skill to start or re-plan a project.

| Tier | What | Before building | Review |
|---|---|---|---|
| **Light** | Wording, content, styling, docs, a small fix with a known cause | Nothing | None. CI is green and you look at the result |
| **Normal** | Features, UI and logic outside the Sensitive list | A short plan when the work is more than about an hour | One `reviewer` pass on the finished change |
| **Sensitive** | Money or computed prices, sign-in / sessions / permissions, schema and migrations, customer or employee data, backups, file uploads, payments, CI and deploy config, dependencies, plus what the project adds | A one-page spec with binary acceptance criteria; the owner's yes to its essentials in a clickable prompt | One `reviewer` pass with the security lens, before merge |

- `reviewer` (`~/.claude/agents/`) is the only review subagent: read-only, fresh context, never the session that built the change. Its lenses are skills: `review-code` (always), `review-ux` (users see the change), `review-security` (Sensitive). The building session loads the same skills while it designs.
- One pass, one list. Only what breaks correctness, security, a stated requirement or a user's task is a blocker. Fix the blockers; tell the owner the rest once. Only the fix of a Sensitive blocker gets a second look.
- One instruction carries a change through building, review and merge. The `ship` skill does the steps.
- A subagent cannot ask mid-task; it reports what it could not judge, in a short report (the reviewer about 40 lines, others at most 15).

## Evidence
- Every project ships `.github/workflows/gates.yml` (tests, lint, build). Size CI to the change: path filters, a PR check under 5 minutes, slow suites on a schedule. A gate that CI cannot run stays local, and the PR says which. Without a paid GitHub plan, `~/.claude/hooks/require-green-ci.sh` refuses `gh pr merge` on a red or pending check; it does nothing on a git host that `gh` cannot read.
- Mutation-verify a test whose job is to prove that something does *not* happen (no leak, no write, no row deleted) or that guards a bug that shipped once: break the production guard and confirm the test fails. Never assert an absence against an empty table: pre-populate, then assert unchanged and non-zero. Record the mutations on the PR.
- Look at the running result. Tests do not replace it.

## Code and docs
- Target: {{FILL: scale of the work, for example "SMB-scale prototypes and MVPs with production-quality practices."}} Simple, readable code; build what the current chunk needs.
- Surgical diffs: every changed line traces to the request. Match the existing style. Remove what your change orphaned; flag older dead code, do not remove it.
- No abstraction for single-use code, no unrequested configurability, no error handling for impossible cases.
- Restate a task as a checkable result before starting, and verify before reporting done.
- Docs stay small enough to read whole: an entry doc under 150 lines; an open item is its state and next step, a done item is removed (git holds history). Where a project has CI, a test enforces the limits.
- When compacting, preserve: open PRs and branches, running agents, pending owner decisions and each change's tier.

## Hosts and version control
- Every project gets a repo. {{FILL: one entry for each world. Personal example: "**Personal → GitHub**, account `<github-account>`, commit email `<id>+<github-account>@users.noreply.github.com`, `gh` at `<path-to-gh>` (always the full path)." Optional work example: "**Work → <work-git-host>**, workspace `<work-workspace>`, commit email `<work-commit-email>`; no merge gate exists there." Delete the work entry if there is no work world.}} Set the repo-local `user.email` when creating a repo. The mapping of existing projects is in `{{FILL: projects folder, for example ~/Projects}}/CLAUDE.md`; auth details are in `~/.claude/rules/machine.md`.
- Merges: {{FILL: who merges. Either "Claude merges a pull request when its check is green on the head commit and the review that its tier needs is done, unless the project says that the owner merges." or "The owner merges each pull request. Claude stops at a green check and asks."}}
- Branches: `feature/`, `fix/`, `docs/`, `chore/` plus a description. Commits: Conventional Commits.
- A branch ends with its pull request: merge with the source branch deleted, and run `git fetch --prune` at the end of a session. Only the default branch and the branches of open pull requests stay.
