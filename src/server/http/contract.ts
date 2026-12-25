import "server-only";

import { z } from "zod";
import type { Database } from "../db/client";
import { type ApiActor, apiError, idempotent, withApiCredential } from "./api";
import { respond } from "./problem";

/** One endpoint of the public API, per ADR-0303. It checks each request, filters each response, and writes the OpenAPI document. */
export type Contract = {
  method: "get" | "post" | "put" | "patch" | "delete";
  path: `/api/${string}`;
  summary: string;
  responses: Record<number, z.ZodType>;
};
export type WriteContract = Contract & { body: z.ZodType };

/** The query of every list, per ADR-0303: at most 100 items, 20 when `limit` is absent, after the opaque `cursor`. */
export const pageQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().min(1).max(512).optional(),
});
export type PageQuery = z.output<typeof pageQuery>;

/** One page of a list: its `items`, and `next_cursor` while more follow, per ADR-0303. */
export function page<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), next_cursor: z.string().optional() });
}

/** A list. Its query is the page query, and it answers one page. */
export type ListContract = Contract & { query: typeof pageQuery };

export const errorBody = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string(),
});

// Only `reply` makes a Reply, so a handler cannot send a body that the contract did not filter.
const filtered = Symbol("filtered");
type Reply = { status: number; body: unknown; readonly [filtered]: true };
type ReplyFn<C extends Contract> = <S extends keyof C["responses"] & number>(
  status: S,
  body: z.input<C["responses"][S]>,
) => Reply;

function replyFor<C extends Contract>(contract: C): ReplyFn<C> {
  return (status, body) => ({
    status,
    body: contract.responses[status].parse(body),
    [filtered]: true,
  });
}

export function readRoute<const C extends Contract>(
  contract: C,
  handler: (context: { actor: ApiActor; reply: ReplyFn<C> }) => Promise<Reply>,
) {
  return withApiCredential(async (_request, actor) => {
    const { status, body } = await handler({ actor, reply: replyFor(contract) });
    return respond(status, body);
  });
}

/** A list reads `limit` and `cursor` from the query. A value out of range is a 400. */
export function listRoute<const C extends ListContract>(
  contract: C,
  handler: (context: {
    actor: ApiActor;
    query: PageQuery;
    reply: ReplyFn<C>;
  }) => Promise<Reply | Response>,
) {
  return withApiCredential(async (request, actor) => {
    const parsed = contract.query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) {
      return apiError(400, z.prettifyError(parsed.error), "invalid_query");
    }
    const result = await handler({ actor, query: parsed.data, reply: replyFor(contract) });
    return result instanceof Response ? result : respond(result.status, result.body);
  });
}

/** A write runs through `idempotent`, so its work and its filtered response commit together. */
export function writeRoute<const C extends WriteContract>(
  contract: C,
  handler: (context: {
    actor: ApiActor;
    input: z.output<C["body"]>;
    db: Database;
    reply: ReplyFn<C>;
  }) => Promise<Reply>,
) {
  return withApiCredential(async (request, actor) => {
    const text = await request.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return apiError(400, "The body is not JSON.", "invalid_json");
    }
    const parsed = contract.body.safeParse(json);
    if (!parsed.success) {
      return apiError(422, z.prettifyError(parsed.error), "invalid_request");
    }
    // safeParse succeeded, but TypeScript loses the output type of a generic schema.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    const input = parsed.data as z.output<C["body"]>;
    return await idempotent(
      request,
      actor,
      text,
      async (db) => await handler({ actor, input, db, reply: replyFor(contract) }),
    );
  });
}
