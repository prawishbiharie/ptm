"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { isDragging } from "@/lib/drag-state";

/** Do not refresh more often than this when the tab keeps being switched back to. */
const MIN_GAP_MS = 60_000;
/** Wait this long after a change signal (more may follow), and never refresh more often than every MIN_LIVE_GAP_MS. */
const LIVE_DELAY_MS = 300;
const MIN_LIVE_GAP_MS = 1500;

/**
 * Renders nothing. Keeps the page and the sidebar up to date.
 *
 * Live: it holds a Server-Sent Events stream to /api/events, which says when anything changes in
 * the Workspace; each signal (debounced) re-fetches the page and the sidebar with `router.refresh()`.
 * Nothing is refreshed while the tab is hidden (it catches up when shown) or while a card is being
 * dragged (it waits). The stream reconnects by itself; after a reconnect one refresh catches up.
 *
 * Fallback: when the tab comes back into view after a minute, it refreshes anyway, in case the
 * stream was blocked by a network or proxy.
 */
export function ShellRefresher({ workspaceUuid }: { workspaceUuid: string }) {
  const router = useRouter();
  useEffect(() => {
    let lastRefresh = Date.now();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let waitingForVisible = false;
    let connectedBefore = false;

    function run() {
      timer = null;
      if (document.visibilityState !== "visible") {
        waitingForVisible = true;
        return;
      }
      if (isDragging()) {
        timer = setTimeout(run, 500);
        return;
      }
      lastRefresh = Date.now();
      router.refresh();
    }
    function schedule() {
      if (timer) return;
      timer = setTimeout(run, Math.max(LIVE_DELAY_MS, MIN_LIVE_GAP_MS - (Date.now() - lastRefresh)));
    }

    const source = new EventSource("/api/events");
    source.addEventListener("change", schedule);
    source.addEventListener("resync", schedule);
    source.addEventListener("ready", () => {
      // A reconnect may have missed changes.
      if (connectedBefore) schedule();
      connectedBefore = true;
    });

    function onVisible() {
      if (document.visibilityState !== "visible") return;
      if (waitingForVisible) {
        waitingForVisible = false;
        schedule();
      } else if (Date.now() - lastRefresh >= MIN_GAP_MS) {
        lastRefresh = Date.now();
        router.refresh();
      }
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      source.close();
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, workspaceUuid]);
  return null;
}
