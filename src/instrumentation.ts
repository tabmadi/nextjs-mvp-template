/** Reads the whole environment when the server starts, so a faulty variable stops the start, per ADR-0212. */
export async function register(): Promise<void> {
  if (process.env["NEXT_RUNTIME"] === "nodejs") {
    const { env } = await import("./server/env");
    env();
  }
}
