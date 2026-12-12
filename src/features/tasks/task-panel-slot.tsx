"use client";

import { useEffect, useState, type AnimationEvent, type ReactNode } from "react";
import { clearPanelPending, PanelSkeleton, usePanelPending } from "@/features/tasks/panel-pending";

/**
 * Holds the task panel so it eases in and out, the way the sidebar does. The page always renders this slot and puts the
 * panel inside only while a task is open. When the panel goes away the slot keeps showing the last one for a moment while
 * it plays the closing animation, then lets go. It stays mounted while another task is chosen (the panel inside is keyed by
 * task and remounts), so only opening and closing animate, not switching tasks. Where the panel sits beside the list it
 * narrows and the panel moves out to the right with it; where it covers the page (phone, narrow area) the panel slides out itself (see globals.css). Reduced
 * motion turns all of it into an instant change.
 */
export function TaskPanelSlot({ children }: { children?: ReactNode }) {
  const [last, setLast] = useState<ReactNode>(children ?? null);
  // Remember the newest panel so it can be shown while closing (adjusting state while rendering, not in an effect).
  if (children && children !== last) setLast(children);
  // A click on a task shows an empty panel at once while the real one loads (see panel-pending.tsx).
  const pending = usePanelPending();
  const closing = !children && !!last && !pending;
  useEffect(() => {
    clearPanelPending();
  }, [children]);

  // Safety net: if no animation end arrives (the tab is hidden, for example), let go of the closed panel anyway.
  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => setLast(null), 500);
    return () => clearTimeout(timer);
  }, [closing]);

  function onAnimationEnd(event: AnimationEvent) {
    if (closing && event.animationName.startsWith("panel-out")) setLast(null);
  }

  const motion = closing
    ? "md:@min-[761px]:animate-[panel-out-push_180ms_ease-in_forwards] max-md:[&>aside]:animate-[panel-out-slide_180ms_ease-in_forwards] md:@max-[760px]:[&>aside]:animate-[panel-out-slide_180ms_ease-in_forwards]"
    : children || pending
      ? "md:@min-[761px]:animate-[panel-push_220ms_ease-out]"
      : "";

  return (
    <div inert={closing} onAnimationEnd={onAnimationEnd} className={`flex flex-none overflow-hidden ${motion}`}>
      {closing ? last : (children ?? (pending ? <PanelSkeleton /> : null))}
    </div>
  );
}
