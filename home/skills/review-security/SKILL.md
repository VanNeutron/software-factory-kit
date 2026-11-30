---
name: review-security
description: The security lens for a design or a finished change — what an attacker can make it do, and what data can leak. Use for every Sensitive change (sign-in, customer or employee data, payments, uploads, money, schema, backups, CI and deploy config, dependencies), on the one-page spec and again on the finished diff. The `reviewer` agent has it preloaded.
---

# Security lens

The question is not "does it work" but "what can someone make it do that it was never meant to do". Assume each input is hostile and reachable. "It is only a prototype" is not a mitigation. Look hardest at what made the build easier: the open setting, the skipped check, the hardcoded value.

First identify the architecture. Mark a whole section "N/A" with the reason in one line when it does not apply (a static site has no sessions). An item is a reason to look, not a reason to report.

## Check in this order

1. **Secrets.** No key, token, password or connection string in source, tests, comments, example config, the built client bundle or git history. `.env` is ignored; `.env.example` holds placeholders only. No server key reaches the browser.
2. **Access control** (apps with sign-in). Each route that touches data needs authentication, on the server. User A cannot read or change User B's record by changing an ID. A request body cannot set role, price or owner fields. Auth coverage did not shrink in this change.
3. **Input.** No user input reaches SQL, a shell, `eval`, a file path or HTML without binding or escaping. Flag each `innerHTML`, `dangerouslySetInnerHTML` and `v-html`. Uploads are checked on the server for type and size.
4. **Data exposure.** No customer or employee data in the repo, logs, error messages or URLs. Errors do not leak internals.
5. **Configuration.** No wildcard CORS with credentials, no unsafe bind address, no debug mode in production. Security headers are present and not weakened (CSP, HSTS, frame and content-type options). A CSP change allows the narrowest source that works.
6. **Dependencies and supply chain.** Each new package is the intended, maintained project on the real registry. The lockfile is present. No surprise install scripts. External scripts and fonts are self-hosted or pinned with integrity.
7. **CI and deploy.** Actions are pinned to a commit SHA. `permissions` are least-privilege. A job that holds a deploy secret runs no code from the PR and no dependency install scripts. Secrets never reach a pull-request run from a fork.
8. **Money and business rules** (where present). Prices, discounts and permissions are computed on the server. State changes are safe against replay.

## Rules

- Each finding names the file and line, how an attacker reaches it, and what they get. Rank by real exposure, not by category.
- Where the app runs, probe it: a protected route with no token, another user's record, bad input. Say which probes you ran and which you could not.
- Do not pad. An item with no real path to exposure is left out.
- For an app with sign-in, a database or payments, also read `catalogue.md` in this skill's folder. It holds the full item list (SEC-1 to SEC-12) and the runtime probes.
