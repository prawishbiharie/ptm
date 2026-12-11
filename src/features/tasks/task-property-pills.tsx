"use client";

import { useEffect, useRef, useState } from "react";
import { Calendar, Check, Folder, Plus, Sun, Tag } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { LabelChip, LabelChips } from "@/components/ui/label-chip";
import { Menu, MenuContent, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PriorityFlag } from "@/components/ui/priority-flag";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { cn } from "@/lib/cn";
import { addDays, formatDayHeading, formatDue, formatShortDate, weekdayOf } from "@/lib/dates";
import { parseDateText } from "@/lib/quick-add";
import { MAX_LABEL_NAME_LENGTH, cleanLabelName, type LabelSummary } from "@/lib/labels";
import type { SectionSummary } from "@/lib/sections";
import { MAX_ASSIGNEES, priorityLabel, type Priority } from "@/lib/task-fields";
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
        {current && <StatusGlyph category={current.category} size={14} />}
        {current?.name ?? "Status"}
      </MenuTrigger>
      <MenuContent>
        <MenuLabel>Status</MenuLabel>
        <MenuRadioGroup value={value} onValueChange={onChange}>
          {statuses.map((status) => (
            <MenuRadioItem key={status.uuid} value={status.uuid}>
              <StatusGlyph category={status.category} size={14} />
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
function nextWeek(today: string) {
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
      <PopoverTrigger className={cn(pillClass, due && toneText[due.tone])} aria-label={`Due date: ${due?.label ?? "none"}`}>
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
