"use client";

import { useActionState } from "react";
import { safeForm } from "@/lib/safe-action";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/input";
import { CheckEmail } from "../check-email";
import { signInAction, type FormState } from "../actions";

export function SignInForm({ next, justReset, canSignUp = true }: { next?: string; justReset?: boolean; canSignUp?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(safeForm(signInAction), {});
  if (state.checkEmail) return <CheckEmail email={state.checkEmail} after="sign-in" />;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <h1 className="text-xl font-medium text-fg">Sign in</h1>
      {justReset && !state.error && (
        <p role="status" className="rounded-lg bg-success-tint px-3 py-2 text-[13px] text-success-text">
          Your password was changed. Sign in with the new one.
        </p>
      )}
      {state.error && (
        <p role="alert" className="rounded-lg bg-danger-tint px-3 py-2 text-[13px] text-danger-text">
          {state.error}
        </p>
      )}
      <TextField label="Email" name="email" type="email" autoComplete="email" autoFocus defaultValue={state.values?.email} error={state.fieldErrors?.email} />
      <TextField label="Password" name="password" type="password" autoComplete="current-password" error={state.fieldErrors?.password} />
      <Link href="/forgot-password" className="-mt-2 self-end text-[13px] text-accent-text hover:underline">
        Forgot your password?
      </Link>
      <Button type="submit" variant="primary" size="lg" disabled={pending} className="mt-1 w-full">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
      {canSignUp && (
        <p className="text-center text-[13px] text-fg-2">
          New to PTM?{" "}
          <Link href={next ? `/sign-up?next=${encodeURIComponent(next)}` : "/sign-up"} className="font-medium text-accent-text hover:underline">
            Create an account
          </Link>
        </p>
      )}
    </form>
  );
}
