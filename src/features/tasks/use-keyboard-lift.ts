"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * How many pixels of `panel` (a box at the bottom of the screen) an on-screen keyboard covers while
 * a field inside `dock` has focus, so the panel can pad itself and keep the field visible. Phones
 * differ: some shrink the page when the keyboard opens (then nothing is covered and this is 0),
 * some draw the keyboard over it. Zero whenever focus is elsewhere, so pinch-zoom never counts.
 */
export function useKeyboardLift(panel: RefObject<HTMLElement | null>, dock: HTMLElement | null) {
  const [lift, setLift] = useState(0);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!dock || !viewport || !panel.current) return;
    const panelEl = panel.current;

    function measure() {
      if (!viewport || !dock?.contains(document.activeElement)) return setLift(0);
      // The panel's bottom edge does not move when it pads itself, so this never feeds back on itself.
      const overlap = panelEl.getBoundingClientRect().bottom - (viewport.offsetTop + viewport.height);
      setLift(Math.max(0, Math.round(overlap)));
    }

    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    dock.addEventListener("focusin", measure);
    dock.addEventListener("focusout", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
      dock.removeEventListener("focusin", measure);
      dock.removeEventListener("focusout", measure);
    };
  }, [panel, dock]);

  return lift;
}
