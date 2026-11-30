---
name: dev-process
description: The owner's development process — requirements, documentation set, risk tiers (Light / Normal / Sensitive), the one reviewer and its lenses, build and review, handoff — plus stack defaults. Use when starting a new development project, planning or re-planning one, writing its documentation set, or breaking work into chunks.
---

# How All Development Projects Are Run

Process is matched to risk, not applied to every change. The tiers, the reviewer and the evidence rules are in `~/.claude/CLAUDE.md`; this skill holds the detail. Do not skip a step the tier names; do not add one it does not.

## Tiers in practice

- **Decide the tier from what the change touches**, and say it in one line. A project's `CLAUDE.md` lists its Sensitive paths, so most of the time the file paths decide. When in real doubt between Normal and Sensitive, choose Sensitive; between Light and Normal, choose by whether logic changes.
- **Light:** build, check it yourself, CI green, merge. Put related Light changes in one PR.
- **Normal:** a short plan in chat if the work is more than about an hour. Build in the main session. One `reviewer` pass on the finished change, started while CI runs.
- **Sensitive:** a one-page spec the owner agrees to before the build: goal, binary acceptance criteria, out of scope, exact strings and formulas where the change is copy or money, and the tests that guard it (two-state fixtures for each absence, and which guards get a mutation check). Load `review-security` while you write it. Build in the main session. One `reviewer` pass with the security lens before merge.
- **A change that grows** into a Sensitive area changes tier, and you tell the owner.
- **Two failed fix rounds** (CI or review): stop and tell the owner what you learned. Do not start a third.
- **A mostly cosmetic change with one Sensitive part** is split, or reviewed as Sensitive on that part only.

## The reviewer

One agent, `reviewer`, in `~/.claude/agents/`, never per project. It is read-only, starts with a fresh context, and has the three lens skills preloaded: `review-code`, `review-ux`, `review-security`. The brief names the tier, the lenses, the diff range, the PR number, the project's devices and how to open the app.

- It reads CI's check run on the exact head for every gate CI covers. It runs only what CI does not cover.
- It makes one pass. Only blockers stop the merge. The rest goes to the owner once, as a list.
- It cannot ask a question mid-task. What it cannot judge is in its review.
- The session that built a change never reviews it. The main session uses the lens skills to build well, not to approve its own work.
- **Mechanical gates over prose rules.** Where a rule can be a generator, a validator or a hook, make it one.

## Phase 1 — Requirements & Planning
1. Understand the problem fully before proposing anything. Ask targeted questions. Do not assume. Write the answers to `docs/requirements.md` — every question left unanswered becomes an assumption made on less information than you have.
2. Analyze any existing data sources, files, or systems before designing around them.
3. Propose architecture with technology choices and rationale. Explain tradeoffs. Get sign-off. Where the thing has a UI, a throwaway `docs/wireframe.html` anchors the design faster than prose does.
4. Define the build in logical, sequential chunks, foundations first — data structure before the screens that show it. Record them in `docs/backlog.md` and get sign-off on the breakdown before any chunk is built.

## Phase 2 — Documentation (before any code is written)
Create a repository in the project's home — the git host and account that "Hosts and version control" in `~/.claude/CLAUDE.md` names for its world (work or personal); ask if unstated. Size the doc set to the project: a static site needs one brief, a data product needs the full set. The full set:

| File | Purpose |
|---|---|
| `README.md` | Project overview, local setup, run instructions, project structure |
| `CONTRIBUTING.md` | Branch naming, commit format, PR process |
| `CODING_STANDARDS.md` | Language-specific style rules, naming conventions, anti-patterns |
| `SECURITY.md` | Data handling rules, what never gets committed, input validation, CORS, bind address |
| `CLAUDE.md` (project-level) | Agent instructions. Start from `~/.claude/templates/project-CLAUDE.md`, and add only what is true of this repo — its Sensitive paths, and the devices and screen sizes the product serves |
| `docs/requirements.md` | What the thing must do, in the owner's words |
| `docs/ARCHITECTURE.md` | System diagram, component responsibilities, data flow, design decisions |
| `docs/DATA_MODEL.md` | Every data model field — name, type, nullability, source, validation rules |
| `docs/API_SPEC.md` | Every API endpoint — method, path, request/response shape, errors, examples |
| `docs/UI_SPEC.md` | The screens and components, with the design tokens they share |
| `docs/backlog.md` | The chunk backlog in build order — also where bugs get recorded. Each item is its state and its next step, not its history |
| `docs/decisions.md` | Each owner decision, numbered, in the owner's words, with an index that says which are in force. Create it when the decisions no longer fit in the entry doc |
| `.github/PULL_REQUEST_TEMPLATE.md` | A short PR format: what, why, tier, how it was checked |
| `.github/workflows/gates.yml` | CI for every mechanical gate, sized to the change (see "Evidence" in `~/.claude/CLAUDE.md`) |

### Keep the docs usable
Docs grow with each session until no session reads them whole (a brief that grows too long is read only in part, and its intent is skipped). A reader that opens a long file reads its start and searches the rest, so structure the docs for that. The rules follow Anthropic's guidance for instruction and reference files (a short main file that points to detail, a table of contents in a file of more than 100 lines, links one level deep).

- **One entry doc, under 150 lines** (`docs/brief.md`, or `docs/requirements.md` in the full set). It starts with what it is, then a table of contents, then a table of the other docs: what each holds and **when to read it**. It holds the status, the intent, the audience, the requirements and the roadmap. It holds no history and no item detail. The project `CLAUDE.md` tells each session to read it first.
- **Detail in linked files, one level deep:** `docs/decisions.md`, `docs/backlog.md`, `docs/ARCHITECTURE.md`, `docs/specs/<one file for each spec>`. Link from the entry doc to a detail file, not from one detail file to the next, where that is possible.
- **A backlog entry is what is true now and what comes next**, in a few lines, with a link to its spec. Never append the story of an item to its entry. When the item is done, remove it: the pull request and git hold the history. Mark an owner ruling as the owner's, and your own choice as a recommendation.
- **A decision is never edited.** A new one replaces it, and the index row of the old one says so.
- **A doc of more than 100 lines** starts with what it is and a table of contents. Keep one line to one point: a line of 1,000 characters hides the size of a file.
- **When a doc is already too long,** move its full text to `docs/archive/<name>-until-<date>.md` with a header that says "archive, do not plan from it", then write the short doc new. Nothing is lost, and nothing old is loaded.
- **Make it a gate, not a wish.** Where the project has CI, add a test for the limits: the entry doc's lines and bytes, the backlog's bytes and its longest line, the "what this is" line and the table of contents in a long doc, and each relative link goes to a file that is there.
- At a phase boundary, and when the test fails, shorten: do not raise the limit.

## Phase 3 — Build and review
Each chunk is one or more changes. Each change follows its tier, and the `ship` skill carries it from the working tree to merge. The owner verifies in the browser or terminal, and the chunk is marked done in `docs/backlog.md`.

## Phase 4 — Handoff Readiness
Before closing the project:
- README is accurate and sufficient for a developer who has never seen the project
- All known limitations and tech debt are documented
- No data files, credentials, or secrets are in the repository
- All tests pass

## Stack Defaults (when no specific requirement exists)
- Backend: Python + FastAPI
- Data processing: pandas
- Frontend: React + Vite + Tailwind CSS
- Charts: Recharts
- HTTP client: Axios
- Tests: pytest (backend), manual verification (frontend, Phase 1)
- These are defaults, not rules — always recommend the right tool for the job
