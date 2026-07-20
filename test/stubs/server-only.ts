/**
 * Test-runner stub for the `server-only` marker package.
 *
 * `server-only` is not a real dependency — Next.js aliases the bare specifier to
 * its own compiled copy at build time and installs a client-layer rule that errors
 * if a server module is pulled into a client bundle. Under vitest there is no such
 * alias, so importing any `server-only` module fails to resolve.
 *
 * Aliasing it to this empty module lets those modules be unit tested. It affects
 * the test runner ONLY — the real client/server boundary is still enforced by
 * Next's webpack config during `next build`.
 */
export {};
