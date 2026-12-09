"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/input";
import { changePasswordAction } from "./actions";
import { safe } from "@/lib/safe-action";

/** Change password: the current one, then a new one of at least 8 characters. */
export function PasswordForm() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [signOutOthers, setSignOutOthers] = useState(true);
  const [error, setError] = useState<{ field: "current" | "next"; message: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSaved(false);
    startTransition(async () => {
      const result = await safe(changePasswordAction)({ currentPassword: current, newPassword: next, signOutOthers });
      if (result.ok) {
        setCurrent("");
        setNext("");
        setSaved(true);
      } else {
        setError({ field: /current/i.test(result.error) ? "current" : "next", message: result.error });
      }
    });
  }

  return (
    <form onSubmit={save} className="flex max-w-md flex-col gap-4">
      <TextField
        label="Current password"
        type="password"
        autoComplete="current-password"
        value={current}
        maxLength={128}
        error={error?.field === "current" ? error.message : undefined}
        onChange={(event) => {
          setCurrent(event.target.value);
          setError(null);
          setSaved(false);
        }}
      />
      <TextField
        label="New password"
        type="password"
        autoComplete="new-password"
        value={next}
        maxLength={128}
        hint="At least 8 characters."
        error={error?.field === "next" ? error.message : undefined}
        onChange={(event) => {
          setNext(event.target.value);
          setError(null);
          setSaved(false);
        }}
      />
      <label className="flex items-center gap-2 text-[13px] text-fg-2 max-md:py-3">
        <input type="checkbox" checked={signOutOthers} onChange={(event) => setSignOutOthers(event.target.checked)} className="size-4 accent-[var(--accent)]" />
        Sign out of my other devices
      </label>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="secondary" disabled={pending || !current || next.length < 8}>
          Change password
        </Button>
        <p role="status" className="text-xs text-success-text">
          {saved ? "Password changed." : ""}
        </p>
      </div>
    </form>
  );
}
