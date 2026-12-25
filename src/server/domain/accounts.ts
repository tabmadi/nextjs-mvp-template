import { createHash } from "node:crypto";
import commonPasswords from "./common-passwords.json" with { type: "json" };

export const PASSWORD_MIN_CHARACTERS = 12;

// Easy limits for a start, per ADR-0304. A session ends after 7 days with no use, and 30 days after sign-in in any case.
// A product that holds sensitive data shortens both.
export const SESSION_IDLE_SECONDS = 7 * 24 * 60 * 60;
export const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

/** A session past its absolute limit ends, even while it is in use, per ACC-034. */
export function sessionTooOld(createdAt: Date, now: Date): boolean {
  return now.getTime() - createdAt.getTime() > SESSION_MAX_AGE_MS;
}

// The SHA-1, in lowercase hex, of the most common passwords of 12 or more characters, lowercased, per ACC-033.
// `just common-passwords` rebuilds the file.
const COMMON = new Set<string>(commonPasswords);

function isCommon(password: string): boolean {
  return COMMON.has(createHash("sha1").update(password.toLowerCase()).digest("hex"));
}

const PRINTABLE = /^[!-~]+$/u;
export const PASSWORD_MAX_BYTES = 1024;
export const NAME_MAX = 100;
export const PERSONAL_ORGANIZATION_NAME = "Personal workspace";

export type RegistrationInput = { name: string; email: string; password: string };

export type RegistrationError = { field: keyof RegistrationInput; message: string };

export function normalizeEmail(email: string): string | null {
  const value = email.trim().toLowerCase();
  const parts = value.split("@");
  if (parts.length !== 2 || !PRINTABLE.test(value)) {
    return null;
  }
  const [local, domain] = parts;
  return local !== undefined && local !== "" && domain?.includes(".") === true ? value : null;
}

export function passwordError(password: string, email: string): string | null {
  if (Array.from(password).length < PASSWORD_MIN_CHARACTERS) {
    return `Use at least ${PASSWORD_MIN_CHARACTERS} characters.`;
  }
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return `Use at most ${PASSWORD_MAX_BYTES} bytes.`;
  }
  if (isCommon(password)) {
    return "This password is too common. Choose another.";
  }
  // An empty email skips this check, as on the reset page, where the email is not known yet.
  if (email && resemblesEmail(password, email)) {
    return "Do not use your email in the password.";
  }
  return null;
}

function resemblesEmail(password: string, email: string): boolean {
  const lowered = password.toLowerCase();
  const local = email.split("@")[0] ?? "";
  return lowered.includes(email) || (local.length >= 4 && lowered.includes(local));
}

export function validateRegistration(input: RegistrationInput): {
  email: string | null;
  errors: RegistrationError[];
} {
  const errors: RegistrationError[] = [];
  const name = input.name.trim();
  if (name.length === 0 || name.length > NAME_MAX) {
    errors.push({ field: "name", message: `Enter a name of 1 to ${NAME_MAX} characters.` });
  }
  const email = normalizeEmail(input.email);
  if (!email) {
    errors.push({ field: "email", message: "Enter a valid email." });
  }
  const password = passwordError(input.password, email ?? "");
  if (password) {
    errors.push({ field: "password", message: password });
  }
  return { email, errors };
}

export type LoginInput = { email: string; password: string };

// Login checks presence and the hashing bound only. The password policy applies where a password is set, per ADR-0304.
export function parseLoginInput(email: string, password: string): LoginInput | null {
  const trimmed = email.trim();
  if (!(trimmed && password) || new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return null;
  }
  return { email: trimmed, password };
}
