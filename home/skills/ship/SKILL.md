---
name: ship
description: Take a finished change from the working tree to merge-ready in one flow — branch, commit, PR, CI, the review its tier needs, merge. Use when a change is built and the owner wants it shipped, or says "ship it", "open a PR" or "get this merged".
---

# Ship a change

The tiers (Light, Normal, Sensitive) are in `~/.claude/CLAUDE.md`. Do each step the tier names and no others.

1. **Check it yourself first.** Run the project's local checks for what you changed. For a visible change, look at it in the browser on the project's devices. Say what you could not check.
2. **Branch and commit.** `feature/…`, `fix/…`, `docs/…` or `chore/…`; Conventional Commits. Put related Light changes in one PR, not one PR each.
3. **Push and open the PR.** The body says what changed, why, the tier in one line, and how you checked it. It asserts nothing about CI: the check run is the evidence.
4. **Start the review while CI runs** — do not wait for CI first.
   - Light: no review.
   - Normal: one `reviewer` pass. Lenses: `code`, and `ux` when users see the change.
   - Sensitive: one `reviewer` pass with `code` and `security` (and `ux` when visible). Run the triggered mutation checks and record them on the PR.
   - The brief gives the tier, the lenses, the diff range, the PR number, the project's devices and how to open the app.
5. **Act on the review once.** Fix the blockers on the same branch. List the rest for the owner in your report; they do not block the merge. Only the fix of a Sensitive blocker gets a second look (resume the same reviewer).
6. **Merge** when CI is green on the head commit and the project gives you merge authority: `gh pr merge <n> --squash --delete-branch` with an explicit `--subject`. If the project does not give it, or the repo is on Bitbucket, stop and ask the owner. After the merge, check that the branch is gone on the remote and locally. A squash merge leaves a local branch that git does not see as merged: delete it when its head is the head of the merged PR.
7. **Report in a few lines:** the PR link, the tier, the reviewer's verdict, what is not blocking, and what is not verified.

If CI or review fails two fix rounds, stop and tell the owner what you learned. Do not start a third round.
