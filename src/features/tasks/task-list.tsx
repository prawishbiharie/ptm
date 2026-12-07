"use client";

import { Fragment, useOptimistic, useState, useTransition } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { NO_SECTION, type SectionSummary } from "@/lib/sections";
import { priorityLabel, type StatusCategory } from "@/lib/task-fields";
import { filterCount, isClosed, priorityOrder, visibleTasks } from "@/lib/view-prefs";
import { AddSection } from "@/features/sections/add-section";
import { SectionActions } from "@/features/sections/section-actions";
import { useViewPrefs } from "@/features/projects/view-prefs";
import type { StatusSummary, TaskRow as Task } from "@/server/tasks/queries";
import { setTaskDoneAction } from "./actions";
import { OpenSubtasksDialog } from "./open-subtasks-dialog";
import { SubtaskRow, TaskRow } from "./task-row";
import { useToday } from "./use-today";

type Change = { taskUuid: string; statusUuid: string };

/** One heading of the List and the tasks under it. */
type Group = { key: string; label: string; tasks: Task[]; /** Set on a real section: it gets a menu and stays visible while empty. */ section?: SectionSummary };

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
  tasks,
  subtasks,
  serverToday,
  selectedTaskUuid,
}: {
  projectUuid: string;
  statuses: StatusSummary[];
  /** The project's sections, in order. */
  sections: SectionSummary[];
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
  const [shown, applyChange] = useOptimistic(tasks, (current, change: Change) =>
    current.map((t) => (t.uuid === change.taskUuid ? { ...t, statusUuid: change.statusUuid } : t)),
  );
  const [shownSubtasks, applySubtaskChange] = useOptimistic(subtasks, (current, change: Change) =>
    current.map((t) => (t.uuid === change.taskUuid ? { ...t, statusUuid: change.statusUuid } : t)),
  );
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => new Set(statuses.filter((s) => s.category === "done" || s.category === "canceled").map((s) => s.uuid)),
  );
  // Tasks whose subtasks were flipped by hand; "Expand subtasks" in Display sets the starting point.
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set());
  const [prompt, setPrompt] = useState<Task | null>(null);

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

  const visible = visibleTasks(shown, prefs, today, categoryOf);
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
    if (prefs.group === "assignee") {
      const people = new Map<string, string>();
      for (const t of visible) if (t.assignee) people.set(t.assignee.uuid, t.assignee.name);
      const named = [...people].sort((a, b) => a[1].localeCompare(b[1])).map(([uuid, name]) => ({
        key: uuid,
        label: name,
        tasks: visible.filter((t) => t.assignee?.uuid === uuid),
      }));
      return [...named, { key: "unassigned", label: "Unassigned", tasks: visible.filter((t) => !t.assignee) }];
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
      const result = await setTaskDoneAction(projectUuid, task.uuid, done, confirmed);
      // The page was out of date and the task has open subtasks after all: ask now.
      if (!result.ok && result.openSubtasks) setPrompt({ ...task, subtaskOpen: result.openSubtasks });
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
    <div className="w-full max-w-[1000px] px-8 pt-4 pb-16 @max-[600px]:px-3">
      {visible.length === 0 && (
        <EmptyState
          title="No tasks match"
          description={
            filterCount(prefs) > 0 ? "Nothing in this project fits the current filters." : "Everything here is Done or Canceled. Turn it on under Display."
          }
          action={
            filterCount(prefs) > 0 ? (
              <Button onClick={() => update({ assignees: [], statuses: [], priorities: [], labels: [], due: [] })}>Clear filters</Button>
            ) : undefined
          }
        />
      )}
      {groups.map((group) => {
        if (group.tasks.length === 0 && !group.section) return null;
        const isCollapsed = prefs.group !== "none" && collapsed.has(group.key);
        const Chevron = isCollapsed ? ChevronRight : ChevronDown;
        return (
          <section key={group.key} className="mb-4">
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
                  </button>
                </h2>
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
            {!isCollapsed && group.tasks.length === 0 && <p className="m-0 px-9 py-2 text-[13px] text-fg-3">No tasks in this section.</p>}
            {!isCollapsed && (
              <ul className="m-0 list-none p-0">
                {group.tasks.map((parent) => {
                  const task = withProgress(parent);
                  const isExpanded = prefs.expandSubtasks !== flipped.has(task.uuid) || selectedParentUuid === task.uuid;
                  const children = (subtasksOf.get(task.uuid) ?? []).filter(
                    (t) => prefs.showClosed || !isClosed(categoryOf.get(t.statusUuid)),
                  );
                  return (
                    <Fragment key={task.uuid}>
                      <TaskRow
                        task={task}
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
          </section>
        );
      })}
      {prefs.group === "section" && <AddSection projectUuid={projectUuid} />}
      <OpenSubtasksDialog
        prompt={prompt ? { title: prompt.title, count: prompt.subtaskOpen } : null}
        onResolve={(confirmed) => {
          if (confirmed && prompt) toggleDone(prompt, true, true);
          setPrompt(null);
        }}
      />
    </div>
  );
}
