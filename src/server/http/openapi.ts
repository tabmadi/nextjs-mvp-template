import "server-only";

import { createDocument, type ZodOpenApiOperationObject } from "zod-openapi";
import { type Contract, errorBody, type ListContract, type WriteContract } from "./contract";
import { API_VERSIONS, LATEST_API_VERSION } from "./versions";

function json(schema: Contract["responses"][number], mediaType = "application/json") {
  return { [mediaType]: { schema } };
}

const PROBLEM = "application/problem+json";

type Parameter = NonNullable<ZodOpenApiOperationObject["parameters"]>[number];

const API_VERSION: Parameter = {
  name: "Api-Version",
  in: "header",
  required: true,
  description:
    "The date of the contract. A missing or unknown date gets 400. The response echoes it.",
  schema: { type: "string", enum: [...API_VERSIONS] },
};

const IDEMPOTENCY_KEY: Parameter = {
  name: "Idempotency-Key",
  in: "header",
  description: "A retry with the same key and body returns the first response.",
  schema: { type: "string", minLength: 1, maxLength: 255 },
};

function operation(contract: Contract | WriteContract | ListContract): ZodOpenApiOperationObject {
  const write = "body" in contract;
  return {
    summary: contract.summary,
    parameters: write ? [API_VERSION, IDEMPOTENCY_KEY] : [API_VERSION],
    ...("query" in contract && { requestParams: { query: contract.query } }),
    ...(write && {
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
export function openApiDocument(contracts: (Contract | WriteContract | ListContract)[]) {
  const paths: Record<string, Record<string, ZodOpenApiOperationObject>> = {};
  for (const contract of contracts) {
    paths[contract.path] = { ...paths[contract.path], [contract.method]: operation(contract) };
  }
  return createDocument({
    openapi: "3.1.0",
    info: { title: "Public API", version: LATEST_API_VERSION },
    security: [{ credential: [] }],
    components: { securitySchemes: { credential: { type: "http", scheme: "bearer" } } },
    paths,
  });
}
