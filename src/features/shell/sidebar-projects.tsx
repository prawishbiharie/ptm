"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { DndContext, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ProjectIcon } from "@/components/ui/project-icon";
import { cn } from "@/lib/cn";
import { isCallFailure, safe } from "@/lib/safe-action";
import { reorderSidebarProjectsAction } from "@/features/projects/actions";
import { useToast } from "./toast";

type Item = { uuid: string; name: string };

/**
 * One sidebar list of projects (Favorites, or the rest) in the member's own order. Drag a row (mouse, or a long press on
 * touch) to move it; Alt+Up and Alt+Down on a focused row move it with the keyboard. The new order is saved at once and
 * stays: opening a project never reorders the list.
 */
export function SidebarProjectList({ items, label }: { items: Item[]; label: string }) {
  const [order, setOrder] = useOptimistic(items, (_current, next: Item[]) => next);
  const [, startTransition] = useTransition();
  const [announcement, setAnnouncement] = useState("");
  const showToast = useToast();
  const sensors = useSensors(
    // A small distance keeps a plain click a click (it opens the project).
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // On a touch screen a swipe scrolls the sidebar; holding a row picks it up.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  function save(next: Item[], moved: string) {
    startTransition(async () => {
      setOrder(next);
      const result = await safe(reorderSidebarProjectsAction)(next.map((p) => p.uuid));
      // The row springs back; say why unless the call itself failed (that already shows its own notice).
      if (!result.ok && !isCallFailure(result.error)) showToast({ message: result.error });
      else setAnnouncement(`${moved} moved to position ${next.findIndex((p) => p.name === moved) + 1} of ${next.length}.`);
    });
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = order.findIndex((p) => p.uuid === active.id);
    const to = order.findIndex((p) => p.uuid === over.id);
    if (from === -1 || to === -1) return;
    save(arrayMove(order, from, to), order[from].name);
  }

  function moveBy(uuid: string, step: -1 | 1) {
    const from = order.findIndex((p) => p.uuid === uuid);
    const to = from + step;
    if (from === -1 || to < 0 || to >= order.length) return;
    save(arrayMove(order, from, to), order[from].name);
  }

  return (
    <DndContext id={`sidebar-${label}`} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={order.map((p) => p.uuid)} strategy={verticalListSortingStrategy}>
        <ul aria-label={label} className="m-0 flex list-none flex-col gap-0.5 p-0">
          {order.map((project) => (
            <SortableRow key={project.uuid} project={project} onMove={(step) => moveBy(project.uuid, step)} />
          ))}
        </ul>
      </SortableContext>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </DndContext>
  );
}

function SortableRow({ project, onMove }: { project: Item; onMove: (step: -1 | 1) => void }) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: project.uuid });
  const href = `/projects/${project.uuid}`;
  const active = usePathname() === href;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)` : undefined, transition }}
      className={cn("relative", isDragging && "z-10 opacity-70")}
    >
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
        draggable={false}
        {...listeners}
        onKeyDown={(event) => {
          if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
          event.preventDefault();
          onMove(event.key === "ArrowUp" ? -1 : 1);
          // The row re-renders in its new place; keep the focus on it.
          const link = event.currentTarget;
          requestAnimationFrame(() => link.focus());
        }}
        className={cn(
          "flex h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] touch-manipulation",
          active ? "bg-neutral-tint font-medium text-fg" : "text-fg-2 hover:bg-hover hover:text-fg",
        )}
      >
        <ProjectIcon id={project.uuid} name={project.name} size={18} />
        <span className="truncate">{project.name}</span>
      </Link>
    </li>
  );
}
