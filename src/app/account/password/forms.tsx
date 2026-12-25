"use client";

import { useActionState } from "react";
import { Field, Notice, SubmitButton } from "@/components/form";
import { inputClass } from "@/components/input-class";
import { type ChangeState, changeAction } from "./actions";

const initial: ChangeState = { error: null };

export function ChangeForm() {
  const [state, formAction, pending] = useActionState(changeAction, initial);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Field htmlFor="current" label="Current password">
        <input
          id="current"
          name="current"
          type="password"
          autoComplete="current-password"
          required
          className={inputClass}
        />
      </Field>
      <Field htmlFor="password" label="New password">
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          className={inputClass}
        />
      </Field>
      <Field htmlFor="confirm" label="New password again">
        <input
          id="confirm"
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
          className={inputClass}
        />
      </Field>
      {state.error ? <Notice tone="error">{state.error}</Notice> : null}
      <SubmitButton pending={pending}>Change password</SubmitButton>
    </form>
  );
}
