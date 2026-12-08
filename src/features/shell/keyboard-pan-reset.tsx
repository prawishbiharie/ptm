"use client";

import { useEffect } from "react";

/**
 * iPhone Safari pans the whole page up to keep a focused field above the keyboard, and does not always
 * pan it back when the keyboard closes: the bottom bar and the docked comment bar then stay off screen
 * until the next scroll. The shell never scrolls on its own (each page scrolls inside it), so any page
 * offset left once no field has focus is that leftover, and this puts it back to zero.
 */
function resetPagePan() {
  // While a field has focus the keyboard is (or may be) open and the pan is wanted.
  if (document.activeElement?.matches("input, textarea, select, [contenteditable]:not([contenteditable=false])")) return;
  if (window.scrollX !== 0 || window.scrollY !== 0) window.scrollTo(0, 0);
  const root = document.scrollingElement;
  if (root && (root.scrollTop !== 0 || root.scrollLeft !== 0)) {
    root.scrollTop = 0;
    root.scrollLeft = 0;
  }
}

/** Mounted once in the shell. Renders nothing. */
export function KeyboardPanReset() {
  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    // The keyboard takes a moment to slide away and Safari pans back at different moments: check again a few times.
    function resetSoon() {
      resetPagePan();
      for (const delay of [60, 250, 600]) {
        const timer = setTimeout(() => {
          timers.delete(timer);
          resetPagePan();
        }, delay);
        timers.add(timer);
      }
    }

    const viewport = window.visualViewport;
    document.addEventListener("focusout", resetSoon);
    viewport?.addEventListener("resize", resetPagePan);
    viewport?.addEventListener("scroll", resetPagePan);
    return () => {
      document.removeEventListener("focusout", resetSoon);
      viewport?.removeEventListener("resize", resetPagePan);
      viewport?.removeEventListener("scroll", resetPagePan);
      for (const timer of timers) clearTimeout(timer);
    };
  }, []);

  return null;
}
