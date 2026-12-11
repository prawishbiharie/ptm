"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** The bar only appears if a page takes longer than this, so quick moves show nothing extra. */
const SHOW_AFTER_MS = 150;
/** A move that never finishes (an error, a cancelled click) does not leave the bar up. */
const GIVE_UP_MS = 15_000;

/**
 * A thin bar at the top of the window while a page change is loading. Pages change without a loading skeleton (the old page
 * stays until the new one is ready, which is faster than showing and then replacing a skeleton), so this is the sign that
 * the click was received. Starts on a click on a link to another address of this app, ends when the address changes.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const here = `${pathname}?${search}`;
  // The address the bar was raised from. It shows only while the page is still at that address, so arriving anywhere else hides it.
  const [raisedAt, setRaisedAt] = useState<string | null>(null);
  const timers = useRef<{ show?: ReturnType<typeof setTimeout>; giveUp?: ReturnType<typeof setTimeout> }>({});

  useEffect(() => {
    const t = timers.current;
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a");
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      const from = `${location.pathname}?${new URLSearchParams(location.search).toString()}`;
      clearTimeout(t.show);
      clearTimeout(t.giveUp);
      t.show = setTimeout(() => setRaisedAt(from), SHOW_AFTER_MS);
      t.giveUp = setTimeout(() => setRaisedAt(null), GIVE_UP_MS);
    }
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      clearTimeout(t.show);
      clearTimeout(t.giveUp);
    };
  }, []);

  // A page arrived: a bar still waiting to be raised is dropped.
  useEffect(() => {
    clearTimeout(timers.current.show);
  }, [here]);

  if (raisedAt !== here) return null;
  return (
    <div role="progressbar" aria-label="Loading page" className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-0.5 overflow-hidden">
      <div className="h-full w-full origin-left bg-accent motion-safe:animate-[nav-progress_8s_cubic-bezier(0.1,0.7,0.2,1)_forwards]" />
    </div>
  );
}
