"use client";

import { useSyncExternalStore, type MouseEvent } from "react";

/**
 * Opening a task asks the server for the page again, so the panel can take a moment to arrive. A click on a link to a task
 * calls `markPanelPending`, which lets the panel slot show an empty panel straight away; the slot clears it when the real
 * panel arrives (or after a few seconds if it never does).
 */
let pending = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(value: boolean) {
  if (pending === value) return;
  pending = value;
  listeners.forEach((listener) => listener());
}

export function clearPanelPending() {
  clearTimeout(timer);
  set(false);
}

/** `onClick` for a link to a task. Clicks that open a new tab or window are left alone. */
export function markPanelPending(event?: MouseEvent) {
  if (event && (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;
  set(true);
  clearTimeout(timer);
  timer = setTimeout(() => set(false), 8000);
}

export function usePanelPending() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => pending,
    () => false,
  );
}

/** What the panel slot shows while the real panel loads: the panel's frame and a few grey bars. */
export function PanelSkeleton() {
  return (
    <aside
      aria-label="Task details"
      aria-busy="true"
      className="flex w-[420px] flex-none flex-col overflow-hidden border-l border-line bg-s1 @max-[900px]:w-[360px] md:@max-[760px]:absolute md:@max-[760px]:inset-0 md:@max-[760px]:z-20 md:@max-[760px]:w-full! md:@max-[760px]:border-l-0 max-md:absolute max-md:inset-0 max-md:z-20 max-md:w-full! max-md:border-l-0"
    >
      <div className="space-y-4 px-5 py-5">
        <div className="h-3 w-20 rounded bg-line" />
        <div className="h-6 w-3/4 rounded bg-line" />
        <div className="space-y-2.5 pt-2">
          <div className="h-4 w-1/2 rounded bg-line" />
          <div className="h-4 w-2/5 rounded bg-line" />
          <div className="h-4 w-3/5 rounded bg-line" />
        </div>
        <div className="space-y-2 pt-4">
          <div className="h-3 w-full rounded bg-line" />
          <div className="h-3 w-5/6 rounded bg-line" />
        </div>
      </div>
    </aside>
  );
}
