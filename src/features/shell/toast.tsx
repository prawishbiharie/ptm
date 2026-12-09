"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { ACTION_FAILED_EVENT, actionFailureMessage, type ActionFailureKind } from "@/lib/safe-action";

/** What a toast says, and the one thing it can offer to take back. */
export type ToastOptions = {
  message: string;
  /** Label of the button, such as "Undo". Needs `onAction`. */
  actionLabel?: string;
  /** Runs when the button is pressed; it may fail by returning an error text (shown in the toast, which then stays). */
  onAction?: () => Promise<string | null | void> | string | null | void;
};

type Toast = ToastOptions & { id: number };

const ToastContext = createContext<{ show: (options: ToastOptions) => void } | null>(null);

/** Shows a short message at the bottom of the screen, optionally with an Undo button. One toast at a time. */
export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast needs a ToastProvider above it.");
  return context.show;
}

const LIFETIME_MS = 8000;

/** True while the focus is somewhere you type, where Ctrl/Cmd+Z must undo the typing instead. */
function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])") !== null;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const counter = useRef(0);

  const dismiss = useCallback(() => {
    setToast(null);
    setBusy(false);
    setProblem(null);
    setPaused(false);
  }, []);

  const show = useCallback((options: ToastOptions) => {
    counter.current += 1;
    setBusy(false);
    setProblem(null);
    setPaused(false);
    setToast({ ...options, id: counter.current });
  }, []);

  const act = useCallback(async () => {
    if (!toast?.onAction || busy) return;
    setBusy(true);
    setProblem(null);
    let error: string | null | void = null;
    try {
      error = await toast.onAction();
    } catch {
      error = "That did not work. Try again.";
    }
    if (error) {
      setBusy(false);
      setProblem(error);
    } else {
      dismiss();
    }
  }, [toast, busy, dismiss]);

  // Goes away by itself, unless the pointer or focus is on it, it is working, or it shows a problem.
  useEffect(() => {
    if (!toast || paused || busy || problem) return;
    const timer = window.setTimeout(dismiss, LIFETIME_MS);
    return () => window.clearTimeout(timer);
  }, [toast, paused, busy, problem, dismiss]);

  // Ctrl/Cmd+Z takes back the latest action while nothing is being typed (only an Undo; never Open or Reload).
  useEffect(() => {
    if (!toast?.onAction || toast.actionLabel !== "Undo") return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "z" || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      if (isTyping(event.target)) return;
      event.preventDefault();
      void act();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [toast, act]);

  // A server call that failed (see `safe`): say so, and offer a reload when the app on the server is newer than this page.
  useEffect(() => {
    function onFailed(event: Event) {
      const { kind } = (event as CustomEvent<{ kind: ActionFailureKind }>).detail;
      show(
        kind === "outdated"
          ? { message: actionFailureMessage(kind), actionLabel: "Reload", onAction: () => window.location.reload() }
          : { message: actionFailureMessage(kind) },
      );
    }
    window.addEventListener(ACTION_FAILED_EVENT, onFailed);
    return () => window.removeEventListener(ACTION_FAILED_EVENT, onFailed);
  }, [show]);

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Above the phone bottom bar (about 56px plus the home indicator); the region stays in the page so screen readers hear changes. */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4 max-md:bottom-[calc(4.5rem+env(safe-area-inset-bottom))]"
      >
        {toast && (
          <div
            key={toast.id}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
            className="pointer-events-auto flex max-w-md items-center gap-3 rounded-card border border-line-strong bg-s2 py-2 pl-4 pr-2 text-[13px] text-fg shadow-lg shadow-black/15 max-md:w-full max-md:max-w-none"
          >
            <span className="min-w-0 flex-1 truncate">{problem ?? toast.message}</span>
            {toast.onAction && toast.actionLabel && (
              <button
                type="button"
                onClick={() => void act()}
                disabled={busy}
                className="touch-target rounded-lg px-2.5 py-1 text-[13px] font-medium text-accent-text outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
              >
                {busy ? "Working…" : problem ? "Try again" : toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss"
              className="touch-target inline-flex size-7 items-center justify-center rounded-lg text-fg-3 outline-none hover:bg-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-accent"
            >
              <X size={14} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
