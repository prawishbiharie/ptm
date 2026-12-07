"use client";

import { useRef, useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import { cn } from "@/lib/cn";

/** How far (px) a row must be dragged to the right before letting go counts as a swipe. */
const THRESHOLD = 88;
/** The row never follows the finger further than this. */
const MAX_OFFSET = 150;
/** A touch starting this close to the screen's left edge is left to the system's back gesture. */
const EDGE = 24;
/** Movement (px) before we decide whether the touch is a swipe or the page scrolling. */
const SLOP = 10;

type Drag = { id: number; x: number; y: number; mode: "undecided" | "swipe" | "scroll" };

/**
 * A list row (`li`) that can be swiped to the right with a finger to complete it (or reopen it,
 * when `done`). Touch only: with a mouse or the keyboard the row's checkbox does the same job,
 * so nothing here is the only way to do anything. Vertical movement keeps scrolling the page
 * (`touch-action: pan-y`), and a swipe never opens the task: the click it ends with is ignored.
 * `className` styles the moving part; the row itself only clips it while it is being dragged.
 */
export function SwipeRow({
  done,
  onSwipe,
  className,
  itemProps,
  children,
}: {
  done: boolean;
  onSwipe: () => void;
  className?: string;
  /** Extra props for the `li` itself, such as a drag-and-drop ref and listeners. */
  itemProps?: React.ComponentProps<"li">;
  children: React.ReactNode;
}) {
  const [offset, setOffset] = useState(0);
  const drag = useRef<Drag | null>(null);
  const swiped = useRef(false);
  const armed = offset >= THRESHOLD;

  function reset() {
    drag.current = null;
    setOffset(0);
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "touch" || e.clientX < EDGE) return;
    swiped.current = false;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, mode: "undecided" };
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || d.mode === "scroll") return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (d.mode === "undecided") {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
      // Mostly sideways and to the right is a swipe; anything else is left to scrolling.
      d.mode = dx > 0 && Math.abs(dx) > Math.abs(dy) ? "swipe" : "scroll";
      if (d.mode === "scroll") return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // The pointer is already gone; the swipe still follows the events that arrive.
      }
    }
    const next = Math.max(0, Math.min(dx - SLOP, MAX_OFFSET));
    // A short buzz where the swipe becomes "armed" (where the phone supports it).
    if (next >= THRESHOLD && offset < THRESHOLD) navigator.vibrate?.(8);
    setOffset(next);
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (d.mode === "swipe") {
      swiped.current = true;
      if (offset >= THRESHOLD) onSwipe();
    }
    reset();
  }

  const dragging = offset > 0;
  const Icon = done ? RotateCcw : Check;

  return (
    <li {...itemProps} className={cn("relative list-none", dragging && "overflow-hidden rounded-control", itemProps?.className)}>
      {dragging && (
        <div
          aria-hidden="true"
          style={{ width: offset }}
          className={cn("absolute inset-y-0 left-0 flex items-center overflow-hidden rounded-control pl-3 text-sm", armed ? "bg-success text-white" : "bg-success-tint text-success-text")}
        >
          <Icon size={18} strokeWidth={2} className="flex-none" />
          <span className="ml-2 whitespace-nowrap font-medium">{done ? "Reopen" : "Complete"}</span>
        </div>
      )}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={reset}
        onClickCapture={(e) => {
          if (!swiped.current) return;
          swiped.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
        style={{ transform: dragging ? `translateX(${offset}px)` : undefined }}
        className={cn("touch-pan-y", !dragging && "transition-transform duration-150 motion-reduce:transition-none", className)}
      >
        {children}
      </div>
    </li>
  );
}
