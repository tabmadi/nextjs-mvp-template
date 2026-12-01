import { z } from "zod";
import { type Contract, errorBody, type WriteContract } from "./contract";

const note = z.object({
  id: z.uuid(),
  title: z.string(),
  body: z.string(),
  createdAt: z.iso.datetime(),
});

export const listNotesContract = {
  method: "get",
  path: "/api/v1/notes",
  summary: "List the recent notes of the organization",
  responses: { 200: z.object({ data: z.array(note) }) },
} as const satisfies Contract;

export const createNoteContract = {
  method: "post",
  path: "/api/v1/notes",
  summary: "Create a note",
  body: z.strictObject({ title: z.string(), body: z.string() }),
  responses: { 201: note, 422: errorBody },
} as const satisfies WriteContract;

/** Every contract, for the OpenAPI document. */
export const contracts: (Contract | WriteContract)[] = [listNotesContract, createNoteContract];
