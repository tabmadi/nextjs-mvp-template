import { describe, expect, test as it } from "vitest";
import { parseEnv } from "./env";

const valid = {
  DATABASE_URL: "postgres://app@127.0.0.1:5434/app?sslmode=disable",
  AUTH_SECRET: "a-test-secret-of-at-least-thirty-two-characters",
  AUTH_URL: "http://localhost:3000",
  SECURITY_CONTACT: "mailto:security@example.com",
};

describe("environment", () => {
  it("ENV-001 names every faulty variable at once, never its value", () => {
    const secret = "short-secret";
    const port = "smtp-port-value";
    let message = "";
    try {
      parseEnv({ AUTH_SECRET: secret, AUTH_URL: "not a url", DATABASE_URL: "", SMTP_PORT: port });
    } catch (error) {
      message = String(error);
    }
    expect(message).toContain("Invalid environment: ");
    expect(message).toContain("DATABASE_URL is not set");
    expect(message).toContain("AUTH_SECRET must have at least 32 characters");
    expect(message).toContain("AUTH_URL must be an http or https URL");
    expect(message).toContain("SMTP_PORT must be a whole number");
    expect(message).not.toContain(secret);
    expect(message).not.toContain(port);
  });

  it("ENV-002 treats an empty variable as not set", () => {
    expect(() => parseEnv({ ...valid, AUTH_SECRET: "  " })).toThrow("AUTH_SECRET is not set");
    expect(parseEnv({ ...valid, SMTP_HOST: "", SMTP_PORT: "" }).SMTP_PORT).toBe(587);
  });

  it("ENV-003 applies the defaults of the optional variables", () => {
    const env = parseEnv(valid);
    expect(env.SMTP_PORT).toBe(587);
    expect(env.SMTP_HOST).toBeUndefined();
    expect(env.TRUSTED_PROXY_RANGES).toEqual([]);
  });

  it("ENV-004 reads typed values", () => {
    const env = parseEnv({
      ...valid,
      SMTP_PORT: "465",
      TRUSTED_PROXY_RANGES: " 10.0.0.0/8, ,192.168.0.0/16 ",
    });
    expect(env.SMTP_PORT).toBe(465);
    expect(env.TRUSTED_PROXY_RANGES).toEqual(["10.0.0.0/8", "192.168.0.0/16"]);
    expect(env.AUTH_URL).toBe("http://localhost:3000");
  });
});
