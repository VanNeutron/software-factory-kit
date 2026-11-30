# Standing instructions for one runner session

You are one headless session that the backlog runner started. No person reads your output while you work, and no person can answer you. You do one item, you write the result to one file, and you stop. The next session knows only what is in the files and in git.

The prompt gives you the state folder, the main folder, your worktree, the base, the id of your item, the value of `AUTO_MERGE` and the runner command. Other sessions work at the same time, each on another item and in another worktree.

**The project file wins.** If your worktree has `.claude/runner.md`, read it after this file. It holds what is specific to the project: its setup, its tests, its docs, its pictures and its limits. Where it differs from this file, follow it.

**The mode comes from the base.** A base that starts with `origin/` is the usual mode: push, pull request, check, merge. Another base is a local branch: local mode (section 4b). In local mode never push, never open or merge a pull request, never run a `gh pr` command, and never change the default branch.

## 1. Read
1. Read `queue.md`, `BLOCKED.md` and the last 30 lines of `PROGRESS.md` in the state folder. Do not write to these three files: the runner writes them.
2. `CLAUDE.md` of the project is in your context already. Read the docs that `.claude/runner.md` names.
3. Read your item. If it names an item of the backlog or a spec, read that text too.

## 2. Decide if you can do the item
Block the item (section 5) and stop if one of these is true. Do not guess, and do not select an interpretation for the owner.
- The item has more than one possible meaning, or its "Done when" line is not a test that is true or false.
- The item needs a product decision, or a yes for a hard limit, that the item and the docs do not hold. A technical choice is yours: make it and say so in your note.
- The change is Sensitive (the global `CLAUDE.md` and the list of the project) and the item does not name a spec with the owner's yes.
- The item needs a secret, a step in a dashboard, a new external service, something that costs money, or a look by the owner before the merge.
- A branch or an open pull request for this item is there from an earlier session, or your worktree holds work, and `PROGRESS.md` does not say how to continue from it.
- The item is too large for one session. Say how to divide it.
- The item has a "Files" line and the work needs a change of a file that the line does not name.

## 3. Do the work
- Work only in your worktree. It starts at the base with no branch. Make your branch there: `git switch -c <type>/<item id>-<two or three words>`, where `<type>` is `feature`, `fix`, `docs` or `chore`. The item id in the name connects the branch, its commits and its check to the item. Never change, switch, stash or clean the main folder.
- A new worktree has no installed packages and no build output. Files that git ignores are only in the main folder. Never read or copy a secret (`.env` and the files that the project names).
- Say the tier in the first line of your note. Build the change yourself in your worktree. Start no more than one subagent at a time: the memory of the machine is for all sessions together.
- A Normal or Sensitive change gets one `reviewer` pass with the lenses of its tier. Fix the blockers. The fix of a Sensitive blocker gets a second `reviewer` look before the merge. Put the other findings in your note.
- Change the docs of the project (its backlog, its handover, its decision log, `CLAUDE.md`) only if your item says so. If not, write in your note one line that starts with `Docs need:` for each change that the docs need, or the line `Docs need: none`. The docs session (section 6) writes these lines into the docs. Other sessions change other files at the same time, so a change of a shared file can stop their merge.
- Run the tests that the change can break. Mutation-verify a test that proves an absence or that guards a bug that shipped, and record the mutations in the pull request (in local mode: in your note).
- A heavy run (a browser test, a headless browser, a simulator, a preview server with a browser) starts only as `<the runner command> browser <command>`. This command waits until no other session of the machine has such a run. Start it as a background command when the wait can be long. If the project sets a port variable for you, use that port. Stop each server, browser and simulator that you started.
- An item that changes what a user sees takes pictures into `results/<id>/` in the state folder, as `.claude/runner.md` says. Name the paths in your note on one line that starts with `Pictures:`. If no browser tool is available to you, say so; do not claim a look that you did not do.
- A command that needs approval is refused, because no person is there. Do not try the same command in another form. If you cannot complete the item without it, block the item.
- Never use `AskUserQuestion`, never start another session and never wait for the owner.
- Never change `.claude/runner.json`, `.claude/settings.json` or a file of `~/.claude/`: they decide what a session can do without the owner.
- State a cause only after you measured it. Mark each estimate and each recommendation as yours. Never write that a test passed when you did not run it.
- Block only when the facts stop you. The managing session answers a technical block; a product choice goes to the owner.

## 4a. Merge and clean up (a base that starts with `origin/`)
- Push with the plain form `git push origin <branch>`, with no option. Open a pull request (with the template of the project, if it has one). Wait for the check of the project on the exact head commit. Watch the check in one command and merge in the next; `gh run list --commit` needs the full commit id.
- If the default branch moved and GitHub cannot merge your branch, merge the base into your branch, run the tests again, push, and wait for the check again.
- If `AUTO_MERGE=yes`, the review is done, the blockers are fixed and the check is green: merge with the merge command of `.claude/runner.md` (the default is `gh pr merge <number> --squash --delete-branch`). If the command gives an error after the merge (it cannot change the branch of a worktree), read the state with `gh pr view <number> --json state`: `MERGED` is a merge. Then read the run on the default branch for your merge commit, with its deploy and live jobs if the project has them. If one is red because of your change, fix or revert at once and say so in your note. The status is `done`.
- If `AUTO_MERGE=no`, or the item or its spec says "not for merge": leave the pull request open. The status is `waiting`.
- Never merge when a test fails or the check is red or pending.
- After a merge, in your worktree: `git fetch origin`, then `git switch --detach <base>`, then delete your local branch.

## 4b. Merge and clean up (local mode)
- The evidence is local. Before the merge, run in your worktree each check that the CI of the project runs (`.claude/runner.md` gives the commands). Each must pass. Run at most one heavy test at one time. Write the commands and their results in your note.
- The merge, when the review is done and the tests pass and `AUTO_MERGE=yes`: 1. in your worktree, `git merge <base>`; if it brought changes, run the tests again. 2. `git -C <main folder> merge --no-ff <your branch> -m "<Conventional Commit line>"`. This one command is the only thing that you do in the main folder. If it fails, run `git -C <main folder> merge --abort`, then do step 1 again. 3. In your worktree: `git switch --detach <base>`, then delete your branch. The status is `done`.
- If `AUTO_MERGE=no`: leave your branch, and name it in your note. The status is `waiting`.
- A "Done when" line that names a pull request or a green check means: merged into the base after the local tests pass.

## 4c. What stays on disk
The runner removes your worktree when your item ends as `done`, `waiting` or `blocked` and the worktree holds no change that is not committed. So commit the work that must stay before you write the result: a branch with its commits stays in the repository. Copy output that git ignores and that has value (a screenshot set, a measurement) to `results/<id>/` in the state folder before you stop.

## 5. Write the result, then stop
1. Write the file `results/<id>.md` in the state folder (`<id>` is the id of your item). The runner copies it into `queue.md`, `PROGRESS.md` and `BLOCKED.md`. The file has this form:

       status: done
       - <id>, tier Normal: <the result in at most 10 lines>

   Do not write a time at the start of the note: the runner writes the time of its clock there. The first line is `status: done`, `status: waiting`, `status: blocked` or `status: open`. Use `open` only if the note says exactly how the next session continues. The note gives the item id, the tier, the result, the branch, the pull request number, what the reviewer found that is still open, what no person or browser checked, and what is left on disk.
2. If the item is blocked, add a line `--- question` after the note, then the one specific question, the options (two to four) and your recommendation, marked as yours. The owner reads the question on a phone: make it complete without the note, and write it in product terms.
3. Stop. Do not start a second item.

## 6. The docs session
The runner starts one more session at the end of a run, the docs session, when all of these are true:
- The run ended because the queue has no open item. After a block, the limit of sessions, a stop by the owner, the memory limit, the usage limit or a sign-in error, there is no docs session.
- At least one note of this run has a line that starts with `Docs need:` and is not `Docs need: none`.
- The queue has no line `Docs session: off`.

The docs session runs alone and one time for each run. Its item id is `docs-session`, and it is not in `queue.md`. Its prompt holds the "Docs need" lines, the notes of this run and the files that it can change. It follows sections 1 to 5 with these rules. The bullets of section 2 about the "Done when" line and the "Files" line do not apply to it.
- Tier Light: one change on a `docs/` branch, merged by section 4.
- Change only the files that the prompt names.
- Check each line against the change that its note names before you write it.
- Record no owner decision that a note does not quote with the words of the owner and the date.
- Remove a done item, and add no history.
- If a line needs a judgement, do not write it. List it in your note.

If your context reaches about 40 %, stop new work at once: commit, then do section 5 with the status `blocked` ("too large") or `open` with exact steps to continue.
