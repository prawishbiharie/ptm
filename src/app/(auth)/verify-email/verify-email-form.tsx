"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { EmailTokenInfo, EmailTokenKind } from "@/lib/email-token";
import { confirmEmailAction } from "../actions";
import { safe } from "@/lib/safe-action";

const copy: Record<EmailTokenKind, { title: (email: string) => string; button: string; done: string }> = {
  verify: {
    title: (email) => `Confirm that ${email} is your address.`,
    button: "Confirm my email",
    done: "Your email address is confirmed.",
  },
  "change-approve": {
    title: (email) => `Approve changing your sign-in address to ${email}.`,
    button: "Approve the change",
    done: "Approved. We sent a link to the new address: open it to finish the change.",
  },
  "change-finish": {
    title: (email) => `Finish changing your sign-in address to ${email}.`,
    button: "Change my address",
    done: "Done. You now sign in with the new address.",
  },
};

/** The page an emailed link opens. It asks for one click, so a mail scanner opening the link cannot confirm anything. */
export function VerifyEmailForm({ token, info }: { token: string; info: EmailTokenInfo | null }) {
  const [done, setDone] = useState<EmailTokenKind | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!info) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-medium text-fg">Link not valid</h1>
        <p className="text-[13px] text-fg-2">This link is not valid. Open the latest email we sent you, or ask for a new one from your account settings.</p>
        <Link href="/account" className="text-[13px] font-medium text-accent-text hover:underline">
          Go to account settings
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-medium text-fg">All set</h1>
        <p role="status" className="text-[13px] text-fg-2">
          {copy[done].done}
        </p>
        <Link href={next ?? "/"} className="text-[13px] font-medium text-accent-text hover:underline">
          {next ? "Continue to your invitation" : "Continue to PTM"}
        </Link>
      </div>
    );
  }

  const text = copy[info.kind];
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-medium text-fg">Confirm your email</h1>
      <p className="text-[13px] text-fg-2">{text.title(info.email)}</p>
      {error && (
        <p role="alert" className="rounded-lg bg-danger-tint px-3 py-2 text-[13px] text-danger-text">
          {error}
        </p>
      )}
      <Button
        variant="primary"
        size="lg"
        disabled={pending}
        className="w-full"
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const result = await safe(confirmEmailAction)(token);
            if ("done" in result && result.done) {
              setNext(result.next ?? null);
              setDone(result.done);
            }
            else setError(result.error ?? "Something went wrong.");
          })
        }
      >
        {pending ? "Confirming…" : text.button}
      </Button>
    </div>
  );
}
