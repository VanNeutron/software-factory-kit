# The backlog runner

The runner does backlog items while the owner is away. For each open item of the queue of a project it starts one new Claude Code session with no window. That session does one item in its own worktree and stops. No session becomes full, because each one starts empty. The memory between sessions is in the files below and in git.

There is one runner for all projects. It is in your config repo (`home/skills/runner/`), and each project has only its own state and its own settings.

## The commands
In a session of the Claude app, type `/runner`. In a terminal, in the folder of the project:

| Command | What it does |
|---|---|
| `~/.claude/skills/runner/run start` | Starts the runner of this project in the background. |
| `~/.claude/skills/runner/run status` | Shows the budget of the machine, the state, the queue counts, the worktrees on disk and the last notes. |
| `~/.claude/skills/runner/run stop` | The runner starts no new session and stops when each active session ends. |
| `~/.claude/skills/runner/run stop now` | Stops the runner and its sessions at once. An item can be half done. |
| `~/.claude/skills/runner/run wait` | Waits until the runner stops or one more item is blocked, then prints the reason and one line `DONE: <id>.` for each item that became done. |
| `~/.claude/skills/runner/run browser <command>` | Runs a heavy command when no other session of the machine has one. For the sessions. |

## The files of a project
The state is in `.runner/` of the project. Git must ignore this folder: the runner does not start if it does not. The logs hold each command and each file that a session read.

| File | What it is |
|---|---|
| `queue.md` | The work list. The managing session writes it. The marks are `[open]`, `[done]`, `[blocked]` and `[waiting]` (a change waits for the owner's merge). |
| `PROGRESS.md` | The results: a short note of each session. The newest note is the last one. |
| `BLOCKED.md` | Questions for the owner. A session that needs a decision gives its question and does not guess. |
| `status.json` | The state of the runner: the project, the process, the active items, the memory, the time. |
| `sessions/<name>.json` | One status record for each session: item, backlog id, branch, worktree, model, process, start, stage (`building`, `committed`, `ci`, then `merged`, `waiting`, `blocked` or `open`), last activity, commits, peak memory, cost, end, result, and the question of a blocked item. The runner writes it at the start, at each read of the queue and at the end. A dashboard can read these files. |
| `results/` | A session writes its result here. The runner copies it into the three files above, so two sessions never write one file at the same time. |
| `logs/` | One file for each session (the stream-json output). `runner.log` is the log of the runner. |

Two optional files are in git, in `.claude/` of the project:
- `runner.json`: the settings of the project. The keys and their defaults are at the top of `runner.mjs` (`PROJECT_DEFAULTS`): `name`, `base`, `autoMerge`, `portEnv`, `portBase`, `portStep`, `docsFiles`, `docsSizeTest`, `nightlyWorkflow`. With no file, a session opens a pull request from `origin/main` and leaves it for the owner.
- `runner.md`: the rules of the project for a session: setup, tests, docs to read, pictures, the merge command, what a session must never touch.

`base` and `autoMerge` decide what goes live without the owner. Only the owner changes them. A `base` with no `origin/` is a local branch: local mode, with no push, no pull request and no CI run.

## The budget of the machine
`home/hosts/<host>/runner.json` in your config repo holds three numbers for one machine: `parallel` (the sessions of all runners together), `memoryTargetGb` and `memoryCeilingGb`. They are the numbers of `machine.md` of that host. With no file for the machine, the runner does not start.

- The runner measures the memory of **all runners of the machine** and of each process that their sessions started, each 15 seconds.
- Above the target, it starts no new session.
- Above the ceiling, it stops each of its sessions at once, and then itself.
- Each session record keeps the peak memory of that session. Use these numbers, not an estimate, before you change `parallel`.

One measurement on a 16 GiB machine, with 4 sessions at a time over 32 sessions: the peak of one session was 0.35 to 3.03 GB, 1.6 GB on average. Five sessions at the average are 8 GB; five at the highest peak are above a 13 GB ceiling, so the memory guard, not `parallel`, keeps the limit. Start with a low `parallel` and raise it only from the peaks that the session records show.

## When the runner stops
The owner gets a notification with a sound on the computer when an item is blocked and when the runner stops. The runner stops when:
- the queue has no open item, or each remaining item is blocked;
- it did 60 sessions (the limit);
- the memory went above the ceiling;
- 3 sessions in a row changed no item;
- Claude is not signed in, or the usage limit did not clear after 4 hours.

One session has a limit of 2 hours. An item that two sessions did not change is blocked by the runner.

## Worktrees and branches
Each session works in `../.worktrees/<project>/runner-<id>` beside the project. The runner removes the worktree when the item ends as `done`, `waiting` or `blocked` and the worktree holds no change that is not committed; the branch with its commits stays in the repository. A worktree with a change that is not committed stays, and a note in `PROGRESS.md` says so. The worktree of an item that is `open` again stays for the next session. At each stop the runner runs `git worktree prune`.

A session names its branch `<type>/<item id>-<words>`. The runner does not delete a branch: the session deletes its own branch after its merge.

## Rules and limits
- The computer must be awake and online. The runner keeps it awake while it is active.
- A runner session starts without the claude.ai connectors, in permission mode `auto`, and cannot show a permission prompt. A command that needs approval is refused, and the session then blocks the item.
- The runner needs the user settings, the hooks and `CLAUDE.md` in each session. The Claude Code docs say that `--bare` (which skips them) will become the default for `claude -p` in a later release. When that release comes, change the start command in `runner.mjs`.
- Two items of one run must not change the same file.
- Known gaps of the memory guard: it does not measure during a long git or `gh` call of the runner (a fetch, a worktree add, the read of a scheduled run), and it measures resident memory, which does not include compressed memory. If the runner process itself dies, its sessions go on with no guard until their own end: `ps` shows them.
- A Sensitive item must name a spec that the owner agreed to. If it does not, the session blocks it.
- The rules for each session are in `instructions.md` beside this file.

## Tests
`node --test home/skills/runner/runner.test.mjs` in your config repo. The tests use a fake `claude` command: no network and no real session. The config repo has no CI, so run them before each change of the runner and say so in the pull request.
