import "server-only";

import { z } from "zod";

const required = z.string({ error: "is not set" });

const schema = z.object({
  DATABASE_URL: required,
  AUTH_SECRET: required.min(32, "must have at least 32 characters"),
  AUTH_URL: z.url({ error: "must be an http or https URL" }),
  // The address that `/.well-known/security.txt` gives for vulnerability reports, per RFC 9116.
  SECURITY_CONTACT: z
    .string()
    .regex(/^(?:mailto:|https:\/\/)\S+$/u, "must be a mailto: or https: URI"),
  // The source ranges of the proxy in front of the app. Empty trusts no forwarded client address.
  TRUSTED_PROXY_RANGES: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((range) => range.trim())
        .filter(Boolean),
    ),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z
    .string()
    .regex(/^\d+$/u, "must be a whole number")
    .transform(Number)
    .pipe(z.number().int().min(1, "must be a port").max(65_535, "must be a port"))
    .default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.string().optional(),
});

export type Env = z.infer<typeof schema>;

/** Names every faulty variable, never its value. An empty value counts as not set. */
export function parseEnv(source: Readonly<Record<string, string | undefined>>): Env {
  const input = Object.fromEntries(Object.entries(source).filter(([, value]) => value?.trim()));
  const result = schema.safeParse(input);
  if (!result.success) {
    const faults = result.error.issues.map((issue) => `${String(issue.path[0])} ${issue.message}`);
    throw new Error(`Invalid environment: ${faults.join("; ")}`);
  }
  return result.data;
}

let cached: Env | undefined;

/** The environment of this process. `src/instrumentation.ts` reads it at start, so a fault stops the start. */
export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

/** A test that changes `process.env` calls this, so the next `env()` reads it again. */
export function resetEnv(): void {
  cached = undefined;
}
