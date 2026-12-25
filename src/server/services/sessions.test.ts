import { describe, expect, test as it, vi } from "vitest";
import { endSession, openSessions, type SessionsApi } from "./sessions";

const older = {
  id: "a",
  token: "ta",
  createdAt: new Date(1),
  updatedAt: new Date(10),
  userAgent: "Firefox",
};
const newer = {
  id: "b",
  token: "tb",
  createdAt: new Date(2),
  updatedAt: new Date(20),
  userAgent: null,
};

function fake() {
  const revokeSession = vi.fn<SessionsApi["api"]["revokeSession"]>().mockResolvedValue({});
  const auth: SessionsApi = {
    api: {
      listSessions: vi.fn<SessionsApi["api"]["listSessions"]>().mockResolvedValue([older, newer]),
      getSession: vi
        .fn<SessionsApi["api"]["getSession"]>()
        .mockResolvedValue({ session: { id: "b" } }),
      revokeSession,
      revokeOtherSessions: vi.fn<SessionsApi["api"]["revokeOtherSessions"]>().mockResolvedValue({}),
    },
  };
  return { auth, revokeSession };
}

describe("openSessions", () => {
  it("ACC-035 lists the sessions by last use, marks this one, and holds no token", async () => {
    const view = await openSessions(fake().auth, new Headers());
    expect(view.map((s) => [s.id, s.current, s.device])).toEqual([
      ["b", true, "Unknown device"],
      ["a", false, "Firefox"],
    ]);
    expect(JSON.stringify(view)).not.toContain("ta");
  });
});

describe("endSession", () => {
  it("ACC-035 ends a session of the user by its id, and nothing for an unknown id", async () => {
    const { auth, revokeSession } = fake();
    expect(await endSession(auth, new Headers(), "a")).toBe(true);
    expect(revokeSession).toHaveBeenCalledWith(expect.objectContaining({ body: { token: "ta" } }));
    expect(await endSession(auth, new Headers(), "someone-else")).toBe(false);
    expect(revokeSession).toHaveBeenCalledTimes(1);
  });
});
