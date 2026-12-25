import { headers } from "next/headers";
import { requireActor, sessionsApi } from "@/auth";
import { Notice, Page } from "@/components/form";
import { openSessions } from "@/server/services/sessions";
import { endAction, endOthersAction } from "./actions";

const when = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export default async function SessionsPage() {
  await requireActor();
  const sessions = await openSessions(sessionsApi(), await headers());
  return (
    <Page title="Sessions">
      <Notice tone="info">
        Each device where you are signed in. End one that you do not know.
      </Notice>
      <ul className="flex flex-col gap-3">
        {sessions.map((s) => (
          <li
            key={s.id}
            className="flex items-center justify-between gap-4 rounded-md border border-zinc-300 p-3 text-sm"
          >
            <span>
              <span className="block">{s.device}</span>
              <span className="block text-zinc-600">
                Signed in {when.format(s.createdAt)} UTC. Last used {when.format(s.lastUsed)} UTC.
              </span>
            </span>
            {s.current ? (
              <span className="text-zinc-600">This device</span>
            ) : (
              <form action={endAction}>
                <input type="hidden" name="id" value={s.id} />
                <button type="submit" className="underline">
                  End
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
      <form action={endOthersAction}>
        <button type="submit" className="text-sm underline">
          End every other session
        </button>
      </form>
      <a href="/notes" className="text-sm underline">
        Back
      </a>
    </Page>
  );
}
