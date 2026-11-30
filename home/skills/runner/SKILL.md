---
name: runner
description: Do backlog items with the backlog runner, in any project. Use when the owner types /runner, asks to use the runner, or gives a set of independent items to build while they are away. Propose the queue, start the runner, wait, and report when it stops or blocks.
---

# Start the backlog runner

You are the session that the owner talks to. The runner starts one new headless session for each item of a queue, each in its own worktree, and you report what happens. It keeps the work out of your context, so it can go on for a night. Use it for independent items; do one small task here when that is faster.

The command is `~/.claude/skills/runner/run`. Run it in the folder of the project. `README.md` beside this file describes the runner and its files; read it the first time in a session.

## Rules
- **The memory budget is for the machine, not for the project.** `run status` shows it. Never change `home/hosts/<host>/runner.json` to get more sessions: it holds the hard ceiling of the machine.
- **What goes to the owner:** a product choice, a question of security or privacy, a hard limit, a secret, a dashboard step. Ask with `AskUserQuestion`, complete without a document, in product terms. Answer a technical block yourself and tell the owner in one line.
- A headless session knows only the text of its item, the docs of the project and `.claude/runner.md`. Put what it needs into the item.

## 1. Read the state
1. Read the handover doc and the backlog of the project, and `.claude/runner.md` and `.claude/runner.json` if the project has them.
2. Run `~/.claude/skills/runner/run status`.
3. If the runner is active, tell the owner its state and go to step 5.
4. If `.runner/BLOCKED.md` holds a question with no answer: answer a technical block yourself; ask the owner for the rest. Write the answer below the question, with the owner's words and the date. Then set the item back to `[open]` in `.runner/queue.md`, or remove it.

## 2. Make the queue
Take the items in the order that you recommend, at most 8 unless the owner asked for one batch of like items. Take an item only if all of these are true:
- It has one meaning, and a "Done when" line that is a test with a true or false result.
- Its tier is Light or Normal, or it is Sensitive and names a spec that the owner agreed to.
- It needs no secret, no dashboard step, no new external service and nothing that costs money.
- It fits in one session.
- It changes no file that another item of the same queue changes.

An item that is not ready (no number, no clear summary, no test for "done") does not go into the queue: make it ready in the backlog first, or ask the owner the one question that makes it ready.

**The owner's yes:** if the owner named the items, or said to work through the backlog, write the queue and start; tell the owner the list and what you left out, each with its reason in a few words. If you selected the items yourself and one of them changes what users see or do, ask first with `AskUserQuestion`.

## 3. Write the queue
1. Make sure that the main folder is clean and on the branch that `run status` shows as the base (or on the default branch). If it is not, stop and tell the owner.
2. Remove the `[done]` items of earlier runs from `.runner/queue.md`.
3. Add each item in this format. The id is short, and it starts with the id of the backlog item when there is one (`38-address`):

       ## [open] short-id: What to do, in one line (the tier)
       Facts: what you read in the code and the runs, and what is not measured.
       Do: the steps, the limits, and when to block.
       Done when: the test.
       Backlog: the id of the item in the backlog, or none.
       Files: each file that the item can change.
       Docs need: the lines for the docs session, or none.

   Check each "Files" line against the code. For each class of block that you expect, put a general answer into the item.
4. Do not change `autoMerge` or `base` in `.claude/runner.json` yourself: they are decisions of the owner about what goes live without the owner.

## 4. Start and wait
1. Run `~/.claude/skills/runner/run start`, unless the runner is active.
2. Run `~/.claude/skills/runner/run wait` as a background command.
3. Tell the owner in two lines that the runner started and how many items it has. Then end your turn.

## 5. Report each event
When `wait` returns, read its line.
- `BLOCKED`: read the entry in `.runner/BLOCKED.md`. If the runner is still active, start `run wait` again as a background command first. A technical block: write your answer below the question, set the item back to `[open]`, and tell the owner in one line. A product choice, a question of security or privacy, or a hard limit: ask the owner with `AskUserQuestion`, with the options of the entry; after the answer, write it below the question with the owner's words and the date, and set the item back to `[open]`. The active runner takes it.
- `STOPPED`: read the notes of this run in `.runner/PROGRESS.md`. Report the stop reason, then one line for each item: the result, the pull request number, and each open finding of the reviewer. Say what is red or left on disk. Show the pictures of each visual item to the owner. Check the claims with `git status`, `git worktree list` and `gh pr list` before you report them: a note is not proof.

Keep each report short. The owner reads it on a phone.
