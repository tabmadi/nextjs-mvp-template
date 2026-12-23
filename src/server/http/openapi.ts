import "server-only";

import { createDocument, type ZodOpenApiOperationObject } from "zod-openapi";
import { type Contract, errorBody, type WriteContract } from "./contract";

function json(schema: Contract["responses"][number], mediaType = "application/json") {
  return { [mediaType]: { schema } };
}

const PROBLEM = "application/problem+json";

function operation(contract: Contract | WriteContract): ZodOpenApiOperationObject {
  const write = "body" in contract;
  return {
    summary: contract.summary,
    ...(write && {
      parameters: [
        {
          name: "Idempotency-Key",
          in: "header",
          description: "A retry with the same key and body returns the first response.",
          schema: { type: "string", minLength: 1, maxLength: 255 },
        },
      ],
      requestBody: { required: true, content: json(contract.body) },
    }),
    responses: {
      ...Object.fromEntries(
        Object.entries(contract.responses).map(([status, schema]) => [
          status,
          {
            description: `Status ${status}`,
            content: json(schema, Number(status) >= 400 ? PROBLEM : undefined),
          },
        ]),
      ),
      default: { description: "An error", content: json(errorBody, PROBLEM) },
    },
  };
}

/** The OpenAPI document of the public API, per ADR-0303. */
export function openApiDocument(contracts: (Contract | WriteContract)[]) {
  const paths: Record<string, Record<string, ZodOpenApiOperationObject>> = {};
  for (const contract of contracts) {
    paths[contract.path] = { ...paths[contract.path], [contract.method]: operation(contract) };
  }
  return createDocument({
    openapi: "3.1.0",
    info: { title: "Public API", version: "1" },
    security: [{ credential: [] }],
    components: { securitySchemes: { credential: { type: "http", scheme: "bearer" } } },
    paths,
  });
}
