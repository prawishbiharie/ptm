"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * For a dialog that creates something and then moves to its page: keeps the dialog open, showing its busy state, until the
 * new page is actually on screen (or a few seconds pass), instead of closing it and leaving an empty gap while the page loads.
 * Call `go(path, push)` after the action succeeded; `onDone` runs once the page is there.
 */
export function useCloseWhenArrived(onDone: () => void) {
  const pathname = usePathname();
  const [target, setTarget] = useState<string | null>(null);
  // The callback is usually a new function on every render; keep the latest one without restarting the timer below.
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    if (target && pathname === target) done.current();
  }, [pathname, target]);

  useEffect(() => {
    if (!target) return;
    const timer = setTimeout(() => done.current(), 8000);
    return () => clearTimeout(timer);
  }, [target]);

  return {
    arriving: target !== null,
    go(path: string, push: (path: string) => void) {
      setTarget(path);
      push(path);
    },
  };
}
