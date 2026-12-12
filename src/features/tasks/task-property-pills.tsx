"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, Calendar, Check, Flag, Folder, Plus, Repeat, Sun, Tag } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { LabelChip, LabelChips } from "@/components/ui/label-chip";
import { Menu, MenuContent, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PriorityFlag } from "@/components/ui/priority-flag";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { cn } from "@/lib/cn";
import { addDays, formatDayHeading, formatDue, formatFullDate, formatShortDate, weekdayOf } from "@/lib/dates";
import { parseDateText } from "@/lib/quick-add";
import { describeRecurrence, ordinal, type Recurrence } from "@/lib/recurrence";
import { MAX_LABEL_NAME_LENGTH, cleanLabelName, type LabelSummary } from "@/lib/labels";
import type { PhaseSummary } from "@/lib/phases";
import type { SectionSummary } from "@/lib/sections";
import { MAX_ASSIGNEES, priorityLabel, statusProgress, type Priority } from "@/lib/task-fields";
import type { StatusSummary } from "@/server/tasks/queries";
import { AssigneeAvatars } from "./assignee-avatars";

/** The pill that opens a picker. Quiet: tinted fill and a hairline border, never a second primary button. */
const pillClass =
  "touch-target inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border border-line bg-neutral-tint px-3 text-[13px] text-fg transition-colors hover:border-line-strong data-[popup-open]:border-line-strong";

export type Person = { uuid: string; name: string };

export function StatusPicker({
  statuses,
  value,
  onChange,
}: {
  statuses: StatusSummary[];
  value: string;
  onChange: (statusUuid: string) => void;
}) {
  const current = statuses.find((s) => s.uuid === value);
  return (
    <Menu>
      <MenuTrigger className={pillClass} aria-label={`Status: ${current?.name ?? "none"}`}>
        {current && <StatusGlyph category={current.category} progress={statusProgress(statuses, current.uuid)} size={14} />}
        {current?.name ?? "Status"}
      </MenuTrigger>
      <MenuContent>
        <MenuLabel>Status</MenuLabel>
        <MenuRadioGroup value={value} onValueChange={onChange}>
          {statuses.map((status) => (
            <MenuRadioItem key={status.uuid} value={status.uuid}>
              <StatusGlyph category={status.category} progress={statusProgress(statuses, status.uuid)} size={14} />
              {status.name}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

const priorityOrder: Priority[] = ["urgent", "high", "medium", "low", "none"];

export function PriorityPicker({ value, onChange }: { value: Priority; onChange: (priority: Priority) => void }) {
  return (
    <Menu>
      <MenuTrigger className={pillClass} aria-label={`Priority: ${priorityLabel[value]}`}>
        <PriorityFlag priority={value} variant="full" />
        {value === "none" ? "Priority" : priorityLabel[value]}
      </MenuTrigger>
      <MenuContent>
        <MenuLabel>Priority</MenuLabel>
        <MenuRadioGroup value={value} onValueChange={onChange}>
          {priorityOrder.map((priority) => (
            <MenuRadioItem key={priority} value={priority}>
              <PriorityFlag priority={priority} variant="full" />
              {priorityLabel[priority]}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

/**
 * Who the task is assigned to: any number of people, all equal. The pill shows their avatars (one name when there is
 * one person); the popover finds people by name and ticks them on or off, one change at a time.
 */
export function AssigneePicker({
  people,
  value,
  onToggle,
}: {
  /** The active members of the Workspace. */
  people: Person[];
  value: Person[];
  onToggle: (person: Person, assigned: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const selected = new Set(value.map((p) => p.uuid));
  const typed = query.trim().toLowerCase();
  const matches = people.filter((p) => p.name.toLowerCase().includes(typed));
  const full = value.length >= MAX_ASSIGNEES;

  return (
    <Popover onOpenChange={(open) => !open && setQuery("")}>
      <PopoverTrigger className={pillClass} aria-label={value.length > 0 ? `Assignees: ${value.map((p) => p.name).join(", ")}` : "Assignees: unassigned"}>
        <AssigneeAvatars people={value} size={18} />
        <span className="truncate">{value.length === 0 ? "Assignee" : value.length === 1 ? value[0].name : `${value.length} people`}</span>
      </PopoverTrigger>
      <PopoverContent className="w-64">
        <div className="px-1 pb-1.5">
          <input
            value={query}
            maxLength={80}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || matches.length !== 1) return;
              event.preventDefault();
              const only = matches[0];
              if (selected.has(only.uuid) || !full) onToggle(only, !selected.has(only.uuid));
            }}
            placeholder="Find a person"
            aria-label="Find a person"
            className="h-9 w-full rounded-control border border-line-strong bg-transparent px-2.5 text-[13px] text-fg outline-none placeholder:text-fg-3 focus:border-accent"
          />
        </div>
        <div role="group" aria-label="Assignees" className="max-h-56 overflow-y-auto">
          {matches.map((person) => {
            const on = selected.has(person.uuid);
            return (
              <button
                key={person.uuid}
                type="button"
                role="checkbox"
                aria-checked={on}
                disabled={!on && full}
                onClick={() => onToggle(person, !on)}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-fg-2 hover:bg-hover hover:text-fg disabled:opacity-50 disabled:hover:bg-transparent"
              >
                <Avatar name={person.name} id={person.uuid} size={18} />
                <span className="min-w-0 truncate">{person.name}</span>
                {on && <Check size={14} strokeWidth={2} className="ml-auto flex-none text-accent" aria-hidden="true" />}
              </button>
            );
          })}
          {matches.length === 0 && <p className="m-0 px-2.5 py-1.5 text-[13px] text-fg-3">Nobody by that name</p>}
        </div>
        {full && <p className="m-0 px-2.5 pt-1.5 text-xs text-fg-3">A task can have at most {MAX_ASSIGNEES} people.</p>}
      </PopoverContent>
    </Popover>
  );
}

const toneText = { overdue: "text-danger-text", today: "text-warning-text", neutral: "text-fg" } as const;

/** "Next week": the next Monday, or the one after when that is already tomorrow (so it never repeats "Tomorrow"). */
export function nextWeek(today: string) {
  const untilMonday = ((8 - weekdayOf(today)) % 7) || 7;
  return addDays(today, untilMonday === 1 ? 8 : untilMonday);
}

export function DuePicker({ value, today, onChange }: { value: string | null; today: string; onChange: (date: string | null) => void }) {
  const [open, setOpen] = useState(false);
  // A date typed in words ("fri", "in 2 weeks", "Dec 10"), read the same way as in quick-add.
  const [typed, setTyped] = useState("");
  const typedRef = useRef<HTMLInputElement>(null);
  const due = value ? formatDue(value, today) : null;
  const typedDate = typed.trim() ? parseDateText(typed, today) : null;
  const choose = (date: string | null) => {
    onChange(date);
    setOpen(false);
  };
  // With a keyboard, typing a date is the fastest way, so the field gets the focus; on touch screens it would only pop up the keyboard.
  useEffect(() => {
    if (open && window.matchMedia("(pointer: fine)").matches) requestAnimationFrame(() => typedRef.current?.focus());
  }, [open]);
  const quick = [
    { label: "Today", date: today },
    { label: "Tomorrow", date: addDays(today, 1) },
    { label: "Next week", date: nextWeek(today) },
  ];
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setTyped("");
      }}
    >
      <PopoverTrigger className={cn(pillClass, due && toneText[due.tone])} aria-label={`Due date: ${value ? formatFullDate(value) : "none"}`} title={value ? formatFullDate(value) : undefined}>
        <Calendar size={14} strokeWidth={1.75} aria-hidden="true" />
        {due?.label ?? "Due date"}
      </PopoverTrigger>
      <PopoverContent className="w-64">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (typedDate) choose(typedDate);
          }}
          className="px-1 pb-2 pt-1"
        >
          <input
            ref={typedRef}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            aria-label="Type a due date"
            placeholder={`Type a date, like fri or ${formatShortDate(addDays(today, 9))}`}
            className="h-9 w-full rounded-control border border-line-strong bg-transparent px-2 text-sm text-fg outline-none placeholder:text-fg-3 focus:border-accent"
          />
          {typed.trim() && (
            <p role="status" className="mt-1.5 text-xs text-fg-3">
              {typedDate ? (
                <>
                  <span className="text-fg">{formatDayHeading(typedDate, today)}{typedDate.slice(0, 4) !== today.slice(0, 4) && `, ${typedDate.slice(0, 4)}`}</span> · press Enter
                </>
              ) : (
                "Not a date PTM can read"
              )}
            </p>
          )}
        </form>
        <div className="flex flex-col border-t border-line pt-1">
          {quick.map((option) => (
            <button
              key={option.label}
              type="button"
              onClick={() => choose(option.date)}
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-fg-2 hover:bg-hover hover:text-fg"
            >
              {option.label}
              {value === option.date && <Check size={14} strokeWidth={2} className="ml-auto text-accent" aria-hidden="true" />}
            </button>
          ))}
        </div>
        <div className="mt-1.5 border-t border-line px-1 pt-2.5">
          <label className="flex flex-col gap-1 text-xs text-fg-3">
            Pick a date
            <input
              type="date"
              value={value ?? ""}
              onChange={(event) => onChange(event.target.value || null)}
              className="h-9 rounded-control border border-line-strong bg-transparent px-2 text-sm text-fg outline-none focus:border-accent"
            />
          </label>
          {value && (
            <button
              type="button"
              onClick={() => choose(null)}
              className="mt-2 mb-1 text-[13px] text-fg-2 underline-offset-2 hover:text-fg hover:underline"
            >
              Clear date
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * The labels of a task: a pill showing them, and a popover to search the Workspace's labels, tick or untick them,
 * or make a new one from what was typed. `onCreate` returns the new label (or null when it could not be made).
 */
export function LabelPicker({
  labels,
  value,
  onChange,
  onCreate,
}: {
  /** Every label of the Workspace. */
  labels: LabelSummary[];
  value: LabelSummary[];
  onChange: (labels: LabelSummary[]) => void;
  onCreate: (name: string) => Promise<LabelSummary | null>;
}) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const typed = cleanLabelName(query);
  const matches = labels.filter((l) => l.name.toLowerCase().includes(typed.toLowerCase()));
  const exact = labels.find((l) => l.name.toLowerCase() === typed.toLowerCase());
  const selected = new Set(value.map((l) => l.uuid));

  function toggle(label: LabelSummary) {
    onChange(selected.has(label.uuid) ? value.filter((l) => l.uuid !== label.uuid) : [...value, label]);
  }

  async function create() {
    if (!typed || creating) return;
    setCreating(true);
    const label = await onCreate(typed);
    setCreating(false);
    if (!label) return;
    setQuery("");
    if (!selected.has(label.uuid)) onChange([...value, label]);
  }

  return (
    <Popover onOpenChange={(open) => !open && setQuery("")}>
      <PopoverTrigger
        className={pillClass}
        aria-label={value.length > 0 ? `Labels: ${value.map((l) => l.name).join(", ")}` : "Labels: none"}
      >
        <Tag size={14} strokeWidth={1.75} aria-hidden="true" className="flex-none" />
        {value.length === 0 ? "Labels" : <LabelChips labels={value} max={2} />}
      </PopoverTrigger>
      <PopoverContent className="w-64">
        <div className="px-1 pb-1.5">
          <input
            value={query}
            maxLength={MAX_LABEL_NAME_LENGTH}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              if (exact) toggle(exact);
              else void create();
            }}
            placeholder="Find or create a label"
            aria-label="Find or create a label"
            className="h-9 w-full rounded-control border border-line-strong bg-transparent px-2.5 text-[13px] text-fg outline-none placeholder:text-fg-3 focus:border-accent"
          />
        </div>
        <div role="group" aria-label="Labels" className="max-h-56 overflow-y-auto">
          {matches.map((label) => (
            <button
              key={label.uuid}
              type="button"
              role="checkbox"
              aria-checked={selected.has(label.uuid)}
              onClick={() => toggle(label)}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-fg-2 hover:bg-hover hover:text-fg"
            >
              <LabelChip label={label} className="max-w-[11rem]" />
              {selected.has(label.uuid) && <Check size={14} strokeWidth={2} className="ml-auto flex-none text-accent" aria-hidden="true" />}
            </button>
          ))}
          {labels.length === 0 && !typed && <p className="px-2.5 py-2 text-[13px] text-fg-3">No labels yet. Type a name to make one.</p>}
          {labels.length > 0 && matches.length === 0 && typed && !exact && <p className="px-2.5 py-1.5 text-[13px] text-fg-3">No label matches.</p>}
        </div>
        {typed && !exact && (
          <button
            type="button"
            onClick={() => void create()}
            disabled={creating}
            className="mt-1 flex w-full items-center gap-2 rounded-lg border-t border-line px-2.5 pt-2.5 pb-1.5 text-left text-[13px] text-fg hover:text-accent-text disabled:opacity-60"
          >
            <Plus size={14} strokeWidth={1.75} aria-hidden="true" className="flex-none" />
            <span className="truncate">Create “{typed}”</span>
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}

const NO_SECTION_VALUE = "no-section";

/** The section of a top-level task: a pill that opens a list of the project's sections (plus "No section"). */
export function SectionPicker({
  sections,
  value,
  onChange,
}: {
  sections: SectionSummary[];
  value: string | null;
  onChange: (sectionUuid: string | null) => void;
}) {
  const current = sections.find((s) => s.uuid === value);
  return (
    <Menu>
      <MenuTrigger className={pillClass} aria-label={`Section: ${current?.name ?? "none"}`}>
        <Folder size={14} strokeWidth={1.75} aria-hidden="true" className="flex-none" />
        <span className="truncate">{current?.name ?? "Section"}</span>
      </MenuTrigger>
      <MenuContent>
        <MenuLabel>Section</MenuLabel>
        <MenuRadioGroup value={value ?? NO_SECTION_VALUE} onValueChange={(next) => onChange(next === NO_SECTION_VALUE ? null : next)}>
          <MenuRadioItem value={NO_SECTION_VALUE}>No section</MenuRadioItem>
          {sections.map((section) => (
            <MenuRadioItem key={section.uuid} value={section.uuid}>
              <span className="truncate">{section.name}</span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

const NO_PHASE_VALUE = "no-phase";

/** The phase of a top-level task: a pill that opens a list of the project's phases (plus "No phase"). */
export function PhasePicker({
  phases,
  value,
  onChange,
}: {
  phases: PhaseSummary[];
  value: string | null;
  onChange: (phaseUuid: string | null) => void;
}) {
  const current = phases.find((p) => p.uuid === value);
  return (
    <Menu>
      <MenuTrigger className={pillClass} aria-label={`Phase: ${current?.name ?? "none"}`}>
        <Flag size={14} strokeWidth={1.75} aria-hidden="true" className="flex-none" />
        <span className="truncate">{current?.name ?? "Phase"}</span>
      </MenuTrigger>
      <MenuContent>
        <MenuLabel>Phase</MenuLabel>
        <MenuRadioGroup value={value ?? NO_PHASE_VALUE} onValueChange={(next) => onChange(next === NO_PHASE_VALUE ? null : next)}>
          <MenuRadioItem value={NO_PHASE_VALUE}>No phase</MenuRadioItem>
          {phases.map((phase) => (
            <MenuRadioItem key={phase.uuid} value={phase.uuid}>
              <span className="truncate">{phase.name}</span>
              {phase.completed && <span className="ml-auto flex-none pl-2 text-xs text-fg-3">Completed</span>}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}

/** Puts the task on, or takes it off, the member's private My Day list for today. Looks pressed while it is on the list. */
export function MyDayPill({ planned, onChange }: { planned: boolean; onChange: (planned: boolean) => void }) {
  return (
    <button
      type="button"
      className={cn(pillClass, planned && "text-accent")}
      aria-pressed={planned}
      aria-label={planned ? "Remove from My Day" : "Add to My Day"}
      onClick={() => onChange(!planned)}
    >
      <Sun size={14} strokeWidth={1.75} aria-hidden="true" className="flex-none" />
      <span className="truncate">My Day</span>
    </button>
  );
}

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayOfMonth = (date: string) => Number(date.slice(8, 10));

/**
 * How the task repeats: a pill that opens presets (daily, weekdays, weekly, monthly, yearly), a custom form, and the
 * choice between counting from the due date or from the day it is completed. Picking one without a due date makes the
 * caller set a due date (today). The rule is applied through `onChange`; null stops the repetition.
 */
export function RepeatPicker({
  value,
  due,
  today,
  onChange,
}: {
  value: Recurrence | null;
  due: string | null;
  today: string;
  onChange: (rule: Recurrence | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(false);
  const base = due ?? today;
  const from = value?.from ?? "due";
  const rule = (extra: Partial<Recurrence> & Pick<Recurrence, "freq">): Recurrence => ({ interval: 1, from, done: 0, ...extra });
  const presets: Array<{ label: string; rule: Recurrence }> = [
    { label: "Every day", rule: rule({ freq: "day" }) },
    { label: "Every weekday", rule: rule({ freq: "week", weekdays: [1, 2, 3, 4, 5] }) },
    { label: `Every week on ${WEEKDAY_NAMES[weekdayOf(base)]}`, rule: rule({ freq: "week", weekdays: [weekdayOf(base)] }) },
    { label: `Every month on the ${ordinal(dayOfMonth(base))}`, rule: rule({ freq: "month", monthDay: dayOfMonth(base) }) },
    { label: "Every year", rule: rule({ freq: "year" }) },
  ];
  const same = (a: Recurrence | null, b: Recurrence) => !!a && JSON.stringify({ ...a, done: 0 }) === JSON.stringify({ ...b, done: 0 });
  const choose = (next: Recurrence | null) => {
    onChange(next);
    setOpen(false);
    setCustom(false);
  };
  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setCustom(false); }}>
      <PopoverTrigger className={cn(pillClass, value && "text-accent")} aria-label={`Repeat: ${value ? describeRecurrence(value, due) : "does not repeat"}`}>
        <Repeat size={14} strokeWidth={1.75} aria-hidden="true" className="flex-none" />
        <span className="truncate">{value ? describeRecurrence(value, due) : "Repeat"}</span>
      </PopoverTrigger>
      <PopoverContent className="w-72">
        {custom ? (
          <CustomRepeat initial={value} base={base} from={from} onCancel={() => setCustom(false)} onSave={choose} />
        ) : (
          <>
            <div className="flex flex-col">
              {presets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => choose(preset.rule)}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-fg-2 hover:bg-hover hover:text-fg"
                >
                  {preset.label}
                  {same(value, preset.rule) && <Check size={14} strokeWidth={2} className="ml-auto text-accent" aria-hidden="true" />}
                </button>
              ))}
              <button type="button" onClick={() => setCustom(true)} className="rounded-lg px-2.5 py-1.5 text-left text-[13px] text-fg-2 hover:bg-hover hover:text-fg">
                Custom…
              </button>
            </div>
            {value && (
              <div className="mt-1.5 border-t border-line px-1 pt-2">
                <label className="flex items-start gap-2 px-1.5 text-[13px] text-fg-2">
                  <input
                    type="checkbox"
                    checked={value.from === "completion"}
                    onChange={(event) => onChange({ ...value, from: event.target.checked ? "completion" : "due" })}
                    className="mt-0.5 accent-[var(--color-accent)]"
                  />
                  <span>
                    Count from the day it is completed
                    <span className="block text-xs text-fg-3">Otherwise it keeps its schedule.</span>
                  </span>
                </label>
                <button type="button" onClick={() => choose(null)} className="mt-2 mb-1 px-1.5 text-[13px] text-fg-2 underline-offset-2 hover:text-fg hover:underline">
                  Stop repeating
                </button>
              </div>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

function CustomRepeat({ initial, base, from, onCancel, onSave }: { initial: Recurrence | null; base: string; from: Recurrence["from"]; onCancel: () => void; onSave: (rule: Recurrence) => void }) {
  const [interval, setInterval] = useState(String(initial?.interval ?? 1));
  const [freq, setFreq] = useState<Recurrence["freq"]>(initial?.freq ?? "week");
  const [weekdays, setWeekdays] = useState<number[]>(initial?.weekdays?.length ? initial.weekdays : [weekdayOf(base)]);
  const [until, setUntil] = useState(initial?.until ?? "");
  const [count, setCount] = useState(initial?.count ? String(initial.count) : "");
  const n = Math.max(1, Math.min(365, Math.floor(Number(interval)) || 1));
  const field = "h-9 rounded-control border border-line-strong bg-transparent px-2 text-sm text-fg outline-none focus:border-accent";
  return (
    <form
      className="flex flex-col gap-3 px-1 pb-1 pt-1"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({
          freq,
          interval: n,
          from,
          done: 0,
          ...(freq === "week" ? { weekdays } : {}),
          ...(freq === "month" ? { monthDay: dayOfMonth(base) } : {}),
          until: until || null,
          count: count ? Math.max(1, Math.min(1000, Math.floor(Number(count)) || 1)) : null,
        });
      }}
    >
      <div className="flex items-center gap-2 text-[13px] text-fg-2">
        Every
        <input aria-label="Repeat every" type="number" min={1} max={365} value={interval} onChange={(e) => setInterval(e.target.value)} className={cn(field, "w-16")} />
        <select aria-label="Unit" value={freq} onChange={(e) => setFreq(e.target.value as Recurrence["freq"])} className={cn(field, "flex-1")}>
          <option value="day">{n === 1 ? "day" : "days"}</option>
          <option value="week">{n === 1 ? "week" : "weeks"}</option>
          <option value="month">{n === 1 ? "month" : "months"}</option>
          <option value="year">{n === 1 ? "year" : "years"}</option>
        </select>
      </div>
      {freq === "week" && (
        <div role="group" aria-label="On these days" className="flex gap-1">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={weekdays.includes(d)}
              onClick={() => setWeekdays((cur) => (cur.includes(d) ? (cur.length > 1 ? cur.filter((x) => x !== d) : cur) : [...cur, d]))}
              className={cn("h-8 flex-1 rounded-control border text-xs", weekdays.includes(d) ? "border-accent bg-accent-tint text-fg" : "border-line-strong text-fg-3 hover:bg-hover")}
            >
              {WEEKDAY_NAMES[d].slice(0, 2)}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2 text-xs text-fg-3">
        <label className="flex flex-1 flex-col gap-1">
          Ends on
          <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className={field} />
        </label>
        <label className="flex w-20 flex-col gap-1">
          Or after
          <input type="number" min={1} max={1000} placeholder="times" value={count} onChange={(e) => setCount(e.target.value)} className={field} />
        </label>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>Back</Button>
        <Button type="submit" variant="primary">Save</Button>
      </div>
    </form>
  );
}

/** "Dec 12, 9:00 AM" in the browser's own time zone (so it differs between server and browser: callers suppress the hydration warning). */
function momentLabel(iso: string) {
  return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** A date and time as the value of a `datetime-local` input (local time, to the minute). */
function localInputValue(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * The member's own reminder on this task: at 9:00 on the due date, at 9:00 the day before, or at a moment they pick.
 * Only they see it. The date-based ones follow the due date when it changes. `onSet` and `onClear` do the saving;
 * `onSet` returns an error text to show, or null.
 */
export function ReminderPicker({
  value,
  hasDue,
  onSet,
  onClear,
}: {
  value: { kind: "at_due" | "day_before" | "custom"; remindAt: string; fired: boolean } | null;
  hasDue: boolean;
  onSet: (input: { kind: "at_due" | "day_before" } | { kind: "custom"; at: string }) => Promise<string | null>;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState<string | null>(null);
  const run = async (input: Parameters<typeof onSet>[0]) => {
    const message = await onSet(input);
    setError(message);
    if (!message) setOpen(false);
  };
  const item = "flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-fg-2 hover:bg-hover hover:text-fg disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent";
  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next) { setError(null); setCustom(""); } }}>
      <PopoverTrigger className={cn(pillClass, value && !value.fired && "text-accent")} aria-label={value ? `Reminder: ${value.fired ? "sent" : momentLabel(value.remindAt)}` : "Reminder: none"}>
        <Bell size={14} strokeWidth={1.75} aria-hidden="true" className="flex-none" />
        <span className="truncate" suppressHydrationWarning>
          {value ? (value.fired ? "Reminded" : momentLabel(value.remindAt)) : "Remind me"}
        </span>
      </PopoverTrigger>
      <PopoverContent className="w-64">
        <div className="flex flex-col">
          <button type="button" disabled={!hasDue} onClick={() => run({ kind: "at_due" })} className={item}>
            On the due date, 9:00
            {value?.kind === "at_due" && <Check size={14} strokeWidth={2} className="ml-auto text-accent" aria-hidden="true" />}
          </button>
          <button type="button" disabled={!hasDue} onClick={() => run({ kind: "day_before" })} className={item}>
            The day before, 9:00
            {value?.kind === "day_before" && <Check size={14} strokeWidth={2} className="ml-auto text-accent" aria-hidden="true" />}
          </button>
          {!hasDue && <p className="m-0 px-2.5 pb-1 text-xs text-fg-3">Set a due date to remind relative to it.</p>}
        </div>
        <form
          className="mt-1.5 border-t border-line px-1 pt-2.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (custom) void run({ kind: "custom", at: new Date(custom).toISOString() });
          }}
        >
          <label className="flex flex-col gap-1 text-xs text-fg-3">
            Pick a date and time
            <input
              type="datetime-local"
              value={custom}
              min={localInputValue(new Date())}
              onChange={(event) => setCustom(event.target.value)}
              className="h-9 rounded-control border border-line-strong bg-transparent px-2 text-sm text-fg outline-none focus:border-accent"
            />
          </label>
          <Button type="submit" variant="secondary" className="mt-2" disabled={!custom}>
            Remind me then
          </Button>
        </form>
        <p role="status" className="min-h-4 px-1 pt-1.5 text-xs text-danger-text">{error}</p>
        {value && (
          <button type="button" onClick={() => { onClear(); setOpen(false); }} className="mb-1 mt-1 px-1.5 text-[13px] text-fg-2 underline-offset-2 hover:text-fg hover:underline">
            Remove reminder
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
