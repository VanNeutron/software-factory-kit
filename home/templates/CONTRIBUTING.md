# Contributing

<!-- KIT STARTER. Copy it to the root of a project. Keep only what is true there, and add the facts of the project:
     its commands, its Sensitive paths and its merge rule. -->

## Branches
- Change the default branch only through a merged pull request.
- Name a branch `feature/<short-description>`, `fix/<short-description>`, `docs/<short-description>` or `chore/<short-description>`.
- Push a branch with the plain form `git push origin <branch>`.
- A branch lives only while its pull request is open. Merge with `gh pr merge <number> --squash --delete-branch`.
- After a squash merge, git does not see the local branch as merged. Compare its head with the head of the merged pull request, then delete it with `git branch -D`.
- At the end of each session, run `git fetch --prune`. Only the default branch and the branches of open pull requests stay.

## Commits
Use Conventional Commits: `feat`, `fix`, `test`, `docs`, `refactor`, `chore`. Example: `fix: show the error when the upload fails`.

## Tiers
The files that a change touches set its tier. Say the tier in one line in the pull request body.

| Tier | Change here | Before the build | Review |
|---|---|---|---|
| Light | Wording, content, styling, docs, a small fix with a known cause | Nothing | None |
| Normal | Features, UI and logic outside the Sensitive list | A short plan, if the work is more than about an hour | One `reviewer` pass on the finished change |
| Sensitive | <!-- the Sensitive paths of this project, for example the CI config, the dependencies, sign-in, the schema --> | A one-page spec that the owner agrees to | One `reviewer` pass with the security lens, before the merge |

- A change is Sensitive if one part of it is Sensitive.
- The reviewer makes one pass. Only blockers stop the merge. Tell the owner the other items one time.

## Pull requests
1. Fill in `.github/PULL_REQUEST_TEMPLATE.md`.
2. Wait for the `gates` check on the head commit. Never merge on a red or pending check.
3. Merge with `gh pr merge <number> --squash --delete-branch`.
4. Read the run on the default branch after the merge. If it is red, fix or revert at once, and tell the owner.

The `ship` skill does these steps.
