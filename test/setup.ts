import { vi } from "vitest";

/**
 * Global test setup — keeps unit tests off the network and away from real credentials.
 *
 * Several modules build clients from `process.env` with non-null assertions
 * (`src/lib/supabase/admin.ts:9-13` is the sharpest: a service-role key that
 * bypasses RLS, used for `rate_limit_hit`, which WRITES). Vitest does not load
 * `.env.local` on its own, so this only matters when the vars are already in the
 * shell — a sourced .env.local, a `vercel env pull`, a misconfigured CI step.
 * Cheap insurance against a test that forgets to mock its client.
 *
 * Scrubbing env is the guarantee that actually holds; the fetch trap is a second
 * line that a module capturing `fetch` at import time could still slip past.
 */
for (const key of [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "MOYASAR_SECRET_KEY",
  "MOYASAR_WEBHOOK_SECRET",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_FROM",
]) {
  delete process.env[key];
}

// Throws synchronously rather than rejecting, so an unawaited call still fails
// loudly. Stubbed via vi so a test that legitimately needs a fetch double can
// restore it with vi.unstubAllGlobals().
vi.stubGlobal("fetch", () => {
  throw new Error("network disabled in tests: a unit test attempted a real fetch()");
});

export {};
