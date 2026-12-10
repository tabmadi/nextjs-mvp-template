import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // `next dev` writes its own block into AGENTS.md, and that block breaks the prose rules of ADR-0001.
  agentRules: false,
  // Nor may `next dev` write its upgrade notes into an AGENTS.md.
  experimental: { agentUpgrade: false },
};

export default nextConfig;
