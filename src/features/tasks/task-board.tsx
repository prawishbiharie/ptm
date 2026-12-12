"use client";

import { TaskContextMenu } from "./task-context-menu";
import { markPanelPending } from "@/features/tasks/panel-pending";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useReportDragging } from "@/lib/drag-state";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { StatusPill } from "@/components/ui/pill";
import { cn } from "@/lib/cn";
import type { PhaseSummary } from "@/lib/phases";
import { isClosed, sortTasks, visibleTasks } from "@/lib/view-prefs";
import { useViewPrefs } from "@/features/projects/view-prefs";
import type { StatusSummary, TaskRow } from "@/server/tasks/queries";
import { moveTaskAction } from "./actions";
import { dragY, middleOf } from "./drag-utils";
import { OpenSubtasksDialog } from "./open-subtasks-dialog";
import { BoardCard } from "./board-card";
import { useQuickAdd } from "./quick-add";
import { useToday } from "./use-today";
import { safe } from "@/lib/safe-action";
import { statusProgress } from "@/lib/task-fields";

/** A task moves into a status column, right above `beforeUuid` or at the end when that is null. */
type Change = { taskUuid: string; statusUuid: string; beforeUuid: string | null };

/** Where a dragged card would land: the column, the card it goes above, and its place for announcements. */
type Drop = { statusUuid: string; beforeUuid: string | null; place: number; total: number };

/** The cards of a column as they are on screen right now, without the one being dragged. */
function columnCards(column: ParentNode, activeId: UniqueIdentifier | null) {
  return [...column.querySelectorAll<HTMLElement>("[data-task-uuid]")].filter((el) => el.dataset.taskUuid !== String(activeId));
}

/** Cards a column shows at first, and how many more each "Show more" adds. Thousands of cards at once make the page heavy. */
const COLUMN_PAGE = 50;
const COLUMN_MORE = 100;

/** Finds the column under the drag and the first card whose middle is below the drag spot: the card goes above it. */
function dropFor(event: DragMoveEvent | DragEndEvent): Drop | null {
  const y = dragY(event);
  if (!event.over || y === null) return null;
  const column = document.querySelector<HTMLElement>(`[data-status-uuid="${event.over.id}"]`);
  if (!column) return null;

  const cards = columnCards(column, event.active.id);
  const next = cards.findIndex((card) => middleOf(card) > y);
  const index = next === -1 ? cards.length : next;
  return {
    statusUuid: String(event.over.id),
    // Below the last card shown: before the first card still hidden by "Show more" (if any), else the end of the column.
    beforeUuid: next === -1 ? (column.dataset.firstHidden ?? null) : (cards[next].dataset.taskUuid ?? null),
    place: index + 1,
    total: cards.length + 1,
  };
}

/** The pointer decides which column a card is over; with the keyboard there is no pointer, so use overlap. */
const detectCollision: CollisionDetection = (args) => {
  const underPointer = pointerWithin(args);
  return underPointer.length > 0 ? underPointer : rectIntersection(args);
};

/**
 * Left and right arrows jump a picked-up card to the neighboring column; up and down move it past
 * the next card in its column. The drop spot follows from where the card ends up, as with a mouse.
 */
const moveOnBoard: KeyboardCoordinateGetter = (event, { active, context: { droppableRects, droppableContainers, collisionRect } }) => {
  const horizontal = event.code === "ArrowRight" || event.code === "ArrowLeft";
  const vertical = event.code === "ArrowDown" || event.code === "ArrowUp";
  if (!collisionRect || (!horizontal && !vertical)) return undefined;
  event.preventDefault();

  const columns = droppableContainers
    .getEnabled()
    .map((container) => ({ rect: droppableRects.get(container.id), node: container.node.current }))
    .filter((column): column is { rect: NonNullable<typeof column.rect>; node: HTMLElement } => !!column.rect && !!column.node)
    .sort((a, b) => a.rect.left - b.rect.left);

  const centerX = collisionRect.left + collisionRect.width / 2;
  const current = columns.findIndex((column) => centerX >= column.rect.left && centerX <= column.rect.right);

  if (horizontal) {
    const target = columns[current + (event.code === "ArrowRight" ? 1 : -1)];
    if (!target) return undefined;
    return { x: target.rect.left + (target.rect.width - collisionRect.width) / 2, y: collisionRect.top };
  }

  const column = columns[current];
  if (!column) return undefined;
  const centerY = collisionRect.top + collisionRect.height / 2;
  const middles = columnCards(column.node, active).map(middleOf);
  // Land just past the middle of the neighboring card, which puts the dragged card on its far side.
  const down = event.code === "ArrowDown";
  const middle = down ? middles.find((m) => m > centerY + 1) : middles.findLast((m) => m < centerY - 1);
  if (middle === undefined) return undefined;
  return { x: collisionRect.left, y: middle + (down ? 1 : -1) - collisionRect.height / 2 };
};

/**
 * The Board: one column per status, in workflow order. Dragging a card to another column changes
 * its status (shown at once, saved in the background). With the keyboard: Space picks a card up,
 * left and right arrows move it between columns, Space drops it, Escape cancels, Enter opens it.
 * Empty columns stay visible so there is always somewhere to drop.
 */
export function TaskBoard({
  projectUuid,
  statuses: allStatuses,
  phases,
  tasks: allTasks,
  serverToday,
  selectedTaskUuid,
}: {
  projectUuid: string;
  statuses: StatusSummary[];
  /** The project's phases, to name a card's phase. */
  phases: PhaseSummary[];
  tasks: TaskRow[];
  serverToday: string;
  selectedTaskUuid: string | null;
}) {
  const today = useToday(serverToday);
  const { prefs } = useViewPrefs();
  const scrollerRef = useRef<HTMLDivElement>(null);
  // Opening the panel narrows the board: bring the chosen card's column into view so the card is never hidden behind the edge.
  useEffect(() => {
    if (!selectedTaskUuid) return;
    const scroller = scrollerRef.current;
    const card = scroller?.querySelector<HTMLElement>(`[data-task-uuid="${selectedTaskUuid}"]`);
    const column = card?.closest<HTMLElement>("section");
    if (!scroller || !column) return;
    const box = scroller.getBoundingClientRect();
    const col = column.getBoundingClientRect();
    if (col.left < box.left) scroller.scrollBy({ left: col.left - box.left - 16 });
    else if (col.right > box.right) scroller.scrollBy({ left: col.right - box.right + 16 });
  }, [selectedTaskUuid]);
  // Filters narrow the cards; a status filter or hiding closed tasks also drops whole columns.
  const statuses = allStatuses.filter(
    (s) => (prefs.showClosed || !isClosed(s.category)) && (prefs.statuses.length === 0 || prefs.statuses.includes(s.uuid)),
  );
  const tasks = sortTasks(visibleTasks(allTasks, prefs, today, new Map(allStatuses.map((s) => [s.uuid, s.category]))), prefs.sort);
  const [, startTransition] = useTransition();
  const [shown, applyChange] = useOptimistic(tasks, (current, change: Change) => {
    const moved = current.find((t) => t.uuid === change.taskUuid);
    if (!moved) return current;
    const rest = current.filter((t) => t !== moved);
    const at = change.beforeUuid ? rest.findIndex((t) => t.uuid === change.beforeUuid) : -1;
    return rest.toSpliced(at === -1 ? rest.length : at, 0, { ...moved, statusUuid: change.statusUuid });
  });
  const [activeUuid, setActiveUuid] = useState<UniqueIdentifier | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  // Cards each column shows (see COLUMN_PAGE); "Show more" raises it.
  const [limits, setLimits] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const dropRef = useRef<Drop | null>(null);
  const [moveText, setMoveText] = useState("");
  // A move into Done that waits for the answer about open subtasks.
  const [pendingMove, setPendingMove] = useState<{ task: TaskRow; target: Drop } | null>(null);

  const sensors = useSensors(
    // A small distance keeps a plain click a click (it opens the card) instead of starting a drag.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // On a touch screen a quick swipe scrolls the board; holding a card for a moment picks it up.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    // Space starts and ends a drag, so Enter stays free to open the card.
    useSensor(KeyboardSensor, {
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] },
      coordinateGetter: moveOnBoard,
    }),
  );

  const statusOf = new Map(statuses.map((s) => [s.uuid, s]));
  const taskOf = (id: UniqueIdentifier) => shown.find((t) => t.uuid === id);
  const nameOf = (id: UniqueIdentifier) => statusOf.get(String(id))?.name ?? "a column";
  const activeTask = activeUuid ? taskOf(activeUuid) : undefined;

  function onDragStart(event: DragStartEvent) {
    setActiveUuid(event.active.id);
    setError(null);
    dropRef.current = null;
    setMoveText("");
  }

  function onDragMove(event: DragMoveEvent) {
    const next = dropFor(event);
    dropRef.current = next;
    setMoveText(next ? `${taskOf(event.active.id)?.title ?? "Task"}, position ${next.place} of ${next.total} in ${nameOf(next.statusUuid)}.` : "");
    setDrop((prev) =>
      prev?.statusUuid === next?.statusUuid && prev?.beforeUuid === next?.beforeUuid && prev?.place === next?.place ? prev : next,
    );
  }

  function onDragEnd(event: DragEndEvent) {
    setActiveUuid(null);
    setDrop(null);
    setMoveText("");
    const task = taskOf(event.active.id);
    const target = dropFor(event);
    if (!task || !target || !statusOf.has(target.statusUuid)) return;

    // Dropping a card back where it already is changes nothing.
    const column = shown.filter((t) => t.statusUuid === target.statusUuid);
    const at = column.indexOf(task);
    const nextSibling = at === -1 ? undefined : (column[at + 1]?.uuid ?? null);
    if (nextSibling !== undefined && nextSibling === target.beforeUuid) return;

    // Marking a task Done while it has open subtasks needs a yes first.
    const entersDone = statusOf.get(target.statusUuid)?.category === "done" && statusOf.get(task.statusUuid)?.category !== "done";
    if (entersDone && task.subtaskOpen > 0) {
      setPendingMove({ task, target });
      return;
    }
    move(task, target);
  }

  function move(task: TaskRow, target: Drop, confirmOpenSubtasks = false) {
    startTransition(async () => {
      applyChange({ taskUuid: task.uuid, statusUuid: target.statusUuid, beforeUuid: target.beforeUuid });
      const result = await safe(moveTaskAction)(
        projectUuid,
        task.uuid,
        { statusUuid: target.statusUuid, beforeTaskUuid: target.beforeUuid },
        confirmOpenSubtasks,
      );
      if (!result.ok) setError(result.error);
    });
  }

  // Screen readers get task and column names, never ids. Moves are read out by the live region below.
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${taskOf(active.id)?.title ?? "task"}.`,
    onDragOver: () => undefined,
    onDragEnd: ({ active, over }) => {
      const title = taskOf(active.id)?.title ?? "Task";
      if (!over) return `${title} was dropped.`;
      // The place from the last move is only trusted when it is in the column the drop landed in.
      const place = dropRef.current?.statusUuid === String(over.id) ? dropRef.current : null;
      return place
        ? `Dropped ${title}, position ${place.place} of ${place.total} in ${nameOf(over.id)}.`
        : `Dropped ${title} in ${nameOf(over.id)}.`;
    },
    onDragCancel: ({ active }) => `Cancelled. ${taskOf(active.id)?.title ?? "Task"} was not moved.`,
  };

  return (
    <DndContext
      // A fixed id keeps the generated accessibility ids the same on the server and in the browser.
      id="board"
      sensors={sensors}
      collisionDetection={detectCollision}
      onDragStart={onDragStart}
      onDragMove={onDragMove}
      // Entering another column reports the new column here, a step before the next move event does.
      onDragOver={onDragMove}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setActiveUuid(null);
        setDrop(null);
        setMoveText("");
      }}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "To pick up a task, press Space. Use the left and right arrow keys to move it between columns and the up and down arrow keys to move it within a column, then press Space to drop it or Escape to cancel. Press Enter to open the task.",
        },
      }}
    >
      <p role="status" className="px-8 pt-2 text-xs text-danger-text empty:hidden">
        {error}
      </p>
      <p role="status" aria-live="polite" className="sr-only">
        {moveText}
      </p>
      <div
        ref={scrollerRef}
        // With the panel open the board is about half as wide, so the side padding shrinks to leave room for columns.
        className={cn(
          "flex min-h-0 flex-1 snap-x snap-mandatory items-start gap-4 overflow-x-auto scroll-px-4 px-8 pt-4 pb-8 @max-[600px]:px-4 md:snap-none",
          selectedTaskUuid && "md:px-4",
        )}
      >
        {statuses.map((status) => {
          const inColumn = shown.filter((t) => t.statusUuid === status.uuid);
          const limit = limits[status.uuid] ?? COLUMN_PAGE;
          const rendered = inColumn.length > limit ? inColumn.slice(0, limit) : inColumn;
          const hiddenCount = inColumn.length - rendered.length;
          const firstHidden = hiddenCount > 0 ? inColumn.slice(limit).find((t) => t.uuid !== activeUuid)?.uuid : undefined;
          // The line shows where the dragged card would land: above one card, or below the last other card.
          const others = rendered.filter((t) => t.uuid !== activeUuid);
          const landing = drop?.statusUuid === status.uuid ? drop : null;
          const lineAfter = landing && (landing.beforeUuid === null || landing.beforeUuid === firstHidden) ? (others.at(-1)?.uuid ?? null) : null;
          return (
            <Column key={status.uuid} projectUuid={projectUuid} status={status} progress={statusProgress(allStatuses, status.uuid)} count={inColumn.length} firstHidden={firstHidden}>
              {rendered.map((task) => (
                <DraggableCard
                  key={task.uuid}
                  task={task}
                  phaseName={phases.find((p) => p.uuid === task.phaseUuid)?.name}
                  category={status.category}
                  today={today}
                  href={`/projects/${projectUuid}?view=board&task=${task.uuid}`}
                  selected={task.uuid === selectedTaskUuid}
                  line={landing?.beforeUuid === task.uuid ? "above" : lineAfter === task.uuid ? "below" : null}
                />
              ))}
              {hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() => setLimits((current) => ({ ...current, [status.uuid]: limit + COLUMN_MORE }))}
                  className="rounded-control px-2 py-2 text-[13px] text-fg-2 hover:bg-hover hover:text-fg"
                >
                  Show {Math.min(COLUMN_MORE, hiddenCount)} more ({hiddenCount} not shown)
                </button>
              )}
            </Column>
          );
        })}
      </div>
      <OpenSubtasksDialog
        prompt={pendingMove ? { title: pendingMove.task.title, count: pendingMove.task.subtaskOpen } : null}
        onResolve={(confirmed) => {
          if (confirmed && pendingMove) move(pendingMove.task, pendingMove.target, true);
          setPendingMove(null);
        }}
      />
      <DragOverlay dropAnimation={null}>
        {activeTask && (
          <BoardCard task={activeTask} phaseName={phases.find((p) => p.uuid === activeTask.phaseUuid)?.name} category={statusOf.get(activeTask.statusUuid)?.category ?? "not_started"} today={today} className="rotate-1 shadow-lg shadow-black/15" />
        )}
      </DragOverlay>
      <TaskContextMenu projectUuid={projectUuid} tasks={allTasks} today={today} hrefBase={`/projects/${projectUuid}?view=board&task=`} />
    </DndContext>
  );
}

function Column({
  projectUuid,
  status,
  progress,
  count,
  firstHidden,
  children,
}: {
  projectUuid: string;
  status: StatusSummary;
  /** See `statusProgress`. */
  progress?: number;
  count: number;
  /** The first card a column's "Show more" is still hiding: a card dropped below the last one shown goes before it. */
  firstHidden?: string;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status.uuid });
  const { open } = useQuickAdd();
  return (
    <section
      ref={setNodeRef}
      data-status-uuid={status.uuid}
      data-first-hidden={firstHidden}
      aria-label={`${status.name}, ${count} ${count === 1 ? "task" : "tasks"}`}
      className={cn("flex w-[300px] flex-none snap-start flex-col gap-2 rounded-card bg-s0 p-3 transition-shadow max-md:w-[300px]", isOver && "ring-2 ring-accent")}
    >
      <h2 className="m-0 flex min-h-8 items-center gap-2 px-1 pb-1 text-xs font-normal text-fg-3 max-md:min-h-11">
        <StatusPill category={status.category} name={status.name} progress={progress} />
        {count}
        {/* Canceled is not a place to start work, so it has no add button. */}
        {status.category !== "canceled" && (
          <button
            type="button"
            aria-label={`Add task to ${status.name}`}
            title={`Add task to ${status.name}`}
            onClick={() => open({ target: { projectUuid, statusUuid: status.uuid, statusName: status.name } })}
            className="ml-auto inline-flex size-7 items-center justify-center rounded-lg max-md:size-10 text-fg-3 transition-colors hover:bg-hover hover:text-fg focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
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
  phaseName,
  category,
  today,
  href,
  selected,
  line,
}: {
  task: TaskRow;
  phaseName?: string;
  category: StatusSummary["category"];
  today: string;
  href: string;
  selected: boolean;
  /** Shows the drop line on this card's top or bottom edge while another card is dragged over. */
  line: "above" | "below" | null;
}) {
  const router = useRouter();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.uuid });
  useReportDragging(isDragging);

  return (
    <div
      ref={setNodeRef}
      data-task-uuid={task.uuid}
      {...attributes}
      {...listeners}
      onClick={() => {
        if (!selected) markPanelPending();
        router.push(href, { scroll: false });
      }}
      onKeyDown={(event) => {
        listeners?.onKeyDown?.(event);
        if (event.key === "Enter") {
          if (!selected) markPanelPending();
          router.push(href, { scroll: false });
        }
      }}
      className={cn(
        "relative cursor-grab touch-manipulation rounded-card outline-none focus-visible:ring-2 focus-visible:ring-accent",
        isDragging && "opacity-40",
        // The line sits in the gap between cards, so showing it never moves anything.
        line && "after:absolute after:inset-x-0 after:h-0.5 after:rounded-full after:bg-accent",
        line === "above" && "after:-top-[5px]",
        line === "below" && "after:-bottom-[5px]",
      )}
    >
      <BoardCard task={task} phaseName={phaseName} category={category} today={today} selected={selected} />
    </div>
  );
}
