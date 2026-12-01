import { withApiCredential } from "@/server/http/api";
import { contracts } from "@/server/http/contracts";
import { openApiDocument } from "@/server/http/openapi";

export const GET = withApiCredential(async () => Response.json(openApiDocument(contracts)));
