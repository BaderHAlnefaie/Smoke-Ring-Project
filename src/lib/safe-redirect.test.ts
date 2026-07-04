import { describe, it, expect } from "vitest";
import { safeRedirectPath } from "./safe-redirect";

describe("safeRedirectPath", () => {
  it("allows same-origin absolute paths", () => {
    expect(safeRedirectPath("/en")).toBe("/en");
    expect(safeRedirectPath("/en/orders?tab=open#top")).toBe("/en/orders?tab=open#top");
  });

  it("rejects protocol-relative URLs", () => {
    expect(safeRedirectPath("//evil.com")).toBe("/");
  });

  it("rejects the backslash trick that browsers normalize to //host", () => {
    expect(safeRedirectPath("/\\evil.com")).toBe("/");
    expect(safeRedirectPath("/\\/evil.com")).toBe("/");
  });

  it("rejects absolute URLs and non-http schemes", () => {
    expect(safeRedirectPath("https://evil.com")).toBe("/");
    expect(safeRedirectPath("javascript:alert(1)")).toBe("/");
  });

  it("rejects non-path and non-string input, using the provided fallback", () => {
    expect(safeRedirectPath("relative", "/en")).toBe("/en");
    expect(safeRedirectPath(null, "/en")).toBe("/en");
    expect(safeRedirectPath(undefined, "/en")).toBe("/en");
  });
});
