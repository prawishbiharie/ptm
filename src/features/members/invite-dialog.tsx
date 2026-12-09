"use client";

import { useState, useTransition } from "react";
import { Check, Copy, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { roleLabel, type WorkspaceRole } from "@/lib/roles";
import { inviteAction } from "./actions";
import { safe } from "@/lib/safe-action";

/** A link that was just made, shown once: the server keeps only its hash. */
export type NewInvite = { email: string; token: string; emailed?: "sent" | "off" | "failed"; emailError?: string };

/**
 * The Invite dialog: an email address and a role. When the Workspace has email set up the invitation is
 * emailed; the link is always shown too, so the inviter can copy it (or share it when email is off or fails).
 */
export function InviteDialog({
  open,
  onOpenChange,
  roles,
  initial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The roles the signed-in member may hand out. */
  roles: WorkspaceRole[];
  /** A link that already exists (from "New link" on a pending invitation). */
  initial?: NewInvite | null;
}) {
  // The dialog's inner state starts fresh each time it opens.
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-5">
        {open && <InviteForm key={initial?.token ?? "new"} roles={roles} initial={initial ?? null} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function InviteForm({ roles, initial, onDone }: { roles: WorkspaceRole[]; initial: NewInvite | null; onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<WorkspaceRole>(roles.at(-1) ?? "member");
  const [made, setMade] = useState<NewInvite | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  const link = made ? `${window.location.origin}/invite/${made.token}` : "";

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await safe(inviteAction)(email, role);
      if (result.ok) setMade({ email: result.email, token: result.token, emailed: result.emailed, emailError: "emailError" in result ? result.emailError : undefined });
      else setError(result.error);
    });
  }

  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  if (made) {
    return (
      <div>
        <DialogTitle>Invitation ready</DialogTitle>
        <DialogDescription className="mt-1.5">
          {made.emailed === "sent"
            ? `We emailed the invitation to ${made.email}. The link below is the same one, if you want to send it yourself.`
            : `Send this link to ${made.email}.`}{" "}
          It works once they sign in or sign up with that address, for 14 days. Anyone with the link can see the invitation, so share it only
          with them.
        </DialogDescription>
        {made.emailed === "failed" && (
          <p role="alert" className="mt-2 rounded-lg bg-danger-tint px-3 py-2 text-xs text-danger-text">
            The email could not be sent: {made.emailError} Send the link yourself instead.
          </p>
        )}
        <div className="mt-4 flex items-center gap-2">
          <input
            readOnly
            value={link}
            aria-label="Invitation link"
            onFocus={(event) => event.currentTarget.select()}
            className="h-9 min-w-0 flex-1 rounded-control border border-line-strong bg-s0 px-3 font-mono text-xs text-fg-2 outline-none focus:border-accent"
          />
          <Button variant="secondary" onClick={() => void copy()}>
            {copied ? <Check size={14} strokeWidth={2} aria-hidden="true" /> : <Copy size={14} strokeWidth={1.75} aria-hidden="true" />}
            {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <p className="mt-2 text-xs text-fg-3">This link is shown only now. If you lose it, make a new one from the Members page.</p>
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
      <DialogTitle>Invite to this Workspace</DialogTitle>
      <DialogDescription className="mt-1.5">They join with the role you choose.</DialogDescription>
      <TextField
        label="Email"
        type="email"
        autoComplete="off"
        autoFocus
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        className="mt-4"
      />
      <fieldset className="mt-4 border-0 p-0">
        <legend className="text-[13px] font-medium text-fg">Role</legend>
        <div role="radiogroup" className="mt-1.5 flex gap-2">
          {roles.map((option) => (
            <label
              key={option}
              className={cn(
                "flex h-9 cursor-pointer items-center rounded-control border px-3 text-[13px] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent",
                role === option ? "border-accent bg-accent-tint text-accent-text" : "border-line text-fg-2 hover:border-line-strong",
              )}
            >
              <input type="radio" name="role" value={option} checked={role === option} onChange={() => setRole(option)} className="sr-only" />
              {roleLabel[option]}
            </label>
          ))}
        </div>
      </fieldset>
      <p role="alert" className="mt-3 min-h-4 text-xs text-danger-text">
        {error}
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <DialogClose render={<Button variant="secondary" type="button" />}>Cancel</DialogClose>
        <Button type="submit" variant="primary" disabled={pending || !email.trim()}>
          Create invitation
        </Button>
      </div>
    </form>
  );
}

/** The "Invite" button that opens the dialog; used on the Members page and in the project header. */
export function InviteButton({ roles, iconOnly = false }: { roles: WorkspaceRole[]; iconOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} aria-label={iconOnly ? "Invite" : undefined}>
        <UserPlus size={14} strokeWidth={1.75} aria-hidden="true" />
        <span className={iconOnly ? "@max-[1100px]:sr-only" : undefined}>Invite</span>
      </Button>
      <InviteDialog open={open} onOpenChange={setOpen} roles={roles} />
    </>
  );
}
