import "server-only";

import { isAPIError } from "better-auth/api";
import { passwordError } from "../domain/accounts";

/** The one call of Better Auth that a change uses, so a test can pass a fake. */
export type PasswordChanger = {
  api: {
    changePassword: (request: {
      body: { currentPassword: string; newPassword: string; revokeOtherSessions: boolean };
      headers: Headers;
    }) => Promise<unknown>;
  };
};

/**
 * Sets a new password for the user of the session, per ACC-031 and ACC-032. The current password proves the person,
 * and every other session of the user ends. It returns the reason for a refusal, or null.
 */
export async function changePassword(
  auth: PasswordChanger,
  requestHeaders: Headers,
  input: { email: string; current: string; next: string },
): Promise<string | null> {
  const problem = passwordError(input.next, input.email);
  if (problem) {
    return problem;
  }
  try {
    await auth.api.changePassword({
      body: { currentPassword: input.current, newPassword: input.next, revokeOtherSessions: true },
      headers: requestHeaders,
    });
  } catch (error) {
    if (isAPIError(error)) {
      return "The current password is wrong.";
    }
    throw error;
  }
  return null;
}
