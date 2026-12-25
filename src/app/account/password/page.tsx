import { requireActor } from "@/auth";
import { Notice, Page } from "@/components/form";
import { ChangeForm } from "./forms";

export default async function PasswordPage() {
  await requireActor();
  return (
    <Page title="Password">
      <Notice tone="info">A new password signs you out on every other device.</Notice>
      <ChangeForm />
      <a href="/notes" className="text-sm underline">
        Back
      </a>
    </Page>
  );
}
