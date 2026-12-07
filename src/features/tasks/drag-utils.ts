import type { DragEndEvent, DragMoveEvent } from "@dnd-kit/core";

/** The vertical spot a drag is at: the pointer when dragging with a mouse, else the dragged item's center. */
export function dragY(event: DragMoveEvent | DragEndEvent): number | null {
  const start = event.activatorEvent;
  if ("clientY" in start && typeof start.clientY === "number") return start.clientY + event.delta.y;
  const rect = event.active.rect.current.translated;
  return rect ? rect.top + rect.height / 2 : null;
}

/** The vertical middle of an element on screen. */
export function middleOf(el: HTMLElement) {
  const rect = el.getBoundingClientRect();
  return rect.top + rect.height / 2;
}
