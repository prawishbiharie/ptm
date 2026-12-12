"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, MoreHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import type { LabelSummary } from "@/lib/labels";
import type { PhaseSummary } from "@/lib/phases";
import type { SectionSummary } from "@/lib/sections";
import type { RichText } from "@/lib/rich-text";
import type { Priority } from "@/lib/task-fields";
import type { ActivityRow } from "@/server/activity/log";
import type { CommentRow } from "@/server/comments/queries";
import type { StatusSummary, TaskDescription, TaskRow } from "@/server/tasks/queries";
import { createLabelAction, setTaskLabelsAction } from "@/features/labels/actions";
import { setTaskPhaseAction } from "@/features/phases/actions";
import { setTaskSectionAction } from "@/features/sections/actions";
import { restoreTaskAction } from "@/features/trash/actions";
import { useToast } from "@/features/shell/toast";
import { deleteTaskAction, duplicateTaskAction, setTaskDoneAction, updateTaskAction } from "./actions";
import { MoveToProjectDialog } from "./move-to-project-dialog";
import { ActivitySection } from "./activity-section";
import type { DescriptionSaveResult } from "./description-field";
import { addToMyDayAction, removeFromMyDayAction } from "./my-day-actions";
import { clearReminderAction, setReminderAction } from "./reminder-actions";
import { OpenSubtasksDialog } from "./open-subtasks-dialog";
import { SubtasksSection } from "./subtasks-section";
import { AssigneePicker, DuePicker, LabelPicker, MyDayPill, PhasePicker, PriorityPicker, ReminderPicker, RepeatPicker, SectionPicker, StatusPicker, type Person } from "./task-property-pills";
import { useKeyboardLift } from "./use-keyboard-lift";
import { useToday } from "./use-today";
import { isCallFailure, safe } from "@/lib/safe-action";

// The rich-text editor (Tiptap, about 450 KB) is only needed once a panel is open, so it is its own download rather than part of every
// project page. EditorPreload (in the shell) fetches it when the browser is idle, so opening a task still finds it ready.
const DescriptionField = dynamic(() => import("./description-field").then((m) => m.DescriptionField), { loading: () => <EditorPlaceholder /> });
const CommentsSection = dynamic(() => import("./comments-section").then((m) => m.CommentsSection), { loading: () => <EditorPlaceholder /> });

/** Holds the place of an editor while its code arrives, so the panel does not jump. */
function EditorPlaceholder() {
  return <div aria-hidden="true" className="h-20 rounded-control bg-hover motion-safe:animate-pulse" />;
}

type Patch = Partial<Pick<TaskRow, "title" | "priority" | "dueDate" | "statusUuid" | "assignees" | "labels" | "sectionUuid" | "phaseUuid" | "recurrence">>;

const iconButtonClass =
  "inline-flex size-8 flex-none items-center justify-center rounded-lg text-fg-3 transition-colors hover:bg-hover hover:text-fg";

/**
 * The right-hand panel (420px) for one task: key, an inline-editable title, and the Status,
 * Assignees, Due date and Priority pills. Each change shows at once and is saved in the background.
 */
export function TaskPanel({
  projectUuid,
  task,
  description,
  subtasks,
  comments,
  activity,
  currentMemberUuid,
  canModerate,
  parent,
  taskHrefBase,
  statuses,
  people,
  labels,
  sections,
  phases,
  serverToday,
  myDayDate,
  reminder,
  closeHref,
}: {
  projectUuid: string;
  task: TaskRow;
  description: TaskDescription;
  /** This task's subtasks (always empty for a subtask itself). */
  subtasks: TaskRow[];
  comments: CommentRow[];
  activity: ActivityRow[];
  /** The signed-in member, to tell which comments are theirs. */
  currentMemberUuid: string;
  /** Owners and Admins may delete anyone's comment. */
  canModerate: boolean;
  /** The parent task when this is a subtask. */
  parent: { uuid: string; key: string; title: string } | null;
  /** The panel link of a task is this followed by its id. */
  taskHrefBase: string;
  statuses: StatusSummary[];
  people: Person[];
  /** Every label of the Workspace, for the label picker. */
  labels: LabelSummary[];
  /** The project's sections, for the section picker (hidden when there are none). */
  sections: SectionSummary[];
  /** The project's phases, for the phase picker (hidden when there are none). */
  phases: PhaseSummary[];
  serverToday: string;
  /** The day this task is planned for on the member's private My Day list, or null. */
  myDayDate: string | null;
  /** The signed-in member's own reminder on this task, or null. */
  reminder: { kind: "at_due" | "day_before" | "custom"; remindAt: string; fired: boolean } | null;
  closeHref: string;
}) {
  const router = useRouter();
  const showToast = useToast();
  const today = useToday(serverToday);
  const [, startTransition] = useTransition();
  const [shown, applyPatch] = useOptimistic(task, (current, patch: Patch) => ({ ...current, ...patch }));
  const [shownSubtasks, applySubtaskStatus] = useOptimistic(subtasks, (current, change: { uuid: string; statusUuid: string }) =>
    current.map((t) => (t.uuid === change.uuid ? { ...t, statusUuid: change.statusUuid } : t)),
  );
  // A status change to Done that waits for the answer about open subtasks.
  const [confirmDoneStatus, setConfirmDoneStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [planned, setPlanned] = useState(myDayDate === today);
  // Cleared here at once; a new one shows when the refreshed page brings it.
  const [reminderCleared, setReminderCleared] = useState(false);
  const shownReminder = reminderCleared ? null : reminder;
  // Labels made in this panel show in the picker at once, before the page has fetched them.
  const [madeLabels, setMadeLabels] = useState<LabelSummary[]>([]);
  const allLabels = [...labels, ...madeLabels.filter((m) => !labels.some((l) => l.uuid === m.uuid))].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [moving, setMoving] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  // The box at the bottom where a phone shows the comment bar, and how much an open keyboard covers of the panel.
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const keyboardLift = useKeyboardLift(panelRef, dock);
  const [deleting, startDelete] = useTransition();

  // Escape closes the panel, unless a menu, popover or dialog is open (those take Escape first).
  // Listening in the capture phase means we look before they close themselves.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (document.querySelector('[role="menu"], [role="dialog"]')) return;
      router.push(closeHref, { scroll: false });
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [router, closeHref]);

  /** Shows `patch` at once, sends `send` to the server, and reports a failure. */
  function change(patch: Patch, send: Parameters<typeof updateTaskAction>[2], confirmOpenSubtasks = false) {
    setError(null);
    startTransition(async () => {
      applyPatch(patch);
      const result = await safe(updateTaskAction)(projectUuid, task.uuid, send, confirmOpenSubtasks);
      if (!result.ok) setError(result.error);
    });
  }

  /** Gives the task exactly these labels. */
  function changeLabels(next: LabelSummary[]) {
    setError(null);
    startTransition(async () => {
      applyPatch({ labels: next });
      const result = await safe(setTaskLabelsAction)(projectUuid, task.uuid, next.map((l) => l.uuid));
      if (!result.ok) setError(result.error);
    });
  }

  /** Puts the task in a section (or none). */
  function changeSection(sectionUuid: string | null) {
    setError(null);
    startTransition(async () => {
      applyPatch({ sectionUuid });
      const result = await safe(setTaskSectionAction)(projectUuid, task.uuid, sectionUuid);
      if (!result.ok) setError(result.error);
    });
  }

  /** Puts the task in a phase (or none). */
  function changePhase(phaseUuid: string | null) {
    setError(null);
    startTransition(async () => {
      applyPatch({ phaseUuid });
      const result = await safe(setTaskPhaseAction)(projectUuid, task.uuid, phaseUuid);
      if (!result.ok) setError(result.error);
    });
  }

  async function makeLabel(name: string) {
    setError(null);
    const result = await safe(createLabelAction)(projectUuid, name);
    if (!result.ok) {
      setError(result.error);
      return null;
    }
    setMadeLabels((current) => [...current, result.label]);
    return result.label;
  }

  const categoryOf = (statusUuid: string) => statuses.find((s) => s.uuid === statusUuid)?.category ?? "not_started";
  const openSubtasks = shownSubtasks.filter((t) => {
    const category = categoryOf(t.statusUuid);
    return category === "not_started" || category === "active";
  }).length;

  /** Changes the status, asking first when it would mark a task Done while subtasks are open. */
  function changeStatus(statusUuid: string) {
    if (categoryOf(statusUuid) === "done" && categoryOf(shown.statusUuid) !== "done" && openSubtasks > 0) {
      setConfirmDoneStatus(statusUuid);
      return;
    }
    change({ statusUuid }, { statusUuid });
  }

  /** Completes or reopens a subtask from the list; the parent's progress follows at once. */
  function toggleSubtask(subtask: TaskRow, done: boolean) {
    const target = done ? statuses.find((s) => s.category === "done") : statuses.find((s) => s.isDefault);
    if (!target) return;
    startTransition(async () => {
      applySubtaskStatus({ uuid: subtask.uuid, statusUuid: target.uuid });
      const result = await safe(setTaskDoneAction)(projectUuid, subtask.uuid, done);
      if (!result.ok && !isCallFailure(result.error)) setError(result.error);
    });
  }

  /** Saves the description in the background (it is typed in place, so there is nothing to show at once). */
  async function saveDescription(next: RichText | null, base: number | null): Promise<DescriptionSaveResult> {
    const result = await safe(updateTaskAction)(projectUuid, task.uuid, base === null ? { description: next } : { description: next, descriptionBase: base });
    if (result.ok) {
      setError(null);
      return { ok: true, version: result.descriptionVersion ?? null };
    }
    // A conflict is shown by the description itself, with a choice.
    if ("conflict" in result && result.conflict) return { ok: false, conflict: result.conflict };
    setError(result.error);
    return { ok: false };
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/projects/${projectUuid}?task=${task.uuid}`);
      showToast({ message: "Link copied" });
    } catch {
      setError("Could not copy the link. Copy it from the address bar instead.");
    }
  }

  function duplicate() {
    startTransition(async () => {
      const result = await safe(duplicateTaskAction)(projectUuid, task.uuid);
      if (!result.ok) return setError(result.error);
      showToast({
        message: `Created ${result.key} as a copy`,
        actionLabel: "Open",
        onAction: () => {
          router.push(`/projects/${projectUuid}?task=${result.uuid}`, { scroll: false });
        },
      });
    });
  }

  function remove() {
    startDelete(async () => {
      const result = await safe(deleteTaskAction)(projectUuid, task.uuid);
      if (!result.ok) {
        setError(result.error);
        setConfirmingDelete(false);
        return;
      }
      setConfirmingDelete(false);
      router.push(closeHref, { scroll: false });
      showToast({
        message: parent ? "Subtask deleted" : "Task deleted",
        actionLabel: "Undo",
        onAction: async () => {
          const restored = await safe(restoreTaskAction)(task.uuid);
          return restored.ok ? null : restored.error;
        },
      });
    });
  }

  return (
    <aside
      ref={panelRef}
      aria-label="Task details"
      style={{ paddingBottom: keyboardLift || undefined }}
      className="flex w-[420px] flex-none flex-col overflow-hidden border-l border-line bg-s1 @max-[900px]:w-[360px] md:@max-[760px]:absolute md:@max-[760px]:inset-0 md:@max-[760px]:z-20 md:@max-[760px]:w-full! md:@max-[760px]:border-l-0 max-md:absolute max-md:inset-0 max-md:z-20 max-md:w-full! max-md:border-l-0 max-md:animate-[panel-slide_220ms_ease-out] md:@max-[760px]:animate-[panel-slide_220ms_ease-out]"
    >
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex items-center gap-1 px-5 pt-4 max-md:pt-3">
          <Link href={closeHref} scroll={false} aria-label="Back to the list" className={`${iconButtonClass} -ml-2 md:hidden`}>
            <ChevronLeft size={20} strokeWidth={1.75} aria-hidden="true" />
          </Link>
          {parent && (
            <>
              <Link href={`${taskHrefBase}${parent.uuid}`} scroll={false} title={parent.title} className="font-mono text-xs text-fg-3 hover:text-fg hover:underline">
                {parent.key}
              </Link>
              <span className="text-xs text-fg-3" aria-hidden="true">
                ›
              </span>
            </>
          )}
          <span className="font-mono text-xs text-fg-3">{shown.key}</span>
          <div className="ml-auto flex items-center gap-0.5">
            <Menu>
              <MenuTrigger className={iconButtonClass} aria-label="Task actions" title="Task actions">
                <MoreHorizontal size={18} strokeWidth={1.75} aria-hidden="true" />
              </MenuTrigger>
              <MenuContent align="end">
                <MenuItem onClick={copyLink}>Copy link</MenuItem>
                <MenuItem onClick={duplicate}>Duplicate task</MenuItem>
                {!parent && <MenuItem onClick={() => setMoving(true)}>Move to project…</MenuItem>}
                <MenuSeparator />
                <MenuItem destructive onClick={() => setConfirmingDelete(true)}>
                  Delete task
                </MenuItem>
              </MenuContent>
            </Menu>
            <Link href={closeHref} scroll={false} aria-label="Close panel" title="Close (Esc)" className={`${iconButtonClass} max-md:hidden`}>
              <X size={18} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="px-5 pb-6">
          <TitleField
            key={task.uuid}
            value={shown.title}
            onSave={(title) => change({ title }, { title })}
          />

          <div className="mt-4 flex flex-wrap gap-2">
            <StatusPicker
              statuses={statuses}
              value={shown.statusUuid}
              onChange={changeStatus}
            />
            <AssigneePicker
              people={people}
              value={shown.assignees}
              onToggle={(person, assigned) =>
                change(
                  {
                    assignees: assigned
                      ? [...shown.assignees, person].sort((a, b) => a.name.localeCompare(b.name))
                      : shown.assignees.filter((p) => p.uuid !== person.uuid),
                  },
                  { assignees: assigned ? { add: [person.uuid], remove: [] } : { add: [], remove: [person.uuid] } },
                )
              }
            />
            <DuePicker
              value={shown.dueDate}
              today={today}
              onChange={(dueDate) => change(dueDate === null ? { dueDate, recurrence: null } : { dueDate }, { dueDate })}
            />
            <RepeatPicker
              value={shown.recurrence}
              due={shown.dueDate}
              today={today}
              onChange={(recurrence) =>
                change(
                  { recurrence, ...(recurrence && !shown.dueDate ? { dueDate: today } : {}) },
                  { recurrence, ...(recurrence && !shown.dueDate ? { dueDate: today } : {}) },
                )
              }
            />
            <PriorityPicker value={shown.priority} onChange={(priority: Priority) => change({ priority }, { priority })} />
            {!parent && sections.length > 0 && <SectionPicker sections={sections} value={shown.sectionUuid} onChange={changeSection} />}
            {!parent && phases.length > 0 && <PhasePicker phases={phases} value={shown.phaseUuid} onChange={changePhase} />}
            {(
              <MyDayPill
                planned={planned}
                onChange={(next) => {
                  setPlanned(next);
                  startTransition(async () => {
                    const result = next ? await safe(addToMyDayAction)(task.uuid, today) : await safe(removeFromMyDayAction)(task.uuid);
                    if (!result.ok) {
                      setPlanned(!next);
                      if (!isCallFailure(result.error)) setError(result.error);
                    }
                  });
                }}
              />
            )}
            <ReminderPicker
              value={shownReminder}
              hasDue={!!shown.dueDate}
              onSet={async (input) => {
                const result = await safe(setReminderAction)(task.uuid, input);
                if (!result.ok) return isCallFailure(result.error) ? "Something went wrong. Try again." : result.error;
                setReminderCleared(false);
                router.refresh();
                return null;
              }}
              onClear={() => {
                setReminderCleared(true);
                startTransition(async () => {
                  const result = await safe(clearReminderAction)(task.uuid);
                  if (!result.ok && !isCallFailure(result.error)) setError(result.error);
                });
              }}
            />
            <LabelPicker labels={allLabels} value={shown.labels} onChange={changeLabels} onCreate={makeLabel} />
          </div>

          <DescriptionField initial={description.doc} version={description.version} onSave={saveDescription} />

          {!parent && (
            <SubtasksSection
              projectUuid={projectUuid}
              parentUuid={task.uuid}
              subtasks={shownSubtasks}
              categoryOf={categoryOf}
              taskHrefBase={taskHrefBase}
              onToggleDone={toggleSubtask}
            />
          )}

          <p role="status" className="mt-3 min-h-4 text-xs text-danger-text">
            {error}
          </p>

          <CommentsSection
            projectUuid={projectUuid}
            taskUuid={task.uuid}
            comments={comments}
            people={people}
            currentMemberUuid={currentMemberUuid}
            canModerate={canModerate}
            dock={dock}
          />

          <ActivitySection activity={activity} />
        </div>
      </div>
      {/* The phone's comment bar is drawn here (by CommentsSection) so it stays put while the page scrolls. */}
      <div ref={setDock} className="flex-none md:hidden" />

      <OpenSubtasksDialog
        prompt={confirmDoneStatus ? { title: shown.title, count: openSubtasks } : null}
        onResolve={(confirmed) => {
          if (confirmed && confirmDoneStatus) change({ statusUuid: confirmDoneStatus }, { statusUuid: confirmDoneStatus }, true);
          setConfirmDoneStatus(null);
        }}
      />

      <MoveToProjectDialog
        open={moving}
        onOpenChange={setMoving}
        projectUuid={projectUuid}
        taskUuid={task.uuid}
        title={shown.title}
        onMoved={(result) => {
          router.push(closeHref, { scroll: false });
          showToast({
            message: `Moved to ${result.projectName} as ${result.key}`,
            actionLabel: "Open",
            onAction: () => {
              router.push(`/projects/${result.projectUuid}?task=${task.uuid}`, { scroll: false });
            },
          });
        }}
      />

      <Dialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
        <DialogContent className="max-w-sm p-5">
          <DialogTitle>Delete this task?</DialogTitle>
          <DialogDescription className="mt-1.5">
            “{shown.title}” and its subtasks move to the Trash. You can restore them from there for 30 days.
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
            <Button variant="danger" onClick={remove} disabled={deleting}>
              Delete task
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </aside>
  );
}

/** The title as plain editable text: Enter or leaving the field saves, Escape puts the old title back. */
function TitleField({ value, onSave }: { value: string; onSave: (title: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const [seen, setSeen] = useState(value);
  const ref = useRef<HTMLTextAreaElement>(null);
  const cancelled = useRef(false);
  // Someone else renamed the task: show it, unless this person is typing in the field.
  if (value !== seen) {
    setSeen(value);
    if (!editing) setDraft(value);
  }

  function commit() {
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    const title = draft.trim();
    if (!title) return setDraft(value);
    if (title !== value) onSave(title);
    setDraft(title);
  }

  return (
    <textarea
      ref={ref}
      aria-label="Task title"
      rows={1}
      value={draft}
      maxLength={500}
      onChange={(event) => setDraft(event.target.value.replace(/\n/g, " "))}
      onFocus={() => setEditing(true)}
      onBlur={() => {
        setEditing(false);
        commit();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          ref.current?.blur();
        } else if (event.key === "Escape") {
          event.preventDefault();
          cancelled.current = true;
          setDraft(value);
          ref.current?.blur();
        }
      }}
      className="mt-1 block w-full resize-none rounded-control bg-transparent px-2 py-1 -mx-2 text-xl leading-snug font-medium text-fg outline-none [field-sizing:content] hover:bg-hover focus:bg-transparent focus:ring-2 focus:ring-accent-tint"
    />
  );
}
