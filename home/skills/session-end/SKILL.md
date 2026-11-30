---
name: session-end
description: Close a work session cleanly in any project. Use when the owner types /session-end or says that the session ends. Check the runner, the subagents, the started sessions and the servers, finish or park each open change, read the runs on the default branch, update the docs that hold the state, remove the merged branches and worktrees, and give a short report.
---

# End the session

You close the session of the owner. The result is: the default branch is green, the docs say what is true, nothing unknown is left on disk or on the git host, and a new session can start from the handover doc of the project only.

**This is the one `session-end` skill for all projects.** A project does not replace it. What is specific to a project is in `.claude/session-end.md` of the project: the names of its docs, its live address, its extra checks, its throwaway data, and what must never be touched. If that file exists, read it before step 1. It adds to the steps below, and where it is stricter than this file, it wins.

Do the steps in this order. Start no new build work. A small fix that a step finds (a red check, a wrong doc line) is part of the step.

## Rules for all steps
- Read the `CLAUDE.md` of the project and its `.claude/session-end.md` first. Their rules win: its merge rule, its tier list, its test run rule, its "local mode" if it has one, its names for the docs, and what must never be committed or touched.
- Measure, then report. Each statement in the report comes from a command of this skill, not from memory.
- Ask the owner with `AskUserQuestion` before each of these: a merge that the owner did not approve and that the merge rule of the project does not cover, the delete of a branch or a worktree with work that is not merged, a discard of changes that are not committed, the drop of a stash, a hard stop of a runner, a stop of a session that works, and the archive of a session.
- If a runner or another session uses the main folder, do not switch its branch. Make each change of this skill in a worktree.
- Use the full path of `gh` that `~/.claude/rules/machine.md` gives. On Bitbucket there is no `gh` and no merge gate: read the pipeline in its own tool, and say in the report what you could not read.
- Put each merge, each branch delete and each tag in a command of its own. Never merge on a red or pending check.
- No secret, no customer, employee or visitor data and no name of such a person goes into a doc, a commit message, a branch name or a pull request. A partner of the owner that the docs of the project name already can stay named.

## 1. Read the state
Run these and keep the results for the report:
1. `git status -sb`, `git worktree list`, `git branch -a`, `git stash list` in the main folder, and `git remote -v` (it says if the repo is work or personal).
2. The open pull requests (`gh pr list`) and the newest runs on the default branch (`gh run list --branch <default> --limit 8`).
3. The runner, if the project has a `.runner/` folder: `~/.claude/skills/runner/run status` in the main folder. It shows the state, the queue counts and the runner worktrees on disk.
4. The background commands and the subagents of this session, and the preview servers (`preview_list`).
5. The sessions that this session started (`mcp__ccd_session_mgmt__list_sessions` with `linked: true`), and other sessions that work in this folder.
6. The dev and test processes that a check left: `lsof -nP -iTCP -sTCP:LISTEN` for the ports of `.claude/launch.json` and of the test scripts; `xcrun simctl list devices booted` if the project tests in the iOS Simulator.
7. The live state, if the project deploys: the health or version address that its `CLAUDE.md` gives.
8. Throwaway data that the project names (test databases, exports in `~/Downloads`, scratch folders).

## 2. The runner (skip if the project has no `.runner/` folder)
- **Active:** do not stop it unless the owner says so. Tell the owner the item of the moment and the queue counts. The handover note then says that the runner was active at the end, with its open items.
- **Not active:** read the notes of the last run in `.runner/PROGRESS.md`. Check each claim against the pull requests, `git worktree list` and the runs on the default branch. Report each difference.
- **`.runner/BLOCKED.md` holds a question with no answer:** answer a technical block yourself. For a product choice, a question of security or privacy, or a hard limit, ask the owner with `AskUserQuestion`, with the options of the entry. Write the answer below the question, with the owner's words and the date. Set the item to `[open]` in `.runner/queue.md`, or remove it, as the owner says. Do not start the runner again in this skill unless the owner asks.
- **An item is `[waiting]`:** its change waits for the owner's merge. Name it in the report.
- **A runner worktree or a runner branch stays on disk:** it is an open change of step 4.
- A background `run wait` of this session dies with the session: say so in the handover note.

## 3. Subagents, sessions and servers
- **A subagent that runs:** wait for its report if it is near its end. If not, stop it, and keep what it committed. Read its report before you use its result.
- **A session that this session started:** read its last report and check its result (its branch, its pull request, its diff). A report is not proof. A session that works: tell the owner; do not stop it without the owner's yes. Offer the archive of the finished ones in the report; archive only after the yes.
- **More than one session manages the same project:** tell the owner. Only one must stay.
- **Preview servers:** stop each one (`preview_stop`). Remove each entry that this session added to `.claude/launch.json`.
- **A dev server, a headless browser or a simulator that a check left:** stop it by its process id, and check with `ps` or `lsof` that it is gone.
- **Background commands of this session** (a wait for CI, a wait for a runner): let a short one end and read it. Stop one that has no more use.

## 4. Open changes
For each open pull request, each local branch that is not the default branch, each worktree and each stash (a stash is case 3: ask the owner before a drop):
1. **Done, reviewed as its tier needs, and its check is green on the head commit:** merge it as the merge rule of the project says, with the source branch deleted, in a command of its own.
2. **Not done:** commit the work on its branch and push the branch (in a project in local mode: commit only, and say that it has no backup). Open a draft pull request if it has none and the project pushes. Write its state and its next step in the backlog doc.
3. **Changes that are not committed in the main folder:** find what they are. Commit them on a branch (case 1 or 2), or ask the owner before a discard.
4. **A dependency pull request of a bot:** leave it open and name it in the report (it is Sensitive).

## 5. The runs on the default branch
Read the gates run, and the deploy and live runs if the project has them, on the newest commit of the default branch that had a run. Read the scheduled suites (nightly, weekly) too.
- **Red:** fix or revert at once, and tell the owner.
- **In progress:** do the next steps, then read it again before the report. If it is still in progress, the report and the handover note say so, with the run id.
- A flaky test that passed on a retry: add it to the backlog with the run.

## 6. The docs
Make one docs change on a branch `docs/session-end-<date>`. Its tier is Light. Use the names that the project uses; the usual set is a backlog, a handover, a decision log, `CLAUDE.md` and `README.md`.
1. **The backlog:** remove each item that is done. Add each new open item, bug, reviewer point and "not checked" point of this session, in a few lines: what is true now and what comes next. Mark a ruling of the owner with "Owner", its date and the owner's words. Mark your own choice as a recommendation.
2. **The decision log, if the project has one:** add each new decision of the owner. Search the session for decisions that the owner made from a clickable prompt.
3. **`CLAUDE.md`, `README.md`, the runner docs:** change them only if a command, a path, a rule or the layout changed in this session.
4. **The handover:** replace it; do not add to it. It holds only what no command gives: how to read the state (the commands, not their results of today); what the owner said or decided that no doc holds yet, with the owner's words; the first work of the next session; the open points for the owner (each date limit first); what is not checked; what this session taught (keep the lessons that are still of use, remove one that a doc or a test now enforces); local data that is not in git. A rule does not go into the note: a default goes into `CLAUDE.md`. A point that is in the backlog gets one line and the item id.
5. A state line must stay true after the merge: do not write "not live" for work that this change makes live.
6. Run the docs size test of the project, if it has one. If it fails, make the docs shorter.
7. Open the pull request, wait for its check in one command, and merge in the next command. In local mode, merge into the local work branch and say so.

If two docs differ, correct it in this change when the code shows which is true. If not, record it in the backlog.

## 7. Local data and memory
- Before a worktree goes, copy its output that git ignores and that has value (a measurement, a screenshot set, a generated asset) to a folder of the main folder that git ignores. Copy, never move. Name it in the handover note.
- Do not commit `.env`, a token, an account id or a data file.
- Empty the scratch folder of the session only of files that you made.
- If the owner gave a correction or a standing preference in this session, save it as a memory. Do not make a rule in the repo from a remark. Do not save the state of the work: the docs hold it.

## 8. Branches and worktrees
1. `git fetch --prune`.
2. In the main folder: switch to the default branch and `git pull --ff-only`, but only when no runner and no other session uses the folder, and the project is not in local mode on a work branch.
3. Remove each worktree whose branch is merged (`git worktree remove <path>`), then `git worktree prune`.
4. Delete each local branch that is merged. `git branch --merged` does not see a squash merge: check the pull request of the branch (`gh pr list --state merged --head <branch>`).
5. Delete each remote branch that has no open pull request and whose pull request is merged. Before the delete, check that the tip of the branch is the head commit of that pull request. A branch with a closed pull request that was not merged, or with no pull request: ask the owner.
6. For each branch or worktree that stays, give the reason in the report. Only the default branch and the branches of open pull requests stay with no reason.

Do not put a branch delete in the same command as a merge. `gh pr merge --delete-branch` in a worktree cannot delete the local branch: remove the worktree, then delete the branch.

## 9. Check again
Run step 1 again. The expected result:
- the main folder is clean, on the default branch and equal to its remote (or the report gives the reason: a runner, local mode);
- no worktree except the main folder and those with a reason;
- no local or remote branch except the default branch and those with a reason;
- no preview server, no subagent, no test process, no booted simulator of this session;
- the runs on the newest commit of the default branch are green, or the report says which is not.

## 10. The report
Keep it short. The owner reads it on a phone.
1. One line: the state of the default branch and of the live site.
2. What this session merged: one line for each pull request.
3. What is open: each pull request, branch, worktree, runner item and session that stays, with its reason.
4. What is red, in progress or not checked.
5. The steps and the decisions that wait for the owner, with each date limit.
6. The first work of the next session.
7. How we work: each default of `CLAUDE.md` or of a skill that this session added, changed, removed or worked around, and what you now believe about how the owner wants to work. A few lines. The owner does not read the files, so this is where the owner corrects them.

If something needs an answer of the owner now, ask with `AskUserQuestion`. Do not put the question in the prose only.
