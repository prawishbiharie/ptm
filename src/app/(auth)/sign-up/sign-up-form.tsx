"use client";

import { useActionState } from "react";
import { safeForm } from "@/lib/safe-action";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/input";
import { CheckEmail } from "../check-email";
import { signUpAction, type FormState } from "../actions";

/** `invitedEmail` is the address an invitation was sent to: it starts in the box so the person does not retype it. */
export function SignUpForm({ next, invitedEmail }: { next?: string; invitedEmail?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(safeForm(signUpAction), {});
  if (state.checkEmail) return <CheckEmail email={state.checkEmail} after="sign-up" />;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <h1 className="text-xl font-medium text-fg">Create your account</h1>
      {state.error && (
        <p role="alert" className="rounded-lg bg-danger-tint px-3 py-2 text-[13px] text-danger-text">
          {state.error}
        </p>
      )}
      <TextField label="Name" name="name" autoComplete="name" autoFocus defaultValue={state.values?.name} error={state.fieldErrors?.name} />
      <TextField label="Email" name="email" type="email" autoComplete="email" defaultValue={state.values?.email ?? invitedEmail} error={state.fieldErrors?.email} />
      <TextField
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters."
        error={state.fieldErrors?.password}
      />
      <Button type="submit" variant="primary" size="lg" disabled={pending} className="mt-1 w-full">
        {pending ? "Creating account…" : "Create account"}
      </Button>
      <p className="-mt-1 text-center text-xs text-fg-3">
        By creating an account you agree to the{" "}
        <Link href="/terms" target="_blank" className="underline hover:text-fg">
          Terms
        </Link>{" "}
        and the{" "}
        <Link href="/privacy" target="_blank" className="underline hover:text-fg">
          Privacy Policy
        </Link>
        .
      </p>
      <p className="text-center text-[13px] text-fg-2">
        Already have an account?{" "}
        <Link href={next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in"} className="font-medium text-accent-text hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
