/**
 * Global test setup — makes it impossible for a unit test to reach a real backend.
 *
 * `src/lib/supabase/admin.ts` builds a service-role client from
 * NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY with non-null assertions,
 * so if those ever leak into the shell (a sourced .env.local, a `vercel env pull`)
 * a test that forgets to mock the client would talk to production with a key that
 * bypasses RLS. `rate_limit_hit` is a WRITE, so that is not a harmless read.
 *
 * Mocking each module is necessary but not sufficient — one mistyped module path
 * and the real client is back. Scrubbing the credentials and killing fetch is the
 * guarantee that holds regardless of what any individual test forgets.
 */
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

globalThis.fetch = (() => {
  throw new Error("network disabled in tests: a unit test attempted a real fetch()");
}) as typeof fetch;
