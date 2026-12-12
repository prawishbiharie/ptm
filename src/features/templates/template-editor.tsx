"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronRight, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { Button, IconButton } from "@/components/ui/button";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { statusCategoryLabel } from "@/components/ui/status-glyph";
import { cn } from "@/lib/cn";
import { MAX_TEMPLATE_DESCRIPTION_LENGTH, MAX_TEMPLATE_NAME_LENGTH, MAX_TEMPLATE_PHASES, templateProblem, type TemplateSnapshot } from "@/lib/project-template";
import { safe } from "@/lib/safe-action";
import { priorityLabel, type Priority } from "@/lib/task-fields";
import {
  canAddSubtask,
  canAddTask,
  defaultStatusKey,
  draftProblem,
  emptySub,
  emptyTask,
  fromSnapshot,
  moved,
  newKey,
  toSnapshot,
  withoutPhase,
  withoutSection,
  withoutStatus,
  type Category,
  type Draft,
  type DraftSub,
  type DraftTask,
} from "@/lib/template-draft";
import { priorityOrder } from "@/lib/view-prefs";
import { updateTemplateAction } from "./actions";

type Props = { template: { uuid: string; name: string; description: string; updatedAt: string; snapshot: TemplateSnapshot } };

const inputClass = "h-8 min-w-0 rounded-control border border-line bg-transparent px-2 text-[13px] text-fg outline-none placeholder:text-fg-3 focus:border-accent focus:ring-2 focus:ring-accent-tint disabled:opacity-60";
const selectClass = "h-8 rounded-control border border-line bg-s1 px-1.5 text-[13px] text-fg outline-none focus-visible:outline-2 focus-visible:outline-accent";
const categories: Category[] = ["not_started", "active", "done", "canceled"];

type SaveState = { kind: "saved" | "saving" | "unsaved" | "invalid" | "error" | "locked"; text?: string };

/** A titled block of the editor. */
function Block({ id, title, hint, children }: { id: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-8 border-t border-line pt-5">
      <h2 id={id} className="m-0 text-[13px] font-medium text-fg">
        {title}
      </h2>
      {hint && <p className="mb-3 mt-1 text-[13px] text-fg-3">{hint}</p>}
      {!hint && <div className="mb-3" />}
      {children}
    </section>
  );
}

/** Up, down and delete for a row in one of the small lists. */
function RowTools({ label, onUp, onDown, onDelete, canDelete = true }: { label: string; onUp: () => void; onDown: () => void; onDelete: () => void; canDelete?: boolean }) {
  return (
    <span className="flex flex-none items-center">
      <IconButton label={`Move ${label} up`} onClick={onUp}>
        <ArrowUp size={14} strokeWidth={1.75} aria-hidden="true" />
      </IconButton>
      <IconButton label={`Move ${label} down`} onClick={onDown}>
        <ArrowDown size={14} strokeWidth={1.75} aria-hidden="true" />
      </IconButton>
      <IconButton label={`Delete ${label}`} onClick={onDelete} disabled={!canDelete}>
        <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
      </IconButton>
    </span>
  );
}

/**
 * The template editor: name and description, then the statuses, phases, sections and the tasks (with subtasks) a project made from
 * it starts with. Everything saves by itself a moment after a change. The tasks are an outline: Enter adds the next one, Tab makes
 * it a subtask of the one above, Shift+Tab makes a subtask a task again, and Backspace on an empty row removes it.
 */
export function TemplateEditor({ template }: Props) {
  const router = useRouter();
  const [name, setName] = useState(template.name);
  const [description, setDescription] = useState(template.description);
  const [draft, setDraft] = useState<Draft>(() => fromSnapshot(template.snapshot));
  const [save, setSave] = useState<SaveState>({ kind: "saved" });
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<Record<string, string>>({});
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const titleRefs = useRef(new Map<string, HTMLInputElement>());

  // Saving: one request at a time, always the latest text; `expected` is the time of the last save we know of.
  const latest = useRef({ name, description, draft });
  const expected = useRef(template.updatedAt);
  const inFlight = useRef(false);
  const dirty = useRef(false);
  const locked = useRef(false);
  const hasSaved = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const first = useRef(true);

  useEffect(() => {
    latest.current = { name, description, draft };
  });

  async function flush() {
    if (inFlight.current || locked.current || !dirty.current) return;
    const { name: n, description: d, draft: dr } = latest.current;
    const problem = !n.trim() ? "Give the template a name." : (draftProblem(dr) ?? templateProblem(toSnapshot(dr)));
    if (problem) return setSave({ kind: "invalid", text: `Not saved yet. ${problem}` });
    inFlight.current = true;
    dirty.current = false;
    setSave({ kind: "saving" });
    const result = await safe(updateTemplateAction)({ uuid: template.uuid, name: n, description: d, snapshot: toSnapshot(dr), expectedUpdatedAt: expected.current });
    inFlight.current = false;
    if (result.ok) {
      expected.current = result.updatedAt;
      hasSaved.current = true;
      if (dirty.current) return void flush();
      return setSave({ kind: "saved" });
    }
    dirty.current = true;
    if (result.error.startsWith("Someone else") || result.error.startsWith("This template was deleted")) {
      locked.current = true;
      return setSave({ kind: "locked", text: result.error });
    }
    setSave({ kind: "error", text: result.error });
  }

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    dirty.current = true;
    if (!locked.current) setSave((s) => (s.kind === "saving" ? s : { kind: "unsaved" }));
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 700);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // flush reads the latest values from refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, description, draft]);

  // Leaving with changes not yet saved: the browser asks first. After leaving, the shell's template list is refreshed (names may have changed).
  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (dirty.current || inFlight.current) event.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      if (dirty.current && !locked.current) void flush();
      if (hasSaved.current) router.refresh();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!focusKey) return;
    const el = titleRefs.current.get(focusKey);
    if (el) {
      el.focus();
      setFocusKey(null);
    }
  }, [focusKey, draft]);

  const update = (fn: (d: Draft) => Draft) => setDraft(fn);
  const patchTask = (key: string, fn: (t: DraftTask) => DraftTask) => update((d) => ({ ...d, tasks: d.tasks.map((t) => (t.key === key ? fn(t) : t)) }));
  const patchSub = (parent: string, key: string, fn: (s: DraftSub) => DraftSub) =>
    patchTask(parent, (t) => ({ ...t, subtasks: t.subtasks.map((s) => (s.key === key ? fn(s) : s)) }));
  const toggle = (key: string) =>
    setExpanded((set) => {
      const next = new Set(set);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  // ----- tasks -----
  const groupOf = (d: Draft, sectionKey: string | null) => d.tasks.map((t, i) => (t.sectionKey === sectionKey ? i : -1)).filter((i) => i >= 0);

  function addTaskAfter(afterKey: string | null, sectionKey: string | null, title = "") {
    const task = { ...emptyTask(defaultStatusKey(draft), sectionKey), title };
    update((d) => {
      const at = afterKey ? d.tasks.findIndex((t) => t.key === afterKey) + 1 : groupOf(d, sectionKey).at(-1) !== undefined ? groupOf(d, sectionKey).at(-1)! + 1 : d.tasks.length;
      return { ...d, tasks: [...d.tasks.slice(0, at), task, ...d.tasks.slice(at)] };
    });
    return task.key;
  }

  function moveTask(key: string, step: -1 | 1) {
    update((d) => {
      const task = d.tasks.find((t) => t.key === key)!;
      const group = groupOf(d, task.sectionKey);
      const pos = group.indexOf(d.tasks.indexOf(task));
      const neighbour = group[pos + step];
      if (neighbour === undefined) return d;
      const tasks = [...d.tasks];
      [tasks[group[pos]], tasks[neighbour]] = [tasks[neighbour], tasks[group[pos]]];
      return { ...d, tasks };
    });
  }

  /** Makes a task a subtask of the one above it in its section. Returns whether it could (one level only). */
  function indent(key: string): boolean {
    const task = draft.tasks.find((t) => t.key === key)!;
    const group = groupOf(draft, task.sectionKey);
    const pos = group.indexOf(draft.tasks.indexOf(task));
    const parent = pos > 0 ? draft.tasks[group[pos - 1]] : null;
    if (!parent || task.subtasks.length > 0 || !canAddSubtask(parent)) return false;
    const sub: DraftSub = {
      key: task.key,
      title: task.title,
      priority: task.priority,
      statusKey: task.statusKey,
      labels: task.labels,
      due: task.due,
      description: task.description,
      descriptionText: task.descriptionText,
      descriptionEdited: task.descriptionEdited,
    };
    update((d) => ({ ...d, tasks: d.tasks.filter((t) => t.key !== key).map((t) => (t.key === parent.key ? { ...t, subtasks: [...t.subtasks, sub] } : t)) }));
    return true;
  }

  function outdent(parentKey: string, subKey: string) {
    update((d) => {
      const parentIndex = d.tasks.findIndex((t) => t.key === parentKey);
      const parent = d.tasks[parentIndex];
      const sub = parent.subtasks.find((s) => s.key === subKey)!;
      if (!canAddTask(d)) return d;
      const promoted: DraftTask = { ...sub, sectionKey: parent.sectionKey, phaseKey: null, subtasks: [] };
      const tasks = d.tasks.map((t) => (t.key === parentKey ? { ...t, subtasks: t.subtasks.filter((s) => s.key !== subKey) } : t));
      return { ...d, tasks: [...tasks.slice(0, parentIndex + 1), promoted, ...tasks.slice(parentIndex + 1)] };
    });
  }

  function duplicateTask(key: string) {
    update((d) => {
      const at = d.tasks.findIndex((t) => t.key === key);
      if (!canAddTask(d)) return d;
      const source = d.tasks[at];
      const copy: DraftTask = { ...source, key: newKey(), title: `${source.title} copy`.trim(), subtasks: source.subtasks.map((s) => ({ ...s, key: newKey() })) };
      return { ...d, tasks: [...d.tasks.slice(0, at + 1), copy, ...d.tasks.slice(at + 1)] };
    });
  }

  function onTaskKey(event: React.KeyboardEvent<HTMLInputElement>, task: DraftTask) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (!canAddTask(draft)) return;
      setFocusKey(addTaskAfter(task.key, task.sectionKey));
    } else if (event.key === "Tab" && !event.shiftKey) {
      if (indent(task.key)) {
        event.preventDefault();
        setFocusKey(task.key);
      }
    } else if (event.key === "Backspace" && task.title === "" && task.subtasks.length === 0) {
      event.preventDefault();
      const at = draft.tasks.findIndex((t) => t.key === task.key);
      const before = draft.tasks[at - 1];
      update((d) => ({ ...d, tasks: d.tasks.filter((t) => t.key !== task.key) }));
      if (before) setFocusKey(before.subtasks.at(-1)?.key ?? before.key);
    }
  }

  function onSubKey(event: React.KeyboardEvent<HTMLInputElement>, parent: DraftTask, sub: DraftSub) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (!canAddSubtask(parent)) return;
      const next = emptySub(defaultStatusKey(draft));
      patchTask(parent.key, (t) => {
        const at = t.subtasks.findIndex((s) => s.key === sub.key) + 1;
        return { ...t, subtasks: [...t.subtasks.slice(0, at), next, ...t.subtasks.slice(at)] };
      });
      setFocusKey(next.key);
    } else if (event.key === "Tab" && event.shiftKey) {
      event.preventDefault();
      outdent(parent.key, sub.key);
      setFocusKey(sub.key);
    } else if (event.key === "Backspace" && sub.title === "") {
      event.preventDefault();
      patchTask(parent.key, (t) => ({ ...t, subtasks: t.subtasks.filter((s) => s.key !== sub.key) }));
      setFocusKey(parent.key);
    }
  }

  // ----- pieces of a task row -----
  const statusSelect = (value: string, onChange: (key: string) => void, label: string) => (
    <select aria-label={`Status of ${label}`} value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}>
      {draft.statuses.map((s) => (
        <option key={s.key} value={s.key}>
          {s.name || "Unnamed"}
        </option>
      ))}
    </select>
  );
  const prioritySelect = (value: Priority, onChange: (p: Priority) => void, label: string) => (
    <select aria-label={`Priority of ${label}`} value={value} onChange={(e) => onChange(e.target.value as Priority)} className={selectClass}>
      {priorityOrder.map((p) => (
        <option key={p} value={p}>
          {priorityLabel[p]}
        </option>
      ))}
    </select>
  );
  const dayInput = (value: string, onChange: (v: string) => void, label: string) => (
    <label className="flex items-center gap-1 text-xs text-fg-3">
      Day
      <input
        type="number"
        min={0}
        max={3650}
        inputMode="numeric"
        aria-label={`Due day of ${label}`}
        placeholder="–"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(inputClass, "w-16")}
      />
    </label>
  );

  function details(item: DraftSub, apply: (fn: (s: DraftSub) => DraftSub) => void, task?: DraftTask) {
    return (
      <div className="mb-2 ml-6 mt-1 flex flex-col gap-2 rounded-control border border-line bg-s1 p-3">
        {task && draft.sections.length > 0 && (
          <label className="flex items-center gap-2 text-xs text-fg-3">
            Section
            <select
              value={task.sectionKey ?? ""}
              onChange={(e) => patchTask(task.key, (t) => ({ ...t, sectionKey: e.target.value || null }))}
              className={selectClass}
            >
              <option value="">No section</option>
              {draft.sections.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.name || "Unnamed"}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-xs text-fg-3">
          Labels (names, separated by commas)
          <input value={item.labels} onChange={(e) => apply((s) => ({ ...s, labels: e.target.value }))} placeholder="Design, Urgent" className={cn(inputClass, "text-fg")} />
          <span>Matched by name when a project is made; a name the Workspace does not have is skipped.</span>
        </label>
        <label className="flex flex-col gap-1 text-xs text-fg-3">
          Description
          <textarea
            value={item.descriptionText}
            rows={3}
            onChange={(e) => apply((s) => ({ ...s, descriptionText: e.target.value, descriptionEdited: true }))}
            className="rounded-control border border-line bg-transparent px-2 py-1.5 text-[13px] text-fg outline-none focus:border-accent focus:ring-2 focus:ring-accent-tint"
          />
          {!item.descriptionEdited && item.description != null && <span>Formatting is kept until you change this text.</span>}
        </label>
      </div>
    );
  }

  function taskRow(task: DraftTask, group: number[]) {
    const pos = group.indexOf(draft.tasks.indexOf(task));
    const open = expanded.has(task.key);
    return (
      <li key={task.key} className="border-b border-line last:border-b-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
          <IconButton label={open ? `Hide details of ${task.title || "task"}` : `Show details of ${task.title || "task"}`} onClick={() => toggle(task.key)} className="size-6">
            <ChevronRight size={14} strokeWidth={1.75} className={cn("transition-transform", open && "rotate-90")} aria-hidden="true" />
          </IconButton>
          <input
            ref={(el) => {
              if (el) titleRefs.current.set(task.key, el);
              else titleRefs.current.delete(task.key);
            }}
            value={task.title}
            maxLength={500}
            aria-label="Task title"
            placeholder="Task title"
            onChange={(e) => patchTask(task.key, (t) => ({ ...t, title: e.target.value }))}
            onKeyDown={(e) => onTaskKey(e, task)}
            className={cn(inputClass, "min-w-[12rem] flex-1 basis-56")}
          />
          <span className="flex flex-wrap items-center gap-1.5">
            {prioritySelect(task.priority, (priority) => patchTask(task.key, (t) => ({ ...t, priority })), task.title || "task")}
            {statusSelect(task.statusKey, (statusKey) => patchTask(task.key, (t) => ({ ...t, statusKey })), task.title || "task")}
            {draft.phases.length > 0 && (
              <select
                aria-label={`Phase of ${task.title || "task"}`}
                value={task.phaseKey ?? ""}
                onChange={(e) => patchTask(task.key, (t) => ({ ...t, phaseKey: e.target.value || null }))}
                className={selectClass}
              >
                <option value="">No phase</option>
                {draft.phases.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name || "Unnamed"}
                  </option>
                ))}
              </select>
            )}
            {dayInput(task.due, (due) => patchTask(task.key, (t) => ({ ...t, due })), task.title || "task")}
          </span>
          <Menu>
            <MenuTrigger render={<IconButton label={`Actions for ${task.title || "task"}`} />}>
              <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
            </MenuTrigger>
            <MenuContent align="end">
              <MenuItem onClick={() => moveTask(task.key, -1)} disabled={pos <= 0}>
                Move up
              </MenuItem>
              <MenuItem onClick={() => moveTask(task.key, 1)} disabled={pos < 0 || pos >= group.length - 1}>
                Move down
              </MenuItem>
              <MenuItem onClick={() => indent(task.key)} disabled={pos <= 0 || task.subtasks.length > 0}>
                Make a subtask of the task above
              </MenuItem>
              <MenuItem onClick={() => patchTask(task.key, (t) => (canAddSubtask(t) ? { ...t, subtasks: [...t.subtasks, emptySub(defaultStatusKey(draft))] } : t))}>Add a subtask</MenuItem>
              <MenuItem onClick={() => duplicateTask(task.key)} disabled={!canAddTask(draft)}>
                Duplicate
              </MenuItem>
              <MenuSeparator />
              <MenuItem destructive onClick={() => update((d) => ({ ...d, tasks: d.tasks.filter((t) => t.key !== task.key) }))}>
                Delete
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
        {open && details(task, (fn) => patchTask(task.key, (t) => ({ ...t, ...fn(t) })), task)}
        {task.subtasks.map((sub) => (
          <div key={sub.key} className="ml-8">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-dashed border-line py-1.5">
              <IconButton label={expanded.has(sub.key) ? `Hide details of ${sub.title || "subtask"}` : `Show details of ${sub.title || "subtask"}`} onClick={() => toggle(sub.key)} className="size-6">
                <ChevronRight size={14} strokeWidth={1.75} className={cn("transition-transform", expanded.has(sub.key) && "rotate-90")} aria-hidden="true" />
              </IconButton>
              <input
                ref={(el) => {
                  if (el) titleRefs.current.set(sub.key, el);
                  else titleRefs.current.delete(sub.key);
                }}
                value={sub.title}
                maxLength={500}
                aria-label="Subtask title"
                placeholder="Subtask title"
                onChange={(e) => patchSub(task.key, sub.key, (s) => ({ ...s, title: e.target.value }))}
                onKeyDown={(e) => onSubKey(e, task, sub)}
                className={cn(inputClass, "min-w-[10rem] flex-1 basis-48")}
              />
              <span className="flex flex-wrap items-center gap-1.5">
                {prioritySelect(sub.priority, (priority) => patchSub(task.key, sub.key, (s) => ({ ...s, priority })), sub.title || "subtask")}
                {statusSelect(sub.statusKey, (statusKey) => patchSub(task.key, sub.key, (s) => ({ ...s, statusKey })), sub.title || "subtask")}
                {dayInput(sub.due, (due) => patchSub(task.key, sub.key, (s) => ({ ...s, due })), sub.title || "subtask")}
              </span>
              <Menu>
                <MenuTrigger render={<IconButton label={`Actions for ${sub.title || "subtask"}`} />}>
                  <MoreHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />
                </MenuTrigger>
                <MenuContent align="end">
                  <MenuItem onClick={() => patchTask(task.key, (t) => ({ ...t, subtasks: moved(t.subtasks, t.subtasks.indexOf(sub), -1) }))}>Move up</MenuItem>
                  <MenuItem onClick={() => patchTask(task.key, (t) => ({ ...t, subtasks: moved(t.subtasks, t.subtasks.indexOf(sub), 1) }))}>Move down</MenuItem>
                  <MenuItem onClick={() => outdent(task.key, sub.key)} disabled={!canAddTask(draft)}>
                    Make it a task
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem destructive onClick={() => patchTask(task.key, (t) => ({ ...t, subtasks: t.subtasks.filter((s) => s.key !== sub.key) }))}>
                    Delete
                  </MenuItem>
                </MenuContent>
              </Menu>
            </div>
            {expanded.has(sub.key) && details(sub, (fn) => patchSub(task.key, sub.key, fn))}
          </div>
        ))}
      </li>
    );
  }

  function taskGroup(sectionKey: string | null, title: string | null) {
    const group = groupOf(draft, sectionKey);
    const adder = adding[sectionKey ?? ""] ?? "";
    return (
      <div key={sectionKey ?? "none"} className="mb-5 last:mb-0">
        {title !== null && <h3 className="m-0 mb-1 text-xs font-medium text-fg-3">{title || "Unnamed section"}</h3>}
        {group.length > 0 && <ul className="m-0 list-none p-0">{group.map((i) => taskRow(draft.tasks[i], group))}</ul>}
        <div className="flex items-center gap-2 py-1.5">
          <Plus size={14} strokeWidth={1.75} className="ml-1.5 flex-none text-fg-3" aria-hidden="true" />
          <input
            value={adder}
            maxLength={500}
            disabled={!canAddTask(draft)}
            aria-label={title ? `Add a task to ${title}` : "Add a task"}
            placeholder={canAddTask(draft) ? "Add a task, then press Enter" : "This template holds as many tasks as it can"}
            onChange={(e) => setAdding((a) => ({ ...a, [sectionKey ?? ""]: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing || !adder.trim()) return;
              e.preventDefault();
              addTaskAfter(null, sectionKey, adder.trim());
              setAdding((a) => ({ ...a, [sectionKey ?? ""]: "" }));
            }}
            className={cn(inputClass, "flex-1")}
          />
        </div>
      </div>
    );
  }

  const statusText =
    save.kind === "saving"
      ? "Saving…"
      : save.kind === "saved"
        ? "Saved"
        : save.kind === "unsaved"
          ? "Unsaved changes"
          : (save.text ?? "Not saved");

  return (
    <div className="max-w-3xl">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <input
            value={name}
            maxLength={MAX_TEMPLATE_NAME_LENGTH}
            onChange={(e) => setName(e.target.value)}
            aria-label="Template name"
            placeholder="Template name"
            className="h-10 w-full rounded-control border border-transparent bg-transparent px-2 text-lg font-medium text-fg outline-none hover:border-line focus:border-accent focus:ring-[3px] focus:ring-accent-tint"
          />
          <input
            value={description}
            maxLength={MAX_TEMPLATE_DESCRIPTION_LENGTH}
            onChange={(e) => setDescription(e.target.value)}
            aria-label="What this template is for"
            placeholder="What it is for (shown on its card)"
            className="mt-1 h-9 w-full rounded-control border border-transparent bg-transparent px-2 text-[13px] text-fg-2 outline-none placeholder:text-fg-3 hover:border-line focus:border-accent focus:ring-[3px] focus:ring-accent-tint"
          />
        </div>
        <p
          role="status"
          className={cn(
            "mt-3 max-w-[16rem] flex-none text-right text-xs",
            save.kind === "invalid" || save.kind === "error" || save.kind === "locked" ? "text-danger-text" : "text-fg-3",
          )}
        >
          {statusText}
          {save.kind === "error" && (
            <Button variant="ghost" className="ml-1 h-6 px-1.5" onClick={() => void flush()}>
              Retry
            </Button>
          )}
          {save.kind === "locked" && (
            <Button variant="ghost" className="ml-1 h-6 px-1.5" onClick={() => router.refresh()}>
              Reload
            </Button>
          )}
        </p>
      </div>

      <Block id="tpl-statuses" title="Statuses" hint="The steps a task moves through, in order. Each needs a category; the default is where new tasks start.">
        <ul className="m-0 list-none p-0">
          {draft.statuses.map((status, i) => (
            <li key={status.key} className="flex flex-wrap items-center gap-2 border-b border-line py-1.5 last:border-b-0">
              <input
                value={status.name}
                maxLength={60}
                aria-label="Status name"
                onChange={(e) => update((d) => ({ ...d, statuses: d.statuses.map((s) => (s.key === status.key ? { ...s, name: e.target.value } : s)) }))}
                className={cn(inputClass, "min-w-[8rem] flex-1")}
              />
              <select
                aria-label={`Category of ${status.name || "status"}`}
                value={status.category}
                onChange={(e) => update((d) => ({ ...d, statuses: d.statuses.map((s) => (s.key === status.key ? { ...s, category: e.target.value as Category, isDefault: e.target.value === "not_started" ? s.isDefault : false } : s)) }))}
                className={selectClass}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {statusCategoryLabel[c]}
                  </option>
                ))}
              </select>
              <label className={cn("flex items-center gap-1.5 text-xs", status.category === "not_started" ? "text-fg-2" : "text-fg-3")}>
                <input
                  type="radio"
                  name="default-status"
                  checked={status.isDefault}
                  disabled={status.category !== "not_started"}
                  onChange={() => update((d) => ({ ...d, statuses: d.statuses.map((s) => ({ ...s, isDefault: s.key === status.key })) }))}
                  className="size-4 accent-[var(--color-accent)]"
                />
                Default
              </label>
              <RowTools
                label={status.name || "status"}
                onUp={() => update((d) => ({ ...d, statuses: moved(d.statuses, i, -1) }))}
                onDown={() => update((d) => ({ ...d, statuses: moved(d.statuses, i, 1) }))}
                onDelete={() => update((d) => withoutStatus(d, status.key))}
                canDelete={draft.statuses.length > 1}
              />
            </li>
          ))}
        </ul>
        <Button variant="ghost" className="mt-1" onClick={() => update((d) => ({ ...d, statuses: [...d.statuses, { key: newKey(), name: "", category: "active", isDefault: false }] }))} disabled={draft.statuses.length >= 30}>
          <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
          Add status
        </Button>
      </Block>

      <Block id="tpl-phases" title="Phases" hint="Stages of the project. Days count from the project's start date; leave a day empty for none.">
        {draft.phases.length > 0 && (
          <ul className="m-0 list-none p-0">
            {draft.phases.map((phase, i) => (
              <li key={phase.key} className="flex flex-wrap items-center gap-2 border-b border-line py-1.5 last:border-b-0">
                <input
                  value={phase.name}
                  maxLength={80}
                  aria-label="Phase name"
                  placeholder="Planning, Version 2…"
                  onChange={(e) => update((d) => ({ ...d, phases: d.phases.map((p) => (p.key === phase.key ? { ...p, name: e.target.value } : p)) }))}
                  className={cn(inputClass, "min-w-[8rem] flex-1")}
                />
                {(["start", "target"] as const).map((field) => (
                  <label key={field} className="flex items-center gap-1 text-xs text-fg-3">
                    {field === "start" ? "Starts day" : "Ends day"}
                    <input
                      type="number"
                      min={0}
                      max={3650}
                      inputMode="numeric"
                      aria-label={`${field === "start" ? "Start" : "Target"} day of ${phase.name || "phase"}`}
                      placeholder="–"
                      value={phase[field]}
                      onChange={(e) => update((d) => ({ ...d, phases: d.phases.map((p) => (p.key === phase.key ? { ...p, [field]: e.target.value } : p)) }))}
                      className={cn(inputClass, "w-16")}
                    />
                  </label>
                ))}
                <RowTools
                  label={phase.name || "phase"}
                  onUp={() => update((d) => ({ ...d, phases: moved(d.phases, i, -1) }))}
                  onDown={() => update((d) => ({ ...d, phases: moved(d.phases, i, 1) }))}
                  onDelete={() => update((d) => withoutPhase(d, phase.key))}
                />
              </li>
            ))}
          </ul>
        )}
        <Button variant="ghost" className="mt-1" onClick={() => update((d) => ({ ...d, phases: [...d.phases, { key: newKey(), name: "", start: "", target: "" }] }))} disabled={draft.phases.length >= MAX_TEMPLATE_PHASES}>
          <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
          Add phase
        </Button>
      </Block>

      <Block id="tpl-sections" title="Sections" hint="Named parts of the project, such as Design or Launch. Tasks can be grouped by them.">
        {draft.sections.length > 0 && (
          <ul className="m-0 list-none p-0">
            {draft.sections.map((section, i) => (
              <li key={section.key} className="flex items-center gap-2 border-b border-line py-1.5 last:border-b-0">
                <input
                  value={section.name}
                  maxLength={80}
                  aria-label="Section name"
                  onChange={(e) => update((d) => ({ ...d, sections: d.sections.map((s) => (s.key === section.key ? { ...s, name: e.target.value } : s)) }))}
                  className={cn(inputClass, "flex-1")}
                />
                <RowTools
                  label={section.name || "section"}
                  onUp={() => update((d) => ({ ...d, sections: moved(d.sections, i, -1) }))}
                  onDown={() => update((d) => ({ ...d, sections: moved(d.sections, i, 1) }))}
                  onDelete={() => update((d) => withoutSection(d, section.key))}
                />
              </li>
            ))}
          </ul>
        )}
        <Button variant="ghost" className="mt-1" onClick={() => update((d) => ({ ...d, sections: [...d.sections, { key: newKey(), name: "" }] }))} disabled={draft.sections.length >= 50}>
          <Plus size={14} strokeWidth={1.75} aria-hidden="true" />
          Add section
        </Button>
      </Block>

      <Block
        id="tpl-tasks"
        title="Tasks"
        hint="What a new project starts with. “Day” is when a task is due, counted from the project's start date. Enter adds the next task, Tab makes it a subtask, Shift+Tab undoes that."
      >
        {taskGroup(null, draft.sections.length > 0 ? "No section" : null)}
        {draft.sections.map((section) => taskGroup(section.key, section.name))}
      </Block>
    </div>
  );
}
