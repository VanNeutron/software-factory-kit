# This machine

<!-- KIT TEMPLATE. The install interview copies this folder to home/hosts/<hostname -s>/ and fills each
     {{FILL: ...}} there. Keep this file unchanged. Keep the numbers here and in runner.json in agreement. -->

Facts about the host that every project and agent needs. Host-specific: `install.sh` links the directory that matches `hostname -s` to `~/.claude/rules/machine.md`.

- **Hardware: {{FILL: machine and RAM, for example "an Apple M4 Mac mini with 16 GiB RAM"}}.** Memory budget for one development process tree (rules in `~/.claude/rules/memory-budget.md`): **target {{FILL: target GB}} GB, hard ceiling {{FILL: ceiling GB}} GB**. The rest belongs to the operating system, Claude Code itself and your other work. A start value: target about 70 % of RAM, ceiling about 80 %. On a machine that you also use for other work, take less.
- **Parallel work here:** at most {{FILL: number, for example 2}} heavy test runs at once. `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` in `~/.claude/settings.json` is {{FILL: number, for example 3}}. It counts every subagent, read-only ones included.
- **Python:** {{FILL: system python3 version, and the interpreter to use for virtual environments, or "not used"}}.
- **Fresh git worktrees** contain no `.venv` or `node_modules`. Create them before running tests.
- **`gh` lives at `{{FILL: output of command -v gh}}`.** Always use the full path.
- **Git host auth:** {{FILL: how each git host signs in, for example "gh auth login, keyring"}}.
- **Local services:** {{FILL: for example "Postgres runs locally; never share one test database between two running agents", or "none"}}.
