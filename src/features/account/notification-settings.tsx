"use client";

import { useState, useTransition } from "react";
import { setNotificationPreferenceAction } from "./actions";
import { safe } from "@/lib/safe-action";
import type { NotificationPreferenceKey, NotificationPreferences } from "@/server/account/account";

type Row = { key: NotificationPreferenceKey; label: string; hint?: string };

const inboxRows: Row[] = [
  { key: "inAppMentions", label: "Someone @mentions me in a comment" },
  { key: "inAppAssignments", label: "Someone assigns me a task" },
];

const emailRows: Row[] = [
  { key: "emailMentions", label: "Someone @mentions me in a comment" },
  { key: "emailAssignments", label: "Someone assigns me a task" },
  { key: "emailReminders", label: "A reminder I set comes due" },
];

/** The account's notification switches: what lands in the inbox, and which of it is also emailed. Each switch saves at once. */
export function NotificationSettings({ initial }: { initial: NotificationPreferences }) {
  const [prefs, setPrefs] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function change(key: NotificationPreferenceKey, next: boolean) {
    const previous = prefs[key];
    setPrefs((p) => ({ ...p, [key]: next }));
    setError(null);
    startTransition(async () => {
      const result = await safe(setNotificationPreferenceAction)(key, next);
      if (!result.ok) {
        setPrefs((p) => ({ ...p, [key]: previous }));
        setError(result.error);
      }
    });
  }

  // A plain function, not a component, so a switch keeps keyboard focus when its state changes.
  function renderSwitch(row: Row, disabled = false) {
    return (
      <label key={row.key} className={`flex items-center gap-2 text-[13px] max-md:py-2.5 ${disabled ? "text-fg-3" : "text-fg"}`}>
        <input
          type="checkbox"
          checked={prefs[row.key]}
          disabled={pending || disabled}
          onChange={(e) => change(row.key, e.target.checked)}
          className="size-4 accent-[var(--color-accent)]"
        />
        {row.label}
      </label>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-1 p-0 text-[13px] font-medium text-fg">In PTM</legend>
        <p className="m-0 mb-2 text-xs text-fg-3">What shows up in your inbox and the bell. Reminders you set always do.</p>
        <div className="flex flex-col gap-1.5">
          {inboxRows.map((row) => renderSwitch(row))}
        </div>
      </fieldset>

      <fieldset className="m-0 border-0 p-0">
        <legend className="mb-1 p-0 text-[13px] font-medium text-fg">By email</legend>
        <label className="mb-2 flex items-center gap-2 text-[13px] text-fg max-md:py-2.5">
          <input
            type="checkbox"
            checked={prefs.email}
            disabled={pending}
            onChange={(e) => change("email", e.target.checked)}
            className="size-4 accent-[var(--color-accent)]"
          />
          Send me emails about notifications
        </label>
        <div className="ml-6 flex flex-col gap-1.5">
          {emailRows.map((row) => renderSwitch(row, !prefs.email))}
        </div>
        <p className="mb-0 mt-2 text-xs text-fg-3">Only sent when this PTM server has email set up.</p>
      </fieldset>

      {error && (
        <p role="alert" className="m-0 text-xs text-danger-text">
          {error}
        </p>
      )}
    </div>
  );
}
