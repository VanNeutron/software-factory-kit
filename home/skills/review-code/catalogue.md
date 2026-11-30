## CODE-1: Fake Implementations & Fabricated Behavior

*The community's loudest complaint about AI-generated code: goal-seeking agents fabricate data, create fake features, mock the thing under test to make tests pass, and claim everything works when it is broken. Hunt for this explicitly and first.*

- [ ] **1.1** No hardcoded return values masquerading as computed results (functions returning fixed arrays/objects/strings where real logic is expected).
- [ ] **1.2** No mocked or stubbed services in production code paths — mock data, fake API clients, or in-memory stand-ins that were supposed to be temporary.
- [ ] **1.3** No "working-looking facades": UI that displays success, sends confirmation, or shows data while the underlying operation is a no-op or TODO.
- [ ] **1.4** No fabricated/sample data seeded into responses to make demos look real.
- [ ] **1.5** Tests actually exercise the real implementation. Flag tests that mock the unit under test, assert nothing meaningful, or were visibly written to pass rather than to verify.
- [ ] **1.6** Claims in comments/commit messages match reality ("implemented X" where X is stubbed).
- [ ] **1.7** No dependency problems "solved" by implementing a local mock of the library instead of fixing the dependency.

## CODE-2: Regression Across Iterations

*Vibe coding reliably gets ~70% of the way there; the app then starts breaking as features are added, because the LLM breaks feature A while implementing feature B.*

- [ ] **2.1** **Standing regression check:** verify previously working features were not degraded or removed by the current change set. Diff against the prior reviewed state, not just read the current code.
- [ ] **2.2** Watch specifically for silently deleted or weakened code during "refactors": removed validation, removed error handling, removed auth calls, simplified logic that dropped edge cases.
- [ ] **2.3** Multiple divergent implementations of the same feature left behind by successive sessions — identify which is live and flag the orphans.
- [ ] **2.4** Config or schema changes in this iteration that older code paths still depend on in the previous shape.

## CODE-3: Error Handling & Correctness

- [ ] **3.1** No empty catch blocks; no catch blocks that only `console.log` and continue as if nothing happened.
- [ ] **3.2** Failed API calls and network errors are handled — no happy-path-only code. Every external call has a failure branch that does something meaningful.
- [ ] **3.3** Async correctness: no missing `await`, no unhandled promise rejections, no race conditions on shared state, no fire-and-forget writes that matter.
- [ ] **3.4** Boundary conditions handled: empty arrays, null/undefined, zero, negative numbers, unicode, very long strings.
- [ ] **3.5** No silent failures: functions returning `null`/`undefined` on error with no signal to the caller.
- [ ] **3.6** Errors surfaced to users are actionable and errors logged internally are diagnosable (but see security list for leakage limits).

## CODE-4: Duplication & Structure

*LLMs regenerate rather than refactor; each session re-solves problems from scratch.*

- [ ] **4.1** Copy-pasted near-identical blocks — flag 3+ repetitions of the same logic with minor variations.
- [ ] **4.2** Multiple implementations of the same concern (two date formatters, two API clients, two auth helpers). Identify the canonical one; flag the rest.
- [ ] **4.3** Dead code: unused functions, imports, variables, commented-out blocks, and orphaned files from abandoned iterations.
- [ ] **4.4** God files: single files over ~500 lines doing everything; components mixing data access, business logic, and presentation.
- [ ] **4.5** Inconsistent patterns across the codebase (async/await vs .then vs callbacks; three styling approaches; mixed naming conventions). Pick the dominant pattern and flag deviations.
- [ ] **4.6** **Code bloat as a first-class finding:** unnecessary code and unused dependencies are maintenance cost and attack surface, not just untidiness. Flag every unused dependency in the manifest specifically.

## CODE-5: Data & State

- [ ] **5.1** Database transactions wrap multi-step writes; partial failure cannot leave corrupt state. Money/inventory/entitlement writes without transactions = `BLOCKER`.
- [ ] **5.2** No N+1 query patterns (loops firing a query per iteration).
- [ ] **5.3** Indexes exist on columns used in WHERE/JOIN/ORDER BY on tables expected to grow.
- [ ] **5.4** Schema changes go through migrations — no hand-edited schemas or ORM-implied drift.
- [ ] **5.5** No direct state mutation where the framework expects immutability (React state, Redux, Vue reactivity caveats).
- [ ] **5.6** Concurrency: no read-modify-write on shared records without locking/optimistic versioning where it matters (counters, balances, seats).

## CODE-6: Performance

*AI prioritizes correctness over efficiency; performance is almost never in the prompt.*

- [ ] **6.1** No full-table scans or unbounded fetches — every list endpoint has pagination or limits.
- [ ] **6.2** No synchronous operations that should be batched or async (per-item network calls in loops, blocking I/O in request handlers).
- [ ] **6.3** No redundant recomputation in hot paths or render loops (missing memoization where it demonstrably matters, recreated clients/connections per request).
- [ ] **6.4** Payload sizes sane: no shipping entire tables to the client to filter in the browser.
- [ ] **6.5** Obvious algorithmic issues: nested loops over large collections where a map/set lookup was available.

## CODE-7: Resource Management

- [ ] **7.1** Connections, file handles, listeners, and subscriptions are closed/cleaned up (missing cleanup in useEffect; DB clients created per call and never released).
- [ ] **7.2** Timeouts on all external calls — one slow third-party API must not hang the whole request chain.
- [ ] **7.3** Loops and recursion have termination guarantees on malformed input.
- [ ] **7.4** Memory: no unbounded caches, ever-growing arrays, or event-listener accumulation.

## CODE-8: Operational Resilience & Observability

*Production vibe-coded apps require constant maintenance — email breaks, OAuth fails, databases go down — and almost never have observability because nobody prompted for it.*

- [ ] **8.1** Graceful degradation for every third-party integration: what happens when the email provider, payment processor, OAuth callback, or LLM API fails? There must be a defined answer in code.
- [ ] **8.2** Retry with backoff on transient external failures; no infinite retries; no retry on non-idempotent operations without safeguards.
- [ ] **8.3** Logging exists and is structured enough to diagnose an incident (request IDs, error context) — total absence of logging is a finding.
- [ ] **8.4** Health checks and at least minimal monitoring/alerting hooks exist for anything deployed.
- [ ] **8.5** Startup and shutdown are clean: app fails fast on missing config rather than limping with undefined behavior.

## CODE-9: Configuration & Environment

- [ ] **9.1** No hardcoded URLs, ports, or magic numbers scattered through code — centralized config.
- [ ] **9.2** No localhost/dev URLs reachable in production code paths.
- [ ] **9.3** Dev/prod configuration is separated; environment is detected explicitly, not inferred by accident.
- [ ] **9.4** Console.log debugging removed from production paths.
- [ ] **9.5** Required environment variables validated at startup with clear errors.

## CODE-10: Dependencies & APIs (correctness dimension)

- [ ] **10.1** **Hallucinated APIs:** verify calls against the actual library versions in the lockfile — methods that don't exist, wrong signatures, options objects with invented keys. LLMs do this constantly and it fails only at runtime in dynamic languages.
- [ ] **10.2** Libraries introduced without justification — flag anything a stdlib call or existing dependency already covered.
- [ ] **10.3** Version compatibility: code written for library v2 while lockfile pins v4 (or vice versa).

## CODE-11: Testing & Maintainability

- [ ] **11.1** Test coverage is concentrated on core business logic, not just trivial code. Flag critical paths (money, auth, data mutation) with zero tests.
- [ ] **11.2** Tests assert meaningful outcomes (see CODE-1.5 for fake tests).
- [ ] **11.3** README and comments describe behavior the code actually has — flag drift from iteration.
- [ ] **11.4** Types and validation exist at module boundaries; flag pervasive `any`/untyped interfaces on public surfaces.
- [ ] **11.5** The build actually builds from a clean checkout with documented steps.

## Review Procedure Notes

1. **Run CODE-1 (fake implementations) first.** Everything else assumes the code does what it appears to do; verify that assumption before spending effort elsewhere.
2. **Run CODE-2 (regression) on every review**, comparing against the previously reviewed state. Never assume features that worked last time still work.
3. Where the environment permits, **execute the code** beyond what CI's check run already proves: exercise key flows, and run any gate CI does not cover (or whose result you doubt). Do not re-run the gates CI ran on the exact head. Report which dynamic checks were performed, which you took from CI, and which were not possible.
4. Cross-reference with the security checklist — several items (console.log debugging, unused dependencies, error leakage) appear in both with different severity framing.
