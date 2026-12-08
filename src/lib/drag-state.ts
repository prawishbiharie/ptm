"use client";

import { useEffect } from "react";

/**
 * Whether a drag is in progress, so live updates wait until it ends (a refresh in the middle of a
 * drag would move the cards under the pointer). Draggable rows and cards call `useReportDragging`.
 */
let dragging = 0;

export const isDragging = () => dragging > 0;

export function useReportDragging(active: boolean) {
  useEffect(() => {
    if (!active) return;
    dragging += 1;
    return () => {
      dragging -= 1;
    };
  }, [active]);
}
