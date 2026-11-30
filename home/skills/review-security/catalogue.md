## SEC-1: Secrets & Credentials

- [ ] **1.1** No hardcoded API keys, tokens, passwords, or connection strings anywhere in source — including test files, comments, seed scripts, and example configs. Grep for patterns: `sk-`, `api_key`, `apikey`, `secret`, `password`, `token`, `Bearer `, `-----BEGIN`.
- [ ] **1.2** No secrets in git history, not just current files (`git log -p` scan / gitleaks-style check on history).
- [ ] **1.3** `.env` files are in `.gitignore`; `.env.example` contains placeholder values only, never real ones.
- [ ] **1.4** No server-side API keys in frontend/client-side code or bundled JS. LLMs habitually place the key next to the fetch call. Scan the built client bundle, not just source.
- [ ] **1.5** No **known-default / commonly shared secrets**. LLMs emit the same example JWT secrets and keys across thousands of projects (e.g., `secret`, `changeme`, `your-secret-key`, tutorial-derived strings). Check secrets against known-common values, not just for presence.
- [ ] **1.6** Secrets are never returned in application responses (API payloads, error bodies, health endpoints, debug routes).
- [ ] **1.7** Secrets are loaded from environment/secret manager server-side only; verify server-side keys cannot reach the frontend through any serialization path (props, initial state hydration, config endpoints).

## SEC-2: Backend-as-a-Service / Row Level Security

*Highest-prevalence vibe-coding vulnerability class (ref: CVE-2025-48757 — 170+ Lovable/Supabase apps exposed via missing RLS).*

- [ ] **2.1** If the stack uses Supabase (or any BaaS with client-side keys): **Row Level Security is enabled on every table.** A missing `ENABLE ROW LEVEL SECURITY` is treated identically to a missing authentication check on an API route. `BLOCKER`.
- [ ] **2.2** Every table has explicit RLS policies per operation (SELECT / INSERT / UPDATE / DELETE), scoped to the authenticated user (e.g., `user_id = auth.uid()`), not permissive `true` policies.
- [ ] **2.3** The client-side anon/publishable key is acceptable in the browser **only if** 2.1 and 2.2 pass. Anon key + no RLS = full read/write key to the entire database.
- [ ] **2.4** Runtime test: query tables directly with the anon key as an unauthenticated client and as User A attempting User B's rows. Anonymous access must return nothing; cross-user access must fail.
- [ ] **2.5** No service-role / admin keys anywhere in client-reachable code or config.
- [ ] **2.6** Storage buckets (Supabase Storage, S3, GCS) have access policies; nothing sensitive is world-readable.

## SEC-3: Authentication

- [ ] **3.1** Every endpoint that touches data requires authentication — LLMs commonly protect the login route and forget the data routes. Enumerate all routes and verify each.
- [ ] **3.2** **Auth regression check (run every review, not once):** authentication logic is known to be silently altered or partially removed during iterative prompting. Verify auth coverage did not degrade relative to the previous review/commit range.
- [ ] **3.3** No forgotten or exposed endpoints that bypass login flows — orphaned debug/test/admin routes from earlier iterations.
- [ ] **3.4** Auth is enforced server-side. Client-side-only checks (hidden buttons, route guards without API enforcement) do not count.
- [ ] **3.5** JWT hygiene: expiry set, signature verified, strong secret, `alg: none` rejected, refresh handled sanely.
- [ ] **3.6** Session tokens: httpOnly cookies preferred over localStorage (flag localStorage usage; context-dependent).
- [ ] **3.7** Password storage: bcrypt/argon2/scrypt with salt. Plaintext, MD5, SHA1, or unsalted hashes = `BLOCKER`.
- [ ] **3.8** Runtime test: hit protected endpoints with no token, an expired token, and a tampered token. All must be rejected.

## SEC-4: Authorization (IDOR / BOLA)

- [ ] **4.1** Object-level authorization on every endpoint: authenticated User A cannot access User B's records by changing an ID in the URL or payload. This is the single most common vibe-code vulnerability. `BLOCKER`.
- [ ] **4.2** Role-based access control verified per endpoint — regular users cannot reach admin data or admin actions.
- [ ] **4.3** Authorization is consistent across all API surfaces (REST, GraphQL resolvers, RPC, websockets, background job triggers).
- [ ] **4.4** Mass assignment: request bodies are not mapped directly onto DB models. Verify a user cannot set `isAdmin`, `role`, `credits`, `price`, or ownership fields via the request payload.
- [ ] **4.5** Runtime test: as User A, request/modify User B's resource by ID on every object type.

## SEC-5: Input Handling & Injection

- [ ] **5.1** All SQL uses parameterized queries / ORM bindings. No string concatenation or interpolation of user input into queries.
- [ ] **5.2** No user input reaching `eval`, `exec`, `os.system`, shell commands, deserialization, or template rendering without sanitization.
- [ ] **5.3** File paths never built from raw user input (path traversal: `../../etc/passwd`).
- [ ] **5.4** Input validation on every API endpoint: type, length, range, format — server-side.
- [ ] **5.5** XSS: no unsanitized user content rendered into HTML. Flag every `dangerouslySetInnerHTML`, `innerHTML`, `v-html`, and template-literal HTML construction.
- [ ] **5.6** File uploads: type and size validated server-side, stored outside webroot, executable extensions rejected, filenames sanitized.

## SEC-6: API & Network Configuration

- [ ] **6.1** CORS is not `*` with credentials enabled; allowed origins are an explicit list.
- [ ] **6.2** Rate limiting on auth endpoints, password reset, and expensive operations.
- [ ] **6.3** Debug mode, verbose errors, and stack traces disabled in production configuration.
- [ ] **6.4** API error responses do not leak internals (DB errors, file paths, framework versions, query text).
- [ ] **6.5** HTTPS enforced; security headers present (CSP, HSTS, X-Frame-Options, X-Content-Type-Options).
- [ ] **6.6** Webhooks verify signatures before processing.

## SEC-7: Data Protection & Privacy

- [ ] **7.1** No PII logged in plaintext. Flag every `console.log(user)`, request-body logging, and token logging.
- [ ] **7.2** Sensitive data encrypted at rest where the platform supports it; TLS in transit everywhere.
- [ ] **7.3** File/bucket permissions are least-privilege; no public buckets or world-readable uploads.
- [ ] **7.4** Data retention: no unbounded accumulation of sensitive data with no deletion path (relevant for apps in scope of the privacy law of your country).

## SEC-8: Dependencies & Supply Chain

- [ ] **8.1** **Verify every package in the manifest resolves to the intended, legitimate registry project.** LLMs hallucinate package names, and attackers register those names (slopsquatting). This check is cheap and mandatory — run it as its own step.
- [ ] **8.2** No dependencies with known CVEs; nothing pinned to old vulnerable versions or left unpinned entirely. Lockfile present.
- [ ] **8.3** Flag libraries the AI introduced without clear necessity — each unused or unjustified dependency is attack surface. Do not assume popular libraries are secure by default.
- [ ] **8.4** No install scripts or postinstall hooks doing anything unexpected.

## SEC-9: Infrastructure-as-Code & Deployment

- [ ] **9.1** Review any IaC (Terraform, CDK, Docker, deploy config) with the same rigor as app code. AI-generated IaC inherits insecure defaults from training data.
- [ ] **9.2** No public storage buckets, open security groups (0.0.0.0/0 on non-web ports), or disabled logging in generated infra.
- [ ] **9.3** Cloud IAM roles and service accounts are least-privilege, not `*:*`.
- [ ] **9.4** Container images: no secrets baked in, non-root user, pinned base images.

## SEC-10: AI-Layer Risks (if the application itself calls LLMs)

- [ ] **10.1** Prompt injection: user-supplied or retrieved content reaching an LLM is treated as untrusted; injected instructions cannot trigger privileged actions.
- [ ] **10.2** Agent/tool actions initiated by LLM output are permission-gated; no data exfiltration path via manipulated agent actions (e.g., LLM output constructing URLs/emails containing user data).
- [ ] **10.3** LLM API keys server-side only (see SEC-1.4); per-user rate limits on LLM endpoints (cost abuse).
- [ ] **10.4** LLM outputs rendered to users are sanitized (XSS via model output).

## SEC-11: Server-Side Trust & Business Logic

- [ ] **11.1** Business logic enforced server-side: prices, quantities, discounts, permissions, and entitlements are never trusted from the client.
- [ ] **11.2** State-changing operations are idempotent or protected against replay/double-submit where money or inventory is involved.
- [ ] **11.3** No client-controlled redirect targets (open redirect).

## SEC-12: Fingerprint & Scanner Exposure

- [ ] **12.1** Vibe-coded apps share recognizable default scaffolding, and attackers scan for it specifically. Flag stock error pages, default route naming, platform-default configs, and framework boilerplate that advertises "AI-generated, likely unaudited."
- [ ] **12.2** Remove or restrict platform metadata endpoints, default health/info routes exposing versions, and generator comments in HTML.

## Runtime Verification Requirement

Static reads are insufficient. Where the environment permits, the agent must actually exercise the application:

1. Request protected endpoints without credentials.
2. Request another user's resources with valid credentials (IDOR probe on every object type).
3. Query BaaS tables directly with the client key.
4. Submit malformed/oversized/injection-pattern input to endpoints.
5. Inspect the built client bundle for secrets.

Report which runtime checks were performed and which were not possible, so gaps are explicit.
