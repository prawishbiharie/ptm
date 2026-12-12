"use client";

import { TaskContextMenu } from "./task-context-menu";
import { Fragment, useOptimistic, useState, useTransition } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragMoveEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { Button, IconButton } from "@/components/ui/button";
import { useReportDragging } from "@/lib/drag-state";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/cn";
import { NO_PHASE, type PhaseSummary } from "@/lib/phases";
import { NO_SECTION, type SectionSummary } from "@/lib/sections";
import { priorityLabel, type StatusCategory } from "@/lib/task-fields";
import { clearedFilters, filterCount, isClosed, priorityOrder, sortTasks, visibleTasks } from "@/lib/view-prefs";
import { AddSection } from "@/features/sections/add-section";
import { setTaskPhaseAction } from "@/features/phases/actions";
import { setTaskSectionAction } from "@/features/sections/actions";
import { SectionActions } from "@/features/sections/section-actions";
import { useViewPrefs } from "@/features/projects/view-prefs";
import type { StatusSummary, TaskRow as Task } from "@/server/tasks/queries";
import { useToast } from "@/features/shell/toast";
import { moveTaskAction, setTaskDoneAction, updateTaskAction } from "./actions";
import { dragY, middleOf } from "./drag-utils";
import { OpenSubtasksDialog } from "./open-subtasks-dialog";
import { useQuickAdd } from "./quick-add";
import { SubtaskRow, TaskRow } from "./task-row";
import { useToday } from "./use-today";
import { PhaseMeta } from "@/features/phases/phase-meta";
import { isCallFailure, safe } from "@/lib/safe-action";

type Change = { taskUuid: string; statusUuid: string };

/** A dragged task takes new field values (its new group) and a new spot: right above `beforeUuid`, or at the end of the list when that is null. */
type Placement = { taskUuid: string; patch: Partial<Task>; beforeUuid: string | null };

/** Where a dragged row would land: the group (its key), the row it goes above and the row it goes below (when it ends the group). */
type Drop = { groupKey: string; beforeUuid: string | null; afterUuid: string | null };

/**
 * A row's drag id: its group and its task. With Group by assignee a task shows once per assignee, and every row needs
 * its own id; the group also says where a drag started (the person to take off when it lands in another group).
 */
/** The Group by assignee group of tasks without anyone. */
const UNASSIGNED_GROUP = "unassigned";

const dragId = (groupKey: string, taskUuid: string) => `${groupKey}|${taskUuid}`;
const taskOfDrag = (id: UniqueIdentifier) => String(id).split("|").at(-1) ?? "";
const groupOfDrag = (id: UniqueIdentifier) => String(id).split("|")[0] ?? "";

/** The rows of a group as they are on screen right now, without the task being dragged. */
function groupRows(group: HTMLElement, activeId: UniqueIdentifier) {
  return [...group.querySelectorAll<HTMLElement>("[data-task-uuid]")].filter((el) => el.dataset.taskUuid !== taskOfDrag(activeId));
}

/** The group under the drag and the first row whose middle is below the drag spot: the row goes above it. */
function dropFor(event: DragMoveEvent | DragEndEvent): Drop | null {
  const y = dragY(event);
  if (!event.over || y === null) return null;
  const group = document.querySelector<HTMLElement>(`[data-group-key="${event.over.id}"]`);
  if (!group) return null;
  const rows = groupRows(group, event.active.id);
  const nextIndex = rows.findIndex((row) => middleOf(row) > y);
  const previous = rows[nextIndex === -1 ? rows.length - 1 : nextIndex - 1];
  return {
    groupKey: String(event.over.id),
    // Below the last row shown: before the first row still hidden by "Show more" (if any), else the end of the group.
    beforeUuid: rows[nextIndex]?.dataset.taskUuid ?? group.dataset.firstHidden ?? null,
    afterUuid: previous?.dataset.taskUuid ?? null,
  };
}

/** Rows a group shows at first, and how many more each "Show more" adds. */
const GROUP_PAGE = 100;
const GROUP_MORE = 200;

/** One heading of the List and the tasks under it. */
type Group = { key: string; label: string; tasks: Task[]; /** Set on a real section: it gets a menu and stays visible while empty. */ section?: SectionSummary; /** Set on a real phase: it stays visible while empty and shows its dates and progress. */ phase?: PhaseSummary };

/**
 * The List view: tasks grouped as the member chose (status in workflow order by default, or
 * section, assignee, priority, or no groups), after their filters. Empty groups are hidden (empty sections stay, so they can be filled or removed); with status
 * groups, Done and Canceled start collapsed so the list stays about what is still open.
 * Completing a task moves it right away and syncs with the server in the background.
 */
export function TaskList({
  projectUuid,
  statuses,
  sections,
  phases,
  tasks,
  subtasks,
  serverToday,
  selectedTaskUuid,
}: {
  projectUuid: string;
  statuses: StatusSummary[];
  /** The project's sections, in order. */
  sections: SectionSummary[];
  /** The project's phases, in display order. */
  phases: PhaseSummary[];
  tasks: Task[];
  /** Every subtask of the project; shown under their parent when it is expanded. */
  subtasks: Task[];
  /** The server's date, used for the first paint; the browser's own date takes over right after. */
  serverToday: string;
  /** The task open in the side panel, if any. */
  selectedTaskUuid: string | null;
}) {
  const today = useToday(serverToday);
  const { prefs, update } = useViewPrefs();
  const [, startTransition] = useTransition();
  const [byStatus, applyChange] = useOptimistic(tasks, (current, change: Change) =>
    current.map((t) => (t.uuid === change.taskUuid ? { ...t, statusUuid: change.statusUuid } : t)),
  );
  const [shown, applyPlacement] = useOptimistic(byStatus, (current, placement: Placement) => {
    const moved = current.find((t) => t.uuid === placement.taskUuid);
    if (!moved) return current;
    const rest = current.filter((t) => t !== moved);
    const at = placement.beforeUuid ? rest.findIndex((t) => t.uuid === placement.beforeUuid) : -1;
    return rest.toSpliced(at === -1 ? rest.length : at, 0, { ...moved, ...placement.patch });
  });
  const [shownSubtasks, applySubtaskChange] = useOptimistic(subtasks, (current, change: Change) =>
    current.map((t) => (t.uuid === change.taskUuid ? { ...t, statusUuid: change.statusUuid } : t)),
  );
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => new Set(statuses.filter((s) => s.category === "done" || s.category === "canceled").map((s) => s.uuid)),
  );
  // Tasks whose subtasks were flipped by hand; "Expand subtasks" in Display sets the starting point.
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set());
  const [prompt, setPrompt] = useState<Task | null>(null);
  // How many rows each group shows (see GROUP_PAGE); "Show more" raises it. Thousands of rows at once make the page heavy.
  const [limits, setLimits] = useState<Record<string, number>>({});
  const showToast = useToast();
  // A drop into a Done status that waits for the answer about open subtasks.
  const [pendingMove, setPendingMove] = useState<{ task: Task; target: Drop; from: string } | null>(null);
  const [dragError, setDragError] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<UniqueIdentifier | null>(null);
  const activeUuid = activeId === null ? null : taskOfDrag(activeId);
  const [drop, setDrop] = useState<Drop | null>(null);
  const { open: openQuickAdd } = useQuickAdd();
  const sensors = useSensors(
    // A small distance keeps a plain click a click (it opens the task) instead of starting a drag.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // On a touch screen a swipe scrolls or completes the row; holding it for a moment picks it up.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );

  const firstDone = statuses.find((s) => s.category === "done");
  const defaultStatus = statuses.find((s) => s.isDefault);
  const categoryOf = new Map<string, StatusCategory>(statuses.map((s) => [s.uuid, s.category]));

  // Subtasks by parent, and the parent's progress worked out from them so it follows changes at once.
  const subtasksOf = new Map<string, Task[]>();
  for (const subtask of shownSubtasks) {
    if (subtask.parentUuid) subtasksOf.set(subtask.parentUuid, [...(subtasksOf.get(subtask.parentUuid) ?? []), subtask]);
  }
  const selectedParentUuid = shownSubtasks.find((t) => t.uuid === selectedTaskUuid)?.parentUuid ?? null;

  function withProgress(task: Task): Task {
    const own = subtasksOf.get(task.uuid) ?? [];
    const cats = own.map((t) => categoryOf.get(t.statusUuid));
    return {
      ...task,
      subtaskTotal: own.length,
      subtaskDone: cats.filter((c) => c === "done").length,
      subtaskOpen: cats.filter((c) => c === "not_started" || c === "active").length,
    };
  }

  const activeTask = activeUuid ? shown.find((t) => t.uuid === activeUuid) : undefined;


  /** Whether an empty group can take a drop: status and priority groups can, unless a filter or hidden closed tasks would make the task vanish. */
  function canDropInEmpty(key: string): boolean {
    if (prefs.group === "status") {
      if (!prefs.showClosed && isClosed(categoryOf.get(key))) return false;
      return prefs.statuses.length === 0 || prefs.statuses.includes(key);
    }
    if (prefs.group === "priority") return prefs.priorities.length === 0 || prefs.priorities.includes(key as Task["priority"]);
    return false;
  }

  function onDragMove(event: DragMoveEvent) {
    const next = dropFor(event);
    setDrop((prev) =>
      prev?.groupKey === next?.groupKey && prev?.beforeUuid === next?.beforeUuid && prev?.afterUuid === next?.afterUuid ? prev : next,
    );
  }

  function onDragEnd(event: DragEndEvent) {
    setActiveId(null);
    setDrop(null);
    const task = shown.find((t) => t.uuid === taskOfDrag(event.active.id));
    const target = dropFor(event);
    if (!task || !target || !groups.some((g) => g.key === target.groupKey)) return;

    // Dropping a row back where it already is changes nothing.
    const currentKey = groupOfDrag(event.active.id);
    if (target.groupKey === currentKey) {
      const list = groups.find((g) => g.key === currentKey)?.tasks ?? [];
      const at = list.findIndex((t) => t.uuid === task.uuid);
      if (at !== -1 && (list[at + 1]?.uuid ?? null) === target.beforeUuid) return;
    }

    // Marking a task Done while it has open subtasks needs a yes first.
    if (prefs.group === "status" && categoryOf.get(target.groupKey) === "done" && categoryOf.get(task.statusUuid) !== "done" && task.subtaskOpen > 0) {
      setPendingMove({ task, target, from: currentKey });
      return;
    }
    place(task, target, currentKey);
  }

  /**
   * Puts a task where it was dropped: into the group (its section, status, priority or assignee changes with it) and at
   * that spot. `from` is the group the row was picked up in.
   */
  function place(task: Task, target: Drop, from: string, confirmOpenSubtasks = false) {
    const changed = target.groupKey !== from;
    const spot = { beforeTaskUuid: target.beforeUuid, afterTaskUuid: target.afterUuid };
    let patch: Partial<Task> = {};
    let save: () => Promise<{ ok: true } | { ok: false; error: string; openSubtasks?: number }>;

    if (prefs.group === "section") {
      const sectionUuid = target.groupKey === NO_SECTION ? null : target.groupKey;
      patch = { sectionUuid };
      save = () => safe(setTaskSectionAction)(projectUuid, task.uuid, sectionUuid, { beforeTaskUuid: target.beforeUuid });
    } else if (prefs.group === "phase") {
      const phaseUuid = target.groupKey === NO_PHASE ? null : target.groupKey;
      patch = { phaseUuid };
      save = () => safe(setTaskPhaseAction)(projectUuid, task.uuid, phaseUuid, { beforeTaskUuid: target.beforeUuid });
    } else if (prefs.group === "status") {
      patch = { statusUuid: target.groupKey };
      save = () => safe(moveTaskAction)(projectUuid, task.uuid, { statusUuid: target.groupKey, beforeTaskUuid: target.beforeUuid }, confirmOpenSubtasks);
    } else if (prefs.group === "priority") {
      if (changed) patch = { priority: target.groupKey as Task["priority"] };
      save = () => safe(updateTaskAction)(projectUuid, task.uuid, { ...(changed ? { priority: target.groupKey as Task["priority"] } : {}), place: spot });
    } else if (prefs.group === "assignee") {
      // From one person to another: the first comes off the task, the second goes on (others stay). Into Unassigned: everyone comes off.
      let change: { add: string[]; remove: string[] } | undefined;
      if (changed) {
        const to = target.groupKey === UNASSIGNED_GROUP ? null : target.groupKey;
        change = to === null ? { add: [], remove: task.assignees.map((a) => a.uuid) } : { add: [to], remove: from === UNASSIGNED_GROUP ? [] : [from] };
        const person = to === null ? null : { uuid: to, name: groups.find((g) => g.key === to)?.label ?? "" };
        const kept = task.assignees.filter((a) => !change!.remove.includes(a.uuid) && a.uuid !== to);
        patch = { assignees: person ? [...kept, person].sort((a, b) => a.name.localeCompare(b.name)) : kept };
      }
      save = () => safe(updateTaskAction)(projectUuid, task.uuid, { ...(change ? { assignees: change } : {}), place: spot });
    } else {
      save = () => safe(updateTaskAction)(projectUuid, task.uuid, { place: spot });
    }

    setDragError(null);
    startTransition(async () => {
      applyPlacement({ taskUuid: task.uuid, patch, beforeUuid: target.beforeUuid });
      const result = await save();
      if (!result.ok) {
        // The page was out of date and the task has open subtasks after all: ask now.
        if (result.openSubtasks) setPendingMove({ task: { ...task, subtaskOpen: result.openSubtasks }, target, from });
        else setDragError(result.error);
      }
    });
  }

  // Screen readers get task and group names, never ids. There is no keyboard drag in the List: the task panel's pills (Status, Assignee, Priority, Section) are the keyboard route.
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${shown.find((t) => t.uuid === taskOfDrag(active.id))?.title ?? "task"}.`,
    onDragOver: () => undefined,
    onDragEnd: ({ active, over }) => {
      const title = shown.find((t) => t.uuid === taskOfDrag(active.id))?.title ?? "Task";
      const group = groups.find((g) => g.key === over?.id)?.label;
      return group ? `Dropped ${title} in ${group}.` : `${title} was dropped.`;
    },
    onDragCancel: ({ active }) => `Cancelled. ${shown.find((t) => t.uuid === taskOfDrag(active.id))?.title ?? "Task"} was not moved.`,
  };

  const sorted = sortTasks(visibleTasks(shown, prefs, today, categoryOf), prefs.sort);
  // Outside Group by Status, finished tasks sink below open ones inside every group (the order within each part is kept).
  const visible =
    prefs.group === "status"
      ? sorted
      : [...sorted.filter((t) => !isClosed(categoryOf.get(t.statusUuid))), ...sorted.filter((t) => isClosed(categoryOf.get(t.statusUuid)))];
  const groups = buildGroups();

  function buildGroups(): Group[] {
    if (prefs.group === "none") return [{ key: "all", label: "", tasks: visible }];
    if (prefs.group === "priority") {
      return priorityOrder.map((p) => ({ key: p, label: priorityLabel[p], tasks: visible.filter((t) => t.priority === p) }));
    }
    if (prefs.group === "section") {
      const known = new Set(sections.map((s) => s.uuid));
      return [
        {
          key: NO_SECTION,
          label: sections.length > 0 ? "No section" : "Tasks",
          tasks: visible.filter((t) => !t.sectionUuid || !known.has(t.sectionUuid)),
        },
        ...sections.map((s) => ({ key: s.uuid, label: s.name, tasks: visible.filter((t) => t.sectionUuid === s.uuid), section: s })),
      ];
    }
    if (prefs.group === "phase") {
      const known = new Set(phases.map((p) => p.uuid));
      return [
        ...phases.map((p) => ({ key: p.uuid, label: p.name, tasks: visible.filter((t) => t.phaseUuid === p.uuid), phase: p })),
        { key: NO_PHASE, label: "No phase", tasks: visible.filter((t) => !t.phaseUuid || !known.has(t.phaseUuid)) },
      ];
    }
    if (prefs.group === "assignee") {
      // A task with several assignees shows in each of their groups.
      const people = new Map<string, string>();
      for (const t of visible) for (const a of t.assignees) people.set(a.uuid, a.name);
      const named = [...people].sort((a, b) => a[1].localeCompare(b[1])).map(([uuid, name]) => ({
        key: uuid,
        label: name,
        tasks: visible.filter((t) => t.assignees.some((a) => a.uuid === uuid)),
      }));
      return [...named, { key: UNASSIGNED_GROUP, label: "Unassigned", tasks: visible.filter((t) => t.assignees.length === 0) }];
    }
    return statuses.map((s) => ({ key: s.uuid, label: s.name, tasks: visible.filter((t) => t.statusUuid === s.uuid) }));
  }

  function toggleDone(task: Task, done: boolean, confirmed = false) {
    const target = done ? firstDone : defaultStatus;
    if (!target) return;
    if (done && !task.parentUuid && !confirmed && task.subtaskOpen > 0) {
      setPrompt(task);
      return;
    }
    startTransition(async () => {
      (task.parentUuid ? applySubtaskChange : applyChange)({ taskUuid: task.uuid, statusUuid: target.uuid });
      const result = await safe(setTaskDoneAction)(projectUuid, task.uuid, done, confirmed);
      // The page was out of date and the task has open subtasks after all: ask now.
      if (!result.ok && "openSubtasks" in result && result.openSubtasks) setPrompt({ ...task, subtaskOpen: result.openSubtasks });
      // Any other refusal (too many changes at once, a task deleted meanwhile): the tick springs back, so say why.
      else if (!result.ok && !isCallFailure(result.error)) showToast({ message: result.error });
      // Completing offers to take it back, to the status it came from (not just the default one).
      if (result.ok && done) {
        showToast({
          message: `Completed “${task.title}”`,
          actionLabel: "Undo",
          onAction: async () => {
            const undone = await safe(updateTaskAction)(projectUuid, task.uuid, { statusUuid: task.statusUuid });
            return undone.ok ? null : undone.error;
          },
        });
      }
    });
  }

  function toggleExpanded(uuid: string) {
    setFlipped((current) => {
      const next = new Set(current);
      if (!next.delete(uuid)) next.add(uuid);
      return next;
    });
  }

  function toggleGroup(uuid: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(uuid)) next.add(uuid);
      return next;
    });
  }

  return (
    <DndContext
      // A fixed id keeps the generated accessibility ids the same on the server and in the browser.
      id="list"
      sensors={sensors}
      collisionDetection={pointerWithin}
      onDragStart={(event) => {
        setActiveId(event.active.id);
        setDragError(null);
      }}
      onDragMove={onDragMove}
      // Entering another group reports the new group here, a step before the next move event does.
      onDragOver={onDragMove}
      onDragEnd={onDragEnd}
      onDragCancel={() => {
        setActiveId(null);
        setDrop(null);
      }}
      accessibility={{ announcements }}
    >
    <div className="@container/list w-full px-8 pt-4 pb-16 @max-[600px]:px-3">
      <p role="status" className="px-2 pb-2 text-xs text-danger-text empty:hidden">
        {dragError}
      </p>
      {visible.length === 0 && (
        <EmptyState
          title="No tasks match"
          description={
            filterCount(prefs) > 0 ? "Nothing in this project fits the current filters." : "Everything here is Done or Canceled. Turn it on under Display."
          }
          action={
            filterCount(prefs) > 0 ? (
              <Button onClick={() => update(clearedFilters)}>Clear filters</Button>
            ) : undefined
          }
        />
      )}
      {groups.map((group) => {
        // An empty group is only shown while dragging, as a place to drop (status and priority groups; sections always show).
        if (group.tasks.length === 0 && !group.section && !group.phase && !(activeUuid && canDropInEmpty(group.key))) return null;
        const isCollapsed = prefs.group !== "none" && collapsed.has(group.key);
        const Chevron = isCollapsed ? ChevronRight : ChevronDown;
        const limit = limits[group.key] ?? GROUP_PAGE;
        const rendered = group.tasks.length > limit ? group.tasks.slice(0, limit) : group.tasks;
        const hiddenCount = group.tasks.length - rendered.length;
        const firstHidden = hiddenCount > 0 ? group.tasks.slice(limit).find((t) => t.uuid !== activeUuid)?.uuid : undefined;
        const lastRow = rendered.filter((t) => t.uuid !== activeUuid).at(-1)?.uuid;
        return (
          <GroupDrop key={group.key} id={group.key} firstHidden={firstHidden}>
            {prefs.group !== "none" && (
              <div className="flex items-center gap-1">
                <h2 className="m-0 min-w-0 flex-1">
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleGroup(group.key)}
                    className="flex h-9 w-full items-center gap-2 rounded-control px-2 text-left text-[13px] font-medium text-fg hover:bg-hover max-md:h-11"
                  >
                    <Chevron size={14} strokeWidth={1.75} className="flex-none text-fg-3" aria-hidden="true" />
                    <span className="truncate">{group.label}</span>
                    <span className="font-normal text-fg-3">{group.tasks.length}</span>
                    {group.phase && <PhaseMeta phase={group.phase} tasks={shown} categoryOf={categoryOf} today={today} />}
                  </button>
                </h2>
                {group.phase && (
                  <IconButton
                    label={`Add task to ${group.phase.name}`}
                    onClick={() => {
                      const phase = group.phase;
                      if (phase) openQuickAdd({ target: { projectUuid, phaseUuid: phase.uuid, phaseName: phase.name } });
                    }}
                  >
                    <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
                  </IconButton>
                )}
                {group.section && (
                  <IconButton
                    label={`Add task to ${group.section.name}`}
                    onClick={() => {
                      const section = group.section;
                      if (section) openQuickAdd({ target: { projectUuid, sectionUuid: section.uuid, sectionName: section.name } });
                    }}
                  >
                    <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
                  </IconButton>
                )}
                {group.section && (
                  <SectionActions
                    projectUuid={projectUuid}
                    section={group.section}
                    canMoveUp={sections[0]?.uuid !== group.section.uuid}
                    canMoveDown={sections[sections.length - 1]?.uuid !== group.section.uuid}
                  />
                )}
              </div>
            )}
            {!isCollapsed && group.tasks.length === 0 && (
              <p className="m-0 px-9 py-2 text-[13px] text-fg-3">{group.section ? "No tasks in this section." : group.phase ? "No tasks in this phase." : "Drop a task here"}</p>
            )}
            {!isCollapsed && (
              <ul className="m-0 list-none p-0">
                {rendered.map((parent) => {
                  const task = withProgress(parent);
                  const isExpanded = prefs.expandSubtasks !== flipped.has(task.uuid) || selectedParentUuid === task.uuid;
                  // The drop line sits above the row the dragged one goes before, or under the last row of the group.
                  const landing = drop?.groupKey === group.key ? drop : null;
                  const atEnd = landing && (landing.beforeUuid === null || landing.beforeUuid === firstHidden);
                  const line = landing?.beforeUuid === task.uuid ? "above" : atEnd && lastRow === task.uuid ? "below" : null;
                  const children = (subtasksOf.get(task.uuid) ?? []).filter(
                    (t) => prefs.showClosed || !isClosed(categoryOf.get(t.statusUuid)),
                  );
                  return (
                    <Fragment key={task.uuid}>
                      <DraggableTaskRow
                        dragId={dragId(group.key, task.uuid)}
                        line={line}
                        task={task}
                        phaseName={prefs.group === "phase" ? undefined : phases.find((p) => p.uuid === task.phaseUuid)?.name}
                        category={categoryOf.get(task.statusUuid) ?? "not_started"}
                        today={today}
                        href={`/projects/${projectUuid}?view=list&task=${task.uuid}`}
                        selected={task.uuid === selectedTaskUuid}
                        expanded={isExpanded}
                        onToggleExpanded={() => toggleExpanded(task.uuid)}
                        onToggleDone={(done) => toggleDone(task, done)}
                      />
                      {isExpanded &&
                        children.map((subtask) => (
                          <SubtaskRow
                            key={subtask.uuid}
                            task={subtask}
                            category={categoryOf.get(subtask.statusUuid) ?? "not_started"}
                            today={today}
                            href={`/projects/${projectUuid}?view=list&task=${subtask.uuid}`}
                            selected={subtask.uuid === selectedTaskUuid}
                            onToggleDone={(done) => toggleDone(subtask, done)}
                          />
                        ))}
                    </Fragment>
                  );
                })}
              </ul>
            )}
            {!isCollapsed && hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setLimits((current) => ({ ...current, [group.key]: limit + GROUP_MORE }))}
                className="ml-9 mt-1 rounded-control px-2 py-1.5 text-[13px] text-fg-2 hover:bg-hover hover:text-fg"
              >
                Show {Math.min(GROUP_MORE, hiddenCount)} more ({hiddenCount} not shown)
              </button>
            )}
          </GroupDrop>
        );
      })}
      {prefs.group === "section" && <AddSection projectUuid={projectUuid} />}
      <OpenSubtasksDialog
        prompt={pendingMove ? { title: pendingMove.task.title, count: pendingMove.task.subtaskOpen } : null}
        onResolve={(confirmed) => {
          if (confirmed && pendingMove) place(pendingMove.task, pendingMove.target, pendingMove.from, true);
          setPendingMove(null);
        }}
      />
      <OpenSubtasksDialog
        prompt={prompt ? { title: prompt.title, count: prompt.subtaskOpen } : null}
        onResolve={(confirmed) => {
          if (confirmed && prompt) toggleDone(prompt, true, true);
          setPrompt(null);
        }}
      />
    </div>
    <DragOverlay dropAnimation={null}>
      {activeTask && (
        <div className="flex items-center gap-3 rounded-control border border-line-strong bg-s1 px-3 py-2 shadow-lg shadow-black/15">
          <span className="font-mono text-xs text-fg-3">{activeTask.key}</span>
          <span className="truncate text-sm text-fg">{activeTask.title}</span>
        </div>
      )}
    </DragOverlay>
      <TaskContextMenu projectUuid={projectUuid} tasks={[...tasks, ...subtasks]} today={today} hrefBase={`/projects/${projectUuid}?view=list&task=`} />
    </DndContext>
  );
}

/** A group of the List that tasks can be dropped on: it lights up under the pointer. */
function GroupDrop({ id, firstHidden, children }: { id: string; firstHidden?: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section ref={setNodeRef} data-group-key={id} data-first-hidden={firstHidden} className={cn("mb-4 rounded-card transition-shadow", isOver && "ring-2 ring-accent")}>
      {children}
    </section>
  );
}

/** A List row that can be picked up with the mouse or a long press and dropped in any group, at any spot. */
function DraggableTaskRow({
  dragId,
  line,
  ...props
}: {
  /** Unique per row on screen (see dragId): the same task can show in more than one group. */
  dragId: string;
  /** Shows the drop line on this row's top or bottom edge while another row is dragged over its group. */
  line: "above" | "below" | null;
} & React.ComponentProps<typeof TaskRow>) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: dragId });
  useReportDragging(isDragging);
  const itemProps = {
    ref: setNodeRef,
    ...listeners,
    "data-task-uuid": props.task.uuid,
    className: cn(
      isDragging && "opacity-40",
      line && "after:pointer-events-none after:absolute after:inset-x-2 after:h-0.5 after:rounded-full after:bg-accent",
      line === "above" && "after:top-0",
      line === "below" && "after:bottom-0",
    ),
  };
  return <TaskRow {...props} itemProps={itemProps} />;
}
