# Memory budget — batch, parallel and media work

The **numbers** (target and hard ceiling for one development process tree) are per machine and live in `~/.claude/rules/machine.md`. These rules apply everywhere.

Exceeding the ceiling is not a slow-down, it is a crash: on macOS `jetsam` does not instrument VM-compressor segment exhaustion, so **there is no graceful process kill to rely on** — the watchdog fires and the machine dies. A pool of many workers can grow far past the RAM of the machine before anyone sees it.

1. **Measure a worker's PLATEAU, not one item.** RSS ratchets to the high-water mark — CPython does not return freed arena memory to the OS — so a long-lived worker converges on its largest allocation, not its typical one (the plateau of a long-lived worker can be well above the peak of one item). Run 30–60 items through a worker and take the plateau. Never infer memory from input size: a small input file can cause a peak that is many times its size.
2. **State the arithmetic before starting: `workers × plateau-per-worker ≤ target`, never above the ceiling.** If that product is unknown, the run is not ready. Worker counts from `cpu_count` are a CPU heuristic and wrong for memory-bound work.
3. **Guard the run, do not trust the estimate.** Sample total RSS on a timer and have the run kill itself on breach, with the guard set at the ceiling, not the target. Estimates have been wrong twice in a row; an estimate that has been wrong once is not trusted again.
4. **Killing the parent does not reap a `ProcessPoolExecutor`.** Its children run `python -c 'from multiprocessing...'`, so `pkill -f "<your command>"` misses them. Match on `from multiprocessing` or kill by PID, and verify with `ps` afterwards.
5. **This applies to subagents, benchmarks and one-off experiments**, not just shipped code — the crash came from a measurement a subagent was asked to run. When briefing an agent to benchmark anything media- or array-heavy, put the concurrency cap and the memory ceiling in the brief.
6. **Prefer a cheaper configuration over more RAM.** If a parameter choice is within noise on quality but differs several-fold in memory, take the cheap one.

A prose rule alone does not bind. Where a pipeline chooses its own parallelism, the budget belongs **in the code** as a computed worker count, logged at startup.
