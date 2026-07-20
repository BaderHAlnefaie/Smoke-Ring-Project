import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * `vi.mock` factories are hoisted above the imports, so anything they reference
 * has to be created with `vi.hoisted()` — a plain outer `const` would still be in
 * the temporal dead zone when the factory runs.
 *
 * The factory form is mandatory here, not stylistic: bare `vi.mock(path)` automocks
 * by importing the real module to read its export shape, which drags in
 * `server-only` and `@supabase/supabase-js` and fails before any test runs.
 */
const { mockRpc, mockCreateAdminClient } = vi.hoisted(() => {
  const mockRpc = vi.fn();
  return { mockRpc, mockCreateAdminClient: vi.fn(() => ({ rpc: mockRpc })) };
});

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mockCreateAdminClient }));
vi.mock("@/lib/log", () => ({
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { rateLimit, clientIp } from "./rate-limit";
import { log } from "@/lib/log";

const warn = vi.mocked(log.warn);

beforeEach(() => {
  // mockReset, not clearAllMocks: clearAllMocks wipes recorded calls but leaves
  // an unconsumed `mockResolvedValueOnce` queued, which would then leak into the
  // next test. Reset drains that queue, so implementations are re-established
  // from scratch below.
  mockRpc.mockReset();
  mockCreateAdminClient.mockReset();
  mockCreateAdminClient.mockReturnValue({ rpc: mockRpc });
  mockRpc.mockResolvedValue({ data: true, error: null });
  vi.mocked(log.warn).mockClear();
});

describe("rateLimit — allow/deny semantics", () => {
  it("allows when the limiter reports the call is under the limit", async () => {
    mockRpc.mockResolvedValue({ data: true, error: null });
    await expect(rateLimit("orders:u1", { max: 10, windowSeconds: 60 })).resolves.toBe(true);
  });

  it("denies when the limiter reports the window is exhausted", async () => {
    mockRpc.mockResolvedValue({ data: false, error: null });
    await expect(rateLimit("orders:u1", { max: 10, windowSeconds: 60 })).resolves.toBe(false);
  });

  it("maps the rule onto the rate_limit_hit RPC parameter names", async () => {
    await rateLimit("otp:user@example.com", { max: 5, windowSeconds: 600 });
    expect(mockRpc).toHaveBeenCalledWith("rate_limit_hit", {
      p_key: "otp:user@example.com",
      p_max: 5,
      p_window_seconds: 600,
    });
  });
});

describe("rateLimit — error handling (fail open vs fail closed)", () => {
  it("fails OPEN by default when the limiter returns an error", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(rateLimit("orders:u1", { max: 10, windowSeconds: 60 })).resolves.toBe(true);
    expect(warn).toHaveBeenCalledWith(
      "rate_limit_error",
      expect.objectContaining({ key: "orders:u1", message: "boom", failClosed: false }),
    );
  });

  it("fails CLOSED when the rule opts in, so a broken limiter cannot disable throttling", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(
      rateLimit("otp:user@example.com", { max: 5, windowSeconds: 600, failClosed: true }),
    ).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith(
      "rate_limit_error",
      expect.objectContaining({ failClosed: true }),
    );
  });

  it("treats an explicit failClosed:false the same as omitting it", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    await expect(
      rateLimit("orders:u1", { max: 10, windowSeconds: 60, failClosed: false }),
    ).resolves.toBe(true);
  });

  it("fails open when createAdminClient itself throws (e.g. missing service-role key)", async () => {
    mockCreateAdminClient.mockImplementation(() => {
      throw new Error("missing SUPABASE_SERVICE_ROLE_KEY");
    });
    await expect(rateLimit("orders:u1", { max: 10, windowSeconds: 60 })).resolves.toBe(true);
    expect(warn).toHaveBeenCalledWith(
      "rate_limit_exception",
      expect.objectContaining({ message: "missing SUPABASE_SERVICE_ROLE_KEY" }),
    );
  });

  it("fails closed when createAdminClient throws on a failClosed rule", async () => {
    mockCreateAdminClient.mockImplementation(() => {
      throw new Error("missing SUPABASE_SERVICE_ROLE_KEY");
    });
    await expect(
      rateLimit("otp:user@example.com", { max: 5, windowSeconds: 600, failClosed: true }),
    ).resolves.toBe(false);
  });

  it("fails open when the RPC promise rejects (network/transport failure)", async () => {
    mockRpc.mockRejectedValue(new Error("ECONNRESET"));
    await expect(rateLimit("orders:u1", { max: 10, windowSeconds: 60 })).resolves.toBe(true);
    expect(warn).toHaveBeenCalledWith(
      "rate_limit_exception",
      expect.objectContaining({ message: "ECONNRESET" }),
    );
  });

  it("fails closed when the RPC promise rejects on a failClosed rule", async () => {
    mockRpc.mockRejectedValue(new Error("ECONNRESET"));
    await expect(
      rateLimit("otp:user@example.com", { max: 5, windowSeconds: 600, failClosed: true }),
    ).resolves.toBe(false);
  });

  it("stringifies a non-Error throw rather than logging undefined", async () => {
    mockRpc.mockRejectedValue("plain string failure");
    await expect(rateLimit("orders:u1", { max: 10, windowSeconds: 60 })).resolves.toBe(true);
    expect(warn).toHaveBeenCalledWith(
      "rate_limit_exception",
      expect.objectContaining({ message: "plain string failure" }),
    );
  });

  it("uses distinct log events for RPC errors and thrown exceptions", async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    await rateLimit("k", { max: 1, windowSeconds: 1 });
    mockRpc.mockRejectedValue(new Error("boom"));
    await rateLimit("k", { max: 1, windowSeconds: 1 });

    const events = warn.mock.calls.map(([event]) => event);
    expect(events).toEqual(["rate_limit_error", "rate_limit_exception"]);
  });

  it("prefers the error branch when the RPC returns both data and an error", async () => {
    // error is checked before data, so a failClosed rule denies even though
    // data would have allowed.
    mockRpc.mockResolvedValue({ data: true, error: { message: "degraded" } });
    await expect(
      rateLimit("otp:user@example.com", { max: 5, windowSeconds: 600, failClosed: true }),
    ).resolves.toBe(false);
  });
});

describe("rateLimit — null/undefined RPC responses", () => {
  it("allows when the RPC resolves null without an error", async () => {
    // `data !== false` is deliberately permissive for ordinary traffic.
    mockRpc.mockResolvedValue({ data: null, error: null });
    await expect(rateLimit("orders:u1", { max: 10, windowSeconds: 60 })).resolves.toBe(true);
  });

  it("allows when the RPC resolves undefined without an error", async () => {
    mockRpc.mockResolvedValue({ data: undefined, error: null });
    await expect(rateLimit("orders:u1", { max: 10, windowSeconds: 60 })).resolves.toBe(true);
  });

  // KNOWN GAP — `failClosed` is only consulted on the error/throw branches; the
  // `data !== false` check at rate-limit.ts:43 has no failClosed awareness. A
  // null that arrives WITHOUT an `error` set therefore allows the request on the
  // OTP paths (src/app/[lang]/sign-in/actions.ts:83-88), which is the outcome
  // failClosed exists to prevent.
  //
  // Reachability is narrow: PostgREST sets `error` (PGRST202) for a missing or
  // mismatched RPC, and migration 0004's `rate_limit_hit` is `returns boolean`
  // ending in `return v_count <= p_max`, so it cannot currently return null. The
  // live route is a future migration making the return nullable.
  //
  // Fixing it is out of scope for a tests-only milestone; a fix would be
  // `failClosed ? data === true : data !== false`. Two tests below: one pins
  // today's behaviour so a change is never silent, one declares the behaviour we
  // actually want and is marked `.fails` so it stops failing once fixed.
  it("pins current behaviour: a null response allows even on a failClosed rule", async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await expect(
      rateLimit("otp:user@example.com", { max: 5, windowSeconds: 600, failClosed: true }),
    ).resolves.toBe(true);
  });

  it.fails("DESIRED: a null response should deny on a failClosed rule", async () => {
    mockRpc.mockResolvedValue({ data: null, error: null });
    await expect(
      rateLimit("otp:user@example.com", { max: 5, windowSeconds: 600, failClosed: true }),
    ).resolves.toBe(false);
  });
});

describe("clientIp", () => {
  const withHeaders = (init: Record<string, string>) => clientIp(new Headers(init));

  it("returns a single x-forwarded-for value", () => {
    expect(withHeaders({ "x-forwarded-for": "203.0.113.5" })).toBe("203.0.113.5");
  });

  it("takes the first hop from a multi-value chain and trims it", () => {
    // Headers normalises surrounding whitespace on construction, so the .trim()
    // in clientIp is only reachable via the inner spacing of a proxy chain.
    expect(withHeaders({ "x-forwarded-for": "1.1.1.1 , 2.2.2.2 , 3.3.3.3" })).toBe("1.1.1.1");
  });

  it("takes the first hop when the header was appended twice", () => {
    const headers = new Headers();
    headers.append("x-forwarded-for", "1.1.1.1");
    headers.append("x-forwarded-for", "2.2.2.2");
    expect(clientIp(headers)).toBe("1.1.1.1");
  });

  it("prefers x-forwarded-for over x-real-ip", () => {
    expect(
      withHeaders({ "x-forwarded-for": "203.0.113.5", "x-real-ip": "198.51.100.9" }),
    ).toBe("203.0.113.5");
  });

  it("falls back to x-real-ip when x-forwarded-for is absent", () => {
    // The .trim() on this branch is defensive only — Headers strips leading and
    // trailing whitespace (and tabs) on construction, so it is unreachable.
    expect(withHeaders({ "x-real-ip": "198.51.100.9" })).toBe("198.51.100.9");
  });

  it("falls back to x-real-ip when x-forwarded-for is present but empty", () => {
    expect(withHeaders({ "x-forwarded-for": "", "x-real-ip": "198.51.100.9" })).toBe(
      "198.51.100.9",
    );
  });

  it("treats a whitespace-only x-forwarded-for as absent", () => {
    // Headers trims on construction, so "   " becomes "" and falls through.
    expect(withHeaders({ "x-forwarded-for": "   " })).toBe("unknown");
  });

  it("matches header names case-insensitively", () => {
    expect(withHeaders({ "X-Forwarded-For": "203.0.113.5" })).toBe("203.0.113.5");
  });

  it("returns 'unknown' when neither header is present", () => {
    expect(withHeaders({})).toBe("unknown");
  });

  // KNOWN GAP — "," survives Headers normalisation, so split(",")[0].trim() is ""
  // and the truthiness check at rate-limit.ts:57 has already passed, skipping the
  // x-real-ip fallback. Every request sending it shares one bucket keyed on ""
  // — and on the failClosed OTP paths a shared bucket produces hard denials for
  // unrelated users. Fixing it is out of scope for a tests-only milestone.
  it("pins current behaviour: a comma-only x-forwarded-for yields an empty-string key", () => {
    expect(withHeaders({ "x-forwarded-for": "," })).toBe("");
    expect(withHeaders({ "x-forwarded-for": ", 203.0.113.5" })).toBe("");
    // and it does so even when a usable x-real-ip is present
    expect(withHeaders({ "x-forwarded-for": ",", "x-real-ip": "198.51.100.9" })).toBe("");
  });

  it.fails("DESIRED: an unusable x-forwarded-for should fall back to x-real-ip", () => {
    expect(withHeaders({ "x-forwarded-for": ",", "x-real-ip": "198.51.100.9" })).toBe(
      "198.51.100.9",
    );
  });

  it("KNOWN GAP: ports are not stripped, so port rotation fragments the bucket", () => {
    // A client rotating source ports gets a fresh window each time.
    expect(withHeaders({ "x-forwarded-for": "203.0.113.5:1234" })).toBe("203.0.113.5:1234");
  });

  it("passes through IPv6 addresses verbatim", () => {
    expect(withHeaders({ "x-forwarded-for": "2001:db8::1" })).toBe("2001:db8::1");
  });
});
