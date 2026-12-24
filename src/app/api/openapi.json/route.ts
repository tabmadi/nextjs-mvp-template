import { contracts } from "@/server/http/contracts";
import { openApiDocument } from "@/server/http/openapi";

// The document is public, so a client and the viewer at /docs/api read it with no credential, per ADR-0303.
export function GET() {
  return Response.json(openApiDocument(contracts));
}
