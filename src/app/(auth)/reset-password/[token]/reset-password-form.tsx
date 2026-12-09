"use client";

import { useActionState } from "react";
import { safeForm } from "@/lib/safe-action";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/input";
import { resetPasswordAction, type ResetFormState } from "../../actions";

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<ResetFormState, FormData>(safeForm(resetPasswordAction.bind(null, token)), {});
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <h1 className="text-xl font-medium text-fg">Choose a new password</h1>
      {state.error && (
        <p role="alert" className="rounded-lg bg-danger-tint px-3 py-2 text-[13px] text-danger-text">
          {state.error}{" "}
          {/expired|already used/.test(state.error) && (
            <Link href="/forgot-password" className="font-medium underline">
              Get a new link
            </Link>
          )}
        </p>
      )}
      <TextField label="New password" name="password" type="password" autoComplete="new-password" autoFocus hint="At least 8 characters." />
      <TextField label="Repeat the password" name="confirm" type="password" autoComplete="new-password" />
      <Button type="submit" variant="primary" size="lg" disabled={pending} className="mt-1 w-full">
        {pending ? "Saving…" : "Save password"}
      </Button>
      <p className="text-center text-[12px] text-fg-3">You will be signed out everywhere and asked to sign in again.</p>
    </form>
  );
}
