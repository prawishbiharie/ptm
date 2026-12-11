"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { TextField } from "@/components/ui/input";
import { deleteAccountAction } from "./actions";
import { safe } from "@/lib/safe-action";

/** The "Delete account" section: explains what goes, and asks for the password. */
export function DeleteAccount({ blockers, deletedWithYou, twoFactor = false }: { blockers: string[]; deletedWithYou: string[]; twoFactor?: boolean }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const blocked = blockers.length > 0;

  function remove() {
    setError(null);
    startTransition(async () => {
      // On success the action redirects to the sign-in page; only a failure comes back here.
      const result = await safe(deleteAccountAction)(password, code);
      if (result && !result.ok) setError(result.error);
    });
  }

  return (
    <section aria-labelledby="account-delete" className="mt-8 max-w-xl border-t border-line pt-5">
      <h2 id="account-delete" className="m-0 text-[13px] font-medium text-fg">
        Delete account
      </h2>
      <div className="mt-3 flex items-start justify-between gap-4">
        <div className="text-[13px] text-fg-2">
          <p className="m-0">
            Deleting your account signs you out everywhere and removes you from every Workspace. Your tasks stay, unassigned; your comments stay and read “Deleted user”.
          </p>
          {blocked && (
            <p className="m-0 mt-2 text-danger-text">
              You own {blockers.map((b) => `“${b}”`).join(", ")}, which {blockers.length === 1 ? "has" : "have"} other people. Hand over ownership on the Members page first.
            </p>
          )}
          {deletedWithYou.length > 0 && (
            <p className="m-0 mt-2">
              {deletedWithYou.map((b) => `“${b}”`).join(", ")} {deletedWithYou.length === 1 ? "has" : "have"} no one else in {deletedWithYou.length === 1 ? "it" : "them"}, so {deletedWithYou.length === 1 ? "it" : "they"} will be deleted too.
            </p>
          )}
        </div>
        <Button
          variant="danger"
          disabled={blocked}
          onClick={() => {
            setPassword("");
            setCode("");
            setError(null);
            setOpen(true);
          }}
        >
          Delete account
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Delete your account?</DialogTitle>
          <DialogDescription className="mt-1.5">This cannot be undone. {twoFactor ? "Enter your password and a code to confirm." : "Enter your password to confirm."}</DialogDescription>
          <form
            className="mt-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (password) remove();
            }}
          >
            <TextField label="Password" type="password" autoComplete="current-password" value={password} maxLength={128} error={error && !(twoFactor && !/password/i.test(error)) ? error : undefined} onChange={(event) => setPassword(event.target.value)} />
            {twoFactor && (
              <TextField className="mt-3" label="Code from your app, or a recovery code" autoComplete="one-time-code" spellCheck={false} maxLength={24} value={code} error={error && twoFactor && !/password/i.test(error) ? error : undefined} onChange={(event) => { setCode(event.target.value); setError(null); }} />
            )}
            <div className="mt-4 flex justify-end gap-2">
              <DialogClose render={<Button variant="secondary" type="button" />}>Cancel</DialogClose>
              <Button variant="danger" type="submit" disabled={pending || !password || (twoFactor && !code.trim())}>
                Delete account
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
