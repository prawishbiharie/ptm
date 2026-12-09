"use client";

import { useState, useTransition } from "react";
import { setEmailNotificationsAction } from "./actions";
import { safe } from "@/lib/safe-action";

/** One switch: email me when I am @mentioned or assigned a task. The inbox is unaffected. */
export function EmailNotifications({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function change(next: boolean) {
    const previous = on;
    setOn(next);
    setError(null);
    startTransition(async () => {
      const result = await safe(setEmailNotificationsAction)(next);
      if (!result.ok) {
        setOn(previous);
        setError(result.error);
      }
    });
  }

  return (
    <div>
      <label className="flex items-center gap-2 text-[13px] text-fg max-md:py-3">
        <input type="checkbox" checked={on} disabled={pending} onChange={(e) => change(e.target.checked)} className="size-4 accent-[var(--color-accent)]" />
        Email me when someone mentions me or assigns me a task
      </label>
      <p className="mb-0 mt-1.5 text-xs text-fg-3">
        Only Workspaces that have email set up send these. Your inbox in PTM always shows them either way.
      </p>
      {error && (
        <p role="alert" className="mb-0 mt-1.5 text-xs text-danger-text">
          {error}
        </p>
      )}
    </div>
  );
}
