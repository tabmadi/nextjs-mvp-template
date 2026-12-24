import type { NextConfig } from "next";

// Every response carries these headers, per ADR-0400. The app loads nothing from another origin.
// Next.js inlines its bootstrap scripts, so `script-src` allows inline. Development also needs eval for fast refresh.
const directives = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
];
const csp = directives.join("; ");
// The viewer at /docs/api runs its search in a worker from a `blob:` URL.
const docsCsp = [...directives, "worker-src 'self' blob:"].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  // `next dev` writes its own block into AGENTS.md, and that block breaks the prose rules of ADR-0001.
  agentRules: false,
  // Nor may `next dev` write its upgrade notes into an AGENTS.md.
  experimental: { agentUpgrade: false },
  // A tab from an older build reloads on its next navigation, per ADR-0303. The flake sets the commit.
  deploymentId: process.env["BUILD_VERSION"] ?? "dev",
  // For one header key, the last match wins.
  headers: async () => [
    { source: "/:path*", headers: securityHeaders },
    { source: "/docs/api", headers: [{ key: "Content-Security-Policy", value: docsCsp }] },
  ],
};

export default nextConfig;
