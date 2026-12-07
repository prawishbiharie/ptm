"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Do not refresh more often than this when the tab keeps being switched back to. */
const MIN_GAP_MS = 60_000;

/**
 * Renders nothing. The sidebar stays mounted while pages change, so its counts (unread
 * notifications, due tasks) would otherwise only change when this person changes something. When
 * the tab comes back into view after a while, this fetches the page and the sidebar again.
 */
export function ShellRefresher() {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    function onVisible() {
      if (document.visibilityState !== "visible" || Date.now() - last < MIN_GAP_MS) return;
      last = Date.now();
      router.refresh();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [router]);
  return null;
}
