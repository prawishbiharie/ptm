"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { StatusPill } from "@/components/ui/pill";
import { cn } from "@/lib/cn";
import type { StatusSummary, TaskRow } from "@/server/tasks/queries";
import { updateTaskAction } from "./actions";
import { BoardCard } from "./board-card";
import { useQuickAdd } from "./quick-add";
import { useToday } from "./use-today";

type Change = { taskUuid: string; statusUuid: string };

/** The pointer decides which column a card is over; with the keyboard there is no pointer, so use overlap. */
const detectCollision: CollisionDetection = (args) => {
  const underPointer = pointerWithin(args);
  return underPointer.length > 0 ? underPointer : rectIntersection(args);
};

/** Left and right arrows jump a picked-up card to the neighboring column; up and down do nothing. */
const moveBetweenColumns: KeyboardCoordinateGetter = (event, { context: { droppableRects, droppableContainers, collisionRect } }) => {
  if (!collisionRect || (event.code !== "ArrowRight" && event.code !== "ArrowLeft")) return undefined;
  event.preventDefault();

  const columns = droppableContainers
    .getEnabled()
    .map((container) => ({ rect: droppableRects.get(container.id) }))
    .filter((column): column is { rect: NonNullable<typeof column.rect> } => !!column.rect)
    .sort((a, b) => a.rect.left - b.rect.left);

  const centerX = collisionRect.left + collisionRect.width / 2;
  const current = columns.findIndex((column) => centerX >= column.rect.left && centerX <= column.rect.right);
  const target = columns[current + (event.code === "ArrowRight" ? 1 : -1)];
  if (!target) return undefined;

  return { x: target.rect.left + (target.rect.width - collisionRect.width) / 2, y: collisionRect.top };
};

/**
 * The Board: one column per status, in workflow order. Dragging a card to another column changes
 * its status (shown at once, saved in the background). With the keyboard: Space picks a card up,
 * left and right arrows move it between columns, Space drops it, Escape cancels, Enter opens it.
 * Empty columns stay visible so there is always somewhere to drop.
 */
export function TaskBoard({
  projectUuid,
  statuses,
  tasks,
  serverToday,
  selectedTaskUuid,
}: {
  projectUuid: string;
  statuses: StatusSummary[];
  tasks: TaskRow[];
  serverToday: string;
  selectedTaskUuid: string | null;
}) {
  const today = useToday(serverToday);
  const [, startTransition] = useTransition();
  const [shown, applyChange] = useOptimistic(tasks, (current, change: Change) =>
    current.map((t) => (t.uuid === change.taskUuid ? { ...t, statusUuid: change.statusUuid } : t)),
  );
  const [activeUuid, setActiveUuid] = useState<UniqueIdentifier | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sensors = useSensors(
    // A small distance keeps a plain click a click (it opens the card) instead of starting a drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // Space starts and ends a drag, so Enter stays free to open the card.
    useSensor(KeyboardSensor, {
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] },
      coordinateGetter: moveBetweenColumns,
    }),
  );

  const statusOf = new Map(statuses.map((s) => [s.uuid, s]));
  const taskOf = (id: UniqueIdentifier) => shown.find((t) => t.uuid === id);
  const nameOf = (id: UniqueIdentifier) => statusOf.get(String(id))?.name ?? "a column";
  const activeTask = activeUuid ? taskOf(activeUuid) : undefined;

  function onDragStart(event: DragStartEvent) {
    setActiveUuid(event.active.id);
    setError(null);
  }

  function onDragEnd(event: DragEndEvent) {
    setActiveUuid(null);
    const task = taskOf(event.active.id);
    const target = event.over ? String(event.over.id) : null;
    if (!task || !target || target === task.statusUuid || !statusOf.has(target)) return;

    startTransition(async () => {
      applyChange({ taskUuid: task.uuid, statusUuid: target });
      const result = await updateTaskAction(projectUuid, task.uuid, { statusUuid: target });
      if (!result.ok) setError(result.error);
    });
  }

  // Screen readers get task and column names, never ids.
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${taskOf(active.id)?.title ?? "task"}.`,
    onDragOver: ({ active, over }) =>
      over ? `${taskOf(active.id)?.title ?? "Task"} is over ${nameOf(over.id)}.` : `${taskOf(active.id)?.title ?? "Task"} is not over a column.`,
    onDragEnd: ({ active, over }) =>
      over ? `Dropped ${taskOf(active.id)?.title ?? "task"} in ${nameOf(over.id)}.` : `${taskOf(active.id)?.title ?? "Task"} was dropped.`,
    onDragCancel: ({ active }) => `Cancelled. ${taskOf(active.id)?.title ?? "Task"} was not moved.`,
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={detectCollision}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveUuid(null)}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "To pick up a task, press Space. Use the left and right arrow keys to move it between columns, then press Space to drop it or Escape to cancel. Press Enter to open the task.",
        },
      }}
    >
      <p role="status" className="px-8 pt-2 text-xs text-danger-text empty:hidden">
        {error}
      </p>
      <div className="flex min-h-0 flex-1 items-start gap-4 overflow-x-auto px-8 pt-4 pb-8 @max-[600px]:px-4">
        {statuses.map((status) => (
          <Column key={status.uuid} projectUuid={projectUuid} status={status} count={shown.filter((t) => t.statusUuid === status.uuid).length}>
            {shown
              .filter((t) => t.statusUuid === status.uuid)
              .map((task) => (
                <DraggableCard
                  key={task.uuid}
                  task={task}
                  category={status.category}
                  today={today}
                  href={`/projects/${projectUuid}?view=board&task=${task.uuid}`}
                  selected={task.uuid === selectedTaskUuid}
                />
              ))}
          </Column>
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {activeTask && (
          <BoardCard task={activeTask} category={statusOf.get(activeTask.statusUuid)?.category ?? "not_started"} today={today} className="rotate-1 shadow-lg shadow-black/15" />
        )}
      </DragOverlay>
    </DndContext>
  );
}

function Column({
  projectUuid,
  status,
  count,
  children,
}: {
  projectUuid: string;
  status: StatusSummary;
  count: number;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status.uuid });
  const { open } = useQuickAdd();
  return (
    <section
      ref={setNodeRef}
      aria-label={`${status.name}, ${count} ${count === 1 ? "task" : "tasks"}`}
      className={cn("flex w-[272px] flex-none flex-col gap-2 rounded-card bg-s0 p-3 transition-shadow", isOver && "ring-2 ring-accent")}
    >
      <h2 className="m-0 flex items-center gap-2 px-1 pb-1 text-xs font-normal text-fg-3">
        <StatusPill category={status.category} name={status.name} />
        {count}
        {/* Canceled is not a place to start work, so it has no add button. */}
        {status.category !== "canceled" && (
          <button
            type="button"
            aria-label={`Add task to ${status.name}`}
            title={`Add task to ${status.name}`}
            onClick={() => open({ projectUuid, statusUuid: status.uuid, statusName: status.name })}
            className="ml-auto inline-flex size-7 items-center justify-center rounded-lg text-fg-3 transition-colors hover:bg-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          >
            <Plus size={15} strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </h2>
      {count === 0 ? (
        <div className="rounded-card border border-dashed border-line-strong px-3 py-5 text-center text-[13px] text-fg-3">
          Drop a task here
        </div>
      ) : (
        children
      )}
    </section>
  );
}

function DraggableCard({
  task,
  category,
  today,
  href,
  selected,
}: {
  task: TaskRow;
  category: StatusSummary["category"];
  today: string;
  href: string;
  selected: boolean;
}) {
  const router = useRouter();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.uuid });

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={() => router.push(href, { scroll: false })}
      onKeyDown={(event) => {
        listeners?.onKeyDown?.(event);
        if (event.key === "Enter") router.push(href, { scroll: false });
      }}
      className={cn("cursor-grab touch-manipulation rounded-card outline-none focus-visible:ring-2 focus-visible:ring-accent", isDragging && "opacity-40")}
    >
      <BoardCard task={task} category={category} today={today} selected={selected} />
    </div>
  );
}
