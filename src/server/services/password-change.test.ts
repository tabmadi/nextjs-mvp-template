import { APIError } from "better-auth/api";
import { describe, expect, test as it, vi } from "vitest";
import { changePassword, type PasswordChanger } from "./password-change";

const input = {
  email: "erin@example.com",
  current: "correct horse battery",
  next: "a different long secret",
};

// A Better Auth that answers once, with a value or with an error.
function fake(answer: { value: unknown } | { error: Error }) {
  const changePasswordCall = vi.fn<PasswordChanger["api"]["changePassword"]>();
  if ("error" in answer) {
    changePasswordCall.mockRejectedValue(answer.error);
  } else {
    changePasswordCall.mockResolvedValue(answer.value);
  }
  const auth: PasswordChanger = { api: { changePassword: changePasswordCall } };
  return { auth, changePasswordCall };
}

describe("changePassword", () => {
  it("ACC-031 sends the change with the end of every other session", async () => {
    const { auth, changePasswordCall } = fake({ value: { token: "t" } });
    expect(await changePassword(auth, new Headers(), input)).toBeNull();
    expect(changePasswordCall).toHaveBeenCalledWith(
      expect.objectContaining({
        body: {
          currentPassword: input.current,
          newPassword: input.next,
          revokeOtherSessions: true,
        },
      }),
    );
  });

  it("ACC-032 refuses a new password that breaks the rules before it asks Better Auth", async () => {
    const { auth, changePasswordCall } = fake({ value: {} });
    expect(await changePassword(auth, new Headers(), { ...input, next: "short" })).toBe(
      "Use at least 12 characters.",
    );
    expect(changePasswordCall).not.toHaveBeenCalled();
  });

  it("ACC-032 names a wrong current password", async () => {
    const { auth } = fake({ error: new APIError("BAD_REQUEST", { message: "Invalid password" }) });
    expect(await changePassword(auth, new Headers(), input)).toBe("The current password is wrong.");
  });
});
