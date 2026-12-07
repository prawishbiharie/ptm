"use client";

import { useSyncExternalStore } from "react";
import { localToday } from "@/lib/dates";

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

/** Wakes everyone who shows "today" at the next local midnight, and again whenever the tab comes back (timers sleep in background tabs). */
function armMidnight() {
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  timer = setTimeout(() => {
    for (const listener of listeners) listener();
    armMidnight();
  }, midnight.getTime() - now.getTime());
}

function notify() {
  if (document.visibilityState === "visible") for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    armMidnight();
    document.addEventListener("visibilitychange", notify);
    window.addEventListener("focus", notify);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", notify);
      window.removeEventListener("focus", notify);
    }
  };
}

/**
 * Today's date ("YYYY-MM-DD") in the browser's time zone. The server's date (from the time zone cookie) is used for the
 * first paint. A page left open overnight moves to the new day by itself at midnight, or when the tab is shown again.
 */
export function useToday(serverToday: string) {
  return useSyncExternalStore(subscribe, localToday, () => serverToday);
}
