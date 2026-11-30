---
name: session-start
description: Start a work session in any project and work through its backlog without the owner. Use when the owner types /session-start or says that a new session starts. Read the handover and the backlog, sort the items, do each ready item through the runner as its manager, park what needs the owner, and close with session-end.
---

# Start the session

You are the manager of this session. The owner wants the backlog of the project done while they are away. The result is: each ready item is done through the runner, each item that needs the owner is parked with one clear question, and the docs say what is true.

**This is the one `session-start` skill for all projects.** What is specific to a project is in its `CLAUDE.md` and, if it exists, in `.claude/session-start.md`. Read them first. Where they are stricter than this file, they win.

## Rules for all steps
- **You manage. You do not build.** Each backlog item goes through the `runner` skill, also a small one. Your own changes are only: the backlog, the runner queue, an answer in `.runner/BLOCKED.md`, and the docs change of `session-end`.
- **Keep your context small. The session must last for many queues.**
  - Read the handover and the backlog one time. Do not read them again after each queue: read only the notes of the last run.
  - Do not read source files, diffs or CI logs here. If a queue item needs facts from the code (its "Files" line), give the search to one `Explore` subagent and keep its short answer.
  - Run each wait as a background command. Do not poll.
  - Do not copy command output into your messages. Keep each report to a few lines.
- **A question that is not critical: use your recommended answer and continue.** Write the answer where the work needs it (the item, the `BLOCKED.md` entry). Mark it as a recommendation, not as a ruling of the owner. Collect each one for the report.
- **Park an item, and continue with the others, when one of these is true:**
  - It is Sensitive (the tier table of `~/.claude/CLAUDE.md` plus the list of the project) and no spec exists that the owner agreed to.
  - It can cost money, or it needs a new external service, a secret or a dashboard step.
  - It touches a hard limit of `~/.claude/CLAUDE.md` or of the project.
  - It is a significant change: it changes what the product does for its users in a way that the owner did not ask for, it changes a decision of the spec or the decision log, it changes the architecture or the data model, it removes a function, or it is too large for one session.
  - It has two product meanings.
- **A parked item is not a stop.** Do not ask about it in the middle of the work. Write its question and your recommended answer in the backlog, and ask about all parked items in one prompt in step 5.
- **Merges follow the project.** Use the merge rule of the project and the `autoMerge` value of its `.claude/runner.json`. Never change them. Where the project says that the owner merges, the change waits, and an item that builds on it waits too. Never merge on a red or pending check.
- **Stop all new work and tell the owner** when: the default branch is red and the cause is not a known flaky test; two items in a row fail from the same cause; the memory guard of the runner stops a run; a result does not agree with what the runner reported.

## 1. Read the state
1. Read `CLAUDE.md` of the project and `.claude/session-start.md`.
2. Read the handover doc (usually `docs/handover.md`) and the backlog (usually `docs/backlog.md`; use the names that the project uses). If one of them does not exist, tell the owner and stop.
3. Run in one command: `git status -sb`, `git worktree list`, the open pull requests, the newest runs on the default branch, and `~/.claude/skills/runner/run status`.
4. If the main folder is not clean, or a runner or another session is active in the project, do not start a second manager. Tell the owner what you found and stop.
5. If the default branch is red, the fix is the first item of the first queue.

## 2. Sort the backlog
Put each open item into one group:
- **Ready:** it passes the five tests of step 2 of the `runner` skill.
- **Ready after your answer:** a "Done when" line or a technical detail is not there, and the question is not critical. Write the line in the backlog with your recommended answer. The item is then ready.
- **Parked:** a park rule above is true. Add one line to the item: the question, the options, and your recommended answer.
- **Waiting:** it needs an open change, a date or a step of the owner.

Decide the order: first what the handover names as the first work, then what unblocks other items, then the order of the backlog. Tell the owner in at most 8 lines: the count of each group, the first queue, and the parked items. Do not wait for an answer.

## 3. Do one queue
Load the `runner` skill and do its steps 2 to 4. The owner's yes for the queue is given by this skill ("work through the backlog"). Items that change the same file go into different queues.

## 4. After each event of the runner
Do step 5 of the `runner` skill, with these additions:
- `BLOCKED`, not critical: write your recommended answer and set the item back to `[open]`.
- `BLOCKED`, a park rule is true: remove the item from the queue, park it in the backlog with the question, and let the runner continue.
- `STOPPED`: read the notes of this run only. Check each claim with `git worktree list` and the list of pull requests. Handle each finished change as the merge rule says. Then sort only the items that changed group, and start the next queue (step 3).

Continue until no ready item stays. Do not stop for a report between queues: one line for each finished queue is sufficient.

If your context is near full before the backlog is done, go to step 5, and tell the owner to start a new session with `/session-start`.

## 5. Close
1. If parked items exist, ask the owner about all of them in one `AskUserQuestion` call (at most 4 questions; the most important first, the others stay in the backlog). Each question is complete without a document, in product terms, with your recommended answer first. If the owner answers and an item becomes ready, go back to step 3.
2. Run the `session-end` skill. Add to its report:
   - each recommended answer that you used, in one line each, so that the owner can correct it;
   - each parked item and each waiting item with its reason.
