"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { safeForm } from "@/lib/safe-action";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/input";
import { verifyTwoFactorAction, type TwoFactorFormState } from "../../actions";

/** Asks for the 6-digit code from the authenticator app, or (the link underneath) one of the one-time recovery codes. */
export function TwoFactorForm({ next }: { next?: string }) {
  const [state, action, pending] = useActionState<TwoFactorFormState, FormData>(safeForm(verifyTwoFactorAction), {});
  const [backup, setBackup] = useState(false);
  const signInHref = next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in";
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <input type="hidden" name="mode" value={backup ? "backup" : "totp"} />
      <h1 className="text-xl font-medium text-fg">Two-factor authentication</h1>
      <p className="-mt-2 text-[13px] text-fg-2">
        {backup ? "Enter one of your recovery codes. Each one works only once." : "Open your authenticator app and enter the 6-digit code for PTM."}
      </p>
      {state.error && (
        <p role="alert" className="rounded-lg bg-danger-tint px-3 py-2 text-[13px] text-danger-text">
          {state.error}
        </p>
      )}
      {state.expired ? (
        <Link href={signInHref} className="text-[13px] font-medium text-accent-text hover:underline">
          Back to sign in
        </Link>
      ) : (
        <>
          <TextField
            key={backup ? "backup" : "totp"}
            label={backup ? "Recovery code" : "Code"}
            name="code"
            autoFocus
            autoComplete="one-time-code"
            inputMode={backup ? "text" : "numeric"}
            maxLength={backup ? 24 : 7}
            spellCheck={false}
          />
          <Button type="submit" variant="primary" size="lg" disabled={pending} className="mt-1 w-full">
            {pending ? "Checking…" : "Sign in"}
          </Button>
          <button type="button" onClick={() => setBackup((value) => !value)} className="self-center text-[13px] text-accent-text hover:underline">
            {backup ? "Use my authenticator app instead" : "Use a recovery code"}
          </button>
          <Link href={signInHref} className="self-center text-[13px] text-fg-3 hover:text-fg hover:underline">
            Back to sign in
          </Link>
        </>
      )}
    </form>
  );
}
