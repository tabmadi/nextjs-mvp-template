import { describe, expect, test as it, vi } from "vitest";
import { securityEvent } from "./security-log";

describe("securityEvent", () => {
  it("writes one JSON line with the event and its fields", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    securityEvent("sign_in_failed", { reason: "wrong_password" });
    const line: unknown = JSON.parse(String(warn.mock.calls[0]?.[0]));
    expect(line).toMatchObject({
      type: "security",
      event: "sign_in_failed",
      reason: "wrong_password",
    });
    warn.mockRestore();
  });
});
