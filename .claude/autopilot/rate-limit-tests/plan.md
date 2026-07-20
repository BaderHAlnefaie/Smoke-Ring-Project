# Autopilot — rate-limit.ts test coverage

## Research

- Target: `src/lib/rate-limit.ts:31` `rateLimit()`, `src/lib/rate-limit.ts:56` `clientIp()`. No existing test file.
- **Blocker discovered (empirical):** `src/lib/rate-limit.ts:1` is `import "server-only"`. `server-only` is NOT in `package.json` and NOT in `node_modules` — Next.js resolves it at build time. A probe test importing the module failed: `Cannot find package 'server-only'`. Any test of this module must neutralise that import first.
- **Precedent:** all 4 existing test files (`money.test.ts`, `inventory.test.ts`, `safe-redirect.test.ts`, `moyasar/webhook.test.ts`) test *pure* functions and use **zero mocking** — plain `import { fn } from "./mod"`. This module is the repo's first test needing dependency mocking, so there is no in-repo precedent for the mocking style; I follow standard vitest idiom (`vi.mock` with factory).
- **Config:** `vitest.config.ts` — `environment: "node"`, `include: ["src/**/*.test.ts"]`, alias `@` → `./src`.
- **Contract:** `supabase/migrations/0004_rpcs_lifecycle_ratelimit.sql` — `rate_limit_hit(p_key text, p_max integer, p_window_seconds integer) returns boolean`. So `data` is `true`/`false`; `data !== false` (`rate-limit.ts:45`) treats null/undefined as ALLOW.
- **Blast radius (11 call sites, read-only — none change):**
  - `src/app/api/orders/route.ts:48-50` — per-user + per-IP, fail-open.
  - `src/app/[lang]/sign-in/actions.ts:82-88,136-142` — OTP send/verify, `failClosed: true`.
- **Dependencies to mock:** `@/lib/supabase/admin` (`createAdminClient`), `@/lib/log` (`log.warn`).

## Decision: how to neutralise `server-only`

Chosen: add an alias in `vitest.config.ts` mapping `server-only` → an empty stub file.

Rejected alternatives:
- *Install `server-only` as a devDependency* — adds a production-adjacent package to satisfy a test; heavier and touches the dependency tree.
- *`vi.mock("server-only")` per test file* — relies on mock interception beating Vite resolution, and must be repeated in every future server-only test.
- *Refactor `rate-limit.ts` to extract pure logic* — changes source for testability; larger blast radius on a security-sensitive file. Non-goal.

The alias is one line, adds no dependency, and unblocks testing **every** `server-only` module in the repo (`log.ts`, `supabase/admin.ts`, `db/*`), which is the repo-wide win.

## Slices

### Slice 1 — make server-only modules testable
- Files: `vitest.config.ts`, new `src/test/stubs/server-only.ts`
- Proof: the previously-failing probe import now succeeds.
- Command: `npx vitest run src/lib/rate-limit.test.ts`

### Slice 2 — `clientIp()` coverage
- Files: new `src/lib/rate-limit.test.ts`
- Cases: single XFF · multi-value XFF takes first · trims whitespace · falls back to `x-real-ip` · XFF precedence over real-ip · empty XFF falls through · whitespace-only real-ip → `"unknown"` · neither header → `"unknown"`
- Command: `npx vitest run src/lib/rate-limit.test.ts`

### Slice 3 — `rateLimit()` coverage
- Cases: RPC `true` → allow · RPC `false` → deny · RPC `null` → allow (documents `data !== false`) · RPC error + default → **fail open** · RPC error + `failClosed:true` → **fail closed** · RPC error + `failClosed:false` → fail open · thrown exception + default → fail open · thrown exception + `failClosed:true` → fail closed · correct RPC params passed (`p_key`/`p_max`/`p_window_seconds`) · warn logged on error path
- Command: `npx vitest run src/lib/rate-limit.test.ts`

## Non-goals (scope fence)
- No change to `rate-limit.ts` source. No change to any of the 11 call sites.
- No migration changes. No integration test against a real Supabase.
- No CI workflow changes.

## Rollback
Single branch `autopilot/rate-limit-tests`; delete branch / close PR. Only additive files plus one alias line in `vitest.config.ts`. No runtime code path is touched, so production behaviour cannot change.

## Risks
- **R1** — vitest alias could shadow a real `server-only` if it is ever installed. Mitigation: stub is empty and only affects the test runner, matching what Next injects server-side anyway.
- **R2** — mocking `createAdminClient` risks tests that assert only mock behaviour ("tests that test the mock"). Mitigation: assert *observable* return values (`true`/`false`) and RPC arguments, not internal call plumbing.
- **R3** — 5b "run the app for real" is weak: this is a `server-only` lib with no user-visible surface. Substituting `next build`. Reported as substituted, NOT satisfied.
