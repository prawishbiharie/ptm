"use client";

import { useActionState } from "react";
import { safeForm } from "@/lib/safe-action";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/input";
import { forgotPasswordAction, type ResetFormState } from "../actions";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState<ResetFormState, FormData>(safeForm(forgotPasswordAction), {});

  if (state.sent) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-medium text-fg">Check your email</h1>
        <p className="text-[13px] text-fg-2">
          If an account exists for that address and email is set up for its Workspace, we sent a link to choose a new password. It works for an
          hour. If nothing arrives, ask a Workspace Owner or Admin to check the email settings.
        </p>
        <Link href="/sign-in" className="text-[13px] font-medium text-accent-text hover:underline">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <h1 className="text-xl font-medium text-fg">Reset your password</h1>
      <p className="-mt-2 text-[13px] text-fg-2">Enter your email and we will send you a link to choose a new password.</p>
      {state.error && (
        <p role="alert" className="rounded-lg bg-danger-tint px-3 py-2 text-[13px] text-danger-text">
          {state.error}
        </p>
      )}
      <TextField label="Email" name="email" type="email" autoComplete="email" autoFocus />
      <Button type="submit" variant="primary" size="lg" disabled={pending} className="mt-1 w-full">
        {pending ? "Sending…" : "Send the link"}
      </Button>
      <p className="text-center text-[13px] text-fg-2">
        <Link href="/sign-in" className="font-medium text-accent-text hover:underline">
          Back to sign in
        </Link>
      </p>
    </form>
  );
}
