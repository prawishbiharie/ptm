"use client";

import { useState, useTransition } from "react";
import { BadgeCheck, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/input";
import { changeEmailAction, sendVerificationAction } from "./actions";
import { safe } from "@/lib/safe-action";

/** The sign-in address with its verified state, a way to send a verification link, and the change-address dialog. */
export function EmailSection({ email, verified }: { email: string; verified: boolean }) {
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [changing, setChanging] = useState(false);
  const [pending, startTransition] = useTransition();

  function sendLink() {
    setStatus(null);
    startTransition(async () => {
      const result = await safe(sendVerificationAction)();
      setStatus(result.ok ? { kind: "ok", text: `We sent a link to ${email}. Open it to confirm.` } : { kind: "error", text: result.error });
    });
  }

  return (
    <div className="flex max-w-md flex-col gap-1.5">
      <span className="text-[13px] font-medium text-fg">Email</span>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-fg">{email}</span>
        {verified ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-success-tint px-2 py-0.5 text-xs text-success-text">
            <BadgeCheck size={12} strokeWidth={2} aria-hidden="true" />
            Verified
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-warning-tint px-2 py-0.5 text-xs text-warning-text">
            <TriangleAlert size={12} strokeWidth={2} aria-hidden="true" />
            Not verified
          </span>
        )}
      </div>
      <p className="text-xs text-fg-3">You sign in with this address, and it is where password resets and invitations go.</p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        {!verified && (
          <Button type="button" variant="secondary" onClick={sendLink} disabled={pending}>
            {pending ? "Sending…" : "Send a verification link"}
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={() => setChanging(true)}>
          Change email
        </Button>
      </div>
      <p role="status" className={status?.kind === "error" ? "text-xs text-danger-text" : "text-xs text-success-text"}>
        {status?.text ?? ""}
      </p>
      <Dialog open={changing} onOpenChange={setChanging}>
        <DialogContent className="max-w-md p-5">{changing && <ChangeEmailForm verified={verified} onDone={() => setChanging(false)} />}</DialogContent>
      </Dialog>
    </div>
  );
}

function ChangeEmailForm({ verified, onDone }: { verified: boolean; onDone: () => void }) {
  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ step: "approve-from-current" | "confirm-at-new"; sentTo: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await safe(changeEmailAction)(newEmail, password);
      if (result.ok) setSent({ step: result.step, sentTo: result.sentTo });
      else setError(result.error);
    });
  }

  if (sent) {
    return (
      <div>
        <DialogTitle>Check your email</DialogTitle>
        <DialogDescription className="mt-1.5">
          {sent.step === "approve-from-current"
            ? `We sent a link to ${sent.sentTo}. Approve the change there; we then email a link to the new address to finish. Your sign-in address stays the same until then.`
            : `If that address can be used, we sent a link to ${sent.sentTo}. Open it to finish the change. Your sign-in address stays the same until then.`}
        </DialogDescription>
        <div className="mt-5 flex justify-end">
          <Button variant="primary" onClick={onDone}>
            Done
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate>
      <DialogTitle>Change your email address</DialogTitle>
      <DialogDescription className="mt-1.5">
        {verified
          ? "We email a link to your current address to approve the change, then one to the new address to finish it."
          : "We email a link to the new address. The change happens when you open it."}
      </DialogDescription>
      <TextField label="New email" type="email" autoComplete="off" autoFocus value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className="mt-4" />
      <TextField
        label="Your password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="mt-3"
      />
      <p role="alert" className="mt-3 min-h-4 text-xs text-danger-text">
        {error}
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <DialogClose render={<Button variant="secondary" type="button" />}>Cancel</DialogClose>
        <Button type="submit" variant="primary" disabled={pending || !newEmail.trim() || !password}>
          Send the link
        </Button>
      </div>
    </form>
  );
}
