/**
 * Resolve a user-supplied post-auth redirect target to a safe, same-origin path.
 *
 * Only same-origin absolute paths are allowed. A naive `startsWith("/") &&
 * !startsWith("//")` guard is not enough: browsers (and the WHATWG URL parser)
 * normalize a backslash to a forward slash for http/https, so `/\evil.com`
 * resolves to `https://evil.com/` — an off-site redirect that slips past the
 * `//` check. Resolving against a fixed origin and confirming it stayed
 * same-origin rejects protocol-relative (`//host`), backslash-trick (`/\host`),
 * and absolute-URL values alike. Anything that doesn't stay same-origin returns
 * `fallback`.
 */
export function safeRedirectPath(raw: unknown, fallback = "/"): string {
  if (typeof raw !== "string" || !raw.startsWith("/")) return fallback;
  try {
    const url = new URL(raw, "http://localhost");
    if (url.origin !== "http://localhost") return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
