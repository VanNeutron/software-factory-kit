---
name: review-code
description: The code lens for a review — a short, correctness-first checklist of the ways AI-written code fails. Use when you review a finished diff (the `reviewer` agent has it preloaded), and in the main session before you call a Normal or Sensitive change done.
---

# Code lens

Judge the change against its stated goal and the project's standards, not against how you would write it. Correctness only: no style, nothing a linter enforces. An item below is a reason to look, not a reason to report.

## Check in this order

1. **It is real.** No hardcoded results in place of logic, no stub or mock in a production path, no screen that shows success while the operation does nothing. Tests exercise the real code and assert something that matters. Claims in comments and the PR match the code.
2. **Nothing regressed.** Compare with the code before the change. Look for validation, error handling, auth calls or edge cases that a "refactor" removed. Look for a second implementation of something that already exists.
3. **It fails correctly.** Each external call has a failure branch. No empty catch, no missing `await`, no silent `null` on error. Boundary values work: empty, null, zero, negative, very long, unicode.
4. **Data and state** (where the project has them). Multi-step writes are in a transaction. Schema changes go through migrations. No read-modify-write on a shared record without a lock. No query in a loop, no unbounded fetch.
5. **Resources.** Listeners, timers, connections and subscriptions are cleaned up. External calls have a timeout. Loops end on bad input.
6. **Dependencies and APIs.** Each call exists in the library version the lockfile pins. No new library where the platform or an existing one does the job.
7. **Leftovers from this change.** Dead code, unused imports, debug logging, a localhost URL.

## Tests

- A test that proves an absence (no leak, no write, nothing changed) must fail when its guard is removed. On a Sensitive change, spot-check one: break the guard, run the test, revert.
- An absence asserted against an empty table proves nothing. The fixture must hold data, and the test must assert unchanged and non-zero.

## Scope

- Stay inside the change. Note a problem outside it as a follow-up, in one line.
- Judge platform support only for the devices the project's `CLAUDE.md` names.
- For a Sensitive change on an app with a backend, also read `catalogue.md` in this skill's folder. It holds the full item list (CODE-1 to CODE-11).
