"use client";

import { unstable_rethrow } from "next/navigation";

/** What a wrapped action answers when the call itself failed (as opposed to the action saying no). */
export type ActionFailure = { ok: false; error: string };

export type ActionFailureKind = "offline" | "outdated" | "failed";

/** Sent on `window` when a call fails; the toast listens for it, so every failure is reported in one place. */
export const ACTION_FAILED_EVENT = "ptm:action-failed";

const messages: Record<ActionFailureKind, string> = {
  offline: "Could not reach PTM. Check your connection and try again.",
  outdated: "PTM was updated. Reload to keep working.",
  failed: "Something went wrong. Try again.",
};

function classify(error: unknown): ActionFailureKind {
  const message = error instanceof Error ? error.message : String(error);
  // After a deploy, an open tab still calls the actions of the version it loaded; the server no longer knows them.
  if (/server action/i.test(message) && /not found|failed to find|older or newer/i.test(message)) return "outdated";
  if (typeof navigator !== "undefined" && !navigator.onLine) return "offline";
  if (error instanceof TypeError && /fetch|network|load failed/i.test(message)) return "offline";
  if (/unexpected response was received from the server/i.test(message)) return "offline";
  return "failed";
}

/**
 * Calls a server action so that a failed call never takes the page down. Without this, a dropped connection,
 * a server restart or a deploy turns into an exception, and an exception inside a transition replaces the page
 * with the error screen (losing what was typed). Instead the caller gets `{ ok: false, error }`, like any other
 * refusal, and a toast says what happened. Navigation from the action (`redirect`) still goes through.
 *
 * Usage: `await safe(updateTaskAction)(projectUuid, taskUuid, patch)`.
 */
export function safe<A extends unknown[], R>(action: (...args: A) => Promise<R>) {
  return async (...args: A): Promise<R | ActionFailure> => {
    try {
      return await action(...args);
    } catch (error) {
      unstable_rethrow(error);
      const kind = classify(error);
      const digest = (error as { digest?: unknown } | null)?.digest;
      if (kind === "failed") console.error(error);
      window.dispatchEvent(new CustomEvent(ACTION_FAILED_EVENT, { detail: { kind, reference: typeof digest === "string" ? digest : null } }));
      return { ok: false, error: messages[kind] };
    }
  };
}

export const actionFailureMessage = (kind: ActionFailureKind) => messages[kind];

/** True for the answer `safe` gives when the call itself failed: its toast is already showing, so callers should not show it again. */
export const isCallFailure = (error: string) => (Object.values(messages) as string[]).includes(error);

/**
 * The same protection for a form's action (`useActionState`): a failed call becomes the form's `error`,
 * and the name and email that were typed come back in `values` (the password never does), so nothing is lost.
 */
export function safeForm<S extends { error?: string }>(action: (previous: S, formData: FormData) => Promise<S>) {
  return async (previous: S, formData: FormData): Promise<S> => {
    try {
      return await action(previous, formData);
    } catch (error) {
      unstable_rethrow(error);
      const typed: Record<string, string> = {};
      for (const key of ["name", "email"]) {
        const value = formData.get(key);
        if (typeof value === "string") typed[key] = value;
      }
      return { ...previous, error: messages[classify(error)], ...(Object.keys(typed).length > 0 ? { values: typed } : {}) };
    }
  };
}
