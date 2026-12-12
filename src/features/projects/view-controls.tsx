"use client";

import Link from "next/link";
import { Check, Columns3, List, ListFilter, Rows3, SlidersHorizontal, X } from "lucide-react";
import { Menu, MenuContent, MenuLabel, MenuCheckboxItem, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { Avatar } from "@/components/ui/avatar";
import { PriorityFlag } from "@/components/ui/priority-flag";
import { LabelChip } from "@/components/ui/label-chip";
import { cn } from "@/lib/cn";
import { NO_LABEL, type LabelSummary } from "@/lib/labels";
import { NO_PHASE, type PhaseSummary } from "@/lib/phases";
import { NO_SECTION, type SectionSummary } from "@/lib/sections";
import { priorityLabel, statusProgress, type StatusCategory } from "@/lib/task-fields";
import {
  UNASSIGNED,
  clearedFilters,
  dueBucketLabel,
  dueBuckets,
  filterCount,
  groupingLabel,
  groupings,
  priorityOrder,
  sortLabel,
  sorts,
  toggled,
  type View,
} from "@/lib/view-prefs";
import { useViewPrefs } from "./view-prefs";

export type ControlStatus = { uuid: string; name: string; category: StatusCategory };
export type ControlPerson = { id: string; name: string };

const triggerClass =
  "inline-flex h-8 items-center gap-1.5 rounded-control px-2.5 text-[13px] text-fg-2 transition-colors hover:bg-hover hover:text-fg data-[popup-open]:bg-hover data-[popup-open]:text-fg";

/** The List and Board tabs. Choosing one also remembers it for this member and project. */
export function ViewTabs({ projectUuid, view }: { projectUuid: string; view: View }) {
  const { update } = useViewPrefs();
  const tabs: Array<{ id: View; label: string; icon: React.ReactNode }> = [
    { id: "list", label: "List", icon: <List size={16} strokeWidth={1.75} aria-hidden="true" /> },
    { id: "board", label: "Board", icon: <Columns3 size={16} strokeWidth={1.75} aria-hidden="true" /> },
  ];
  return (
    <nav aria-label="Views" className="flex gap-5">
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          href={`/projects/${projectUuid}?view=${tab.id}`}
          scroll={false}
          aria-current={view === tab.id ? "page" : undefined}
          onClick={() => update({ view: tab.id })}
          className={cn(
            "-mb-px flex h-[42px] items-center gap-1.5 border-b-2 text-sm transition-colors",
            view === tab.id ? "border-accent font-medium text-fg" : "border-transparent text-fg-2 hover:text-fg",
          )}
        >
          {tab.icon}
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

/** A toggle in the Filter panel: on or off, and the panel stays open so several can be set in a row. */
function FilterChip({ on, onToggle, children }: { on: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className={cn(
        "touch-target inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border px-2.5 text-[13px] transition-colors",
        on ? "border-accent bg-accent-tint text-accent-text" : "border-line text-fg-2 hover:border-line-strong hover:bg-hover hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

/** One filter in the Filter panel: its name (with how many choices are on) and its choices side by side. */
function FilterSection({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="border-b border-line px-3 py-2.5 last:border-b-0">
      <h3 className="m-0 mb-1.5 flex items-center gap-1.5 text-xs font-medium text-fg-3">
        {title}
        {count > 0 && <span className="rounded-full bg-accent-tint px-1.5 text-accent-text">{count}</span>}
      </h3>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </section>
  );
}

export function ViewControls({
  view,
  people,
  statuses,
  labels,
  sections,
  phases,
}: {
  view: "list" | "board";
  people: ControlPerson[];
  statuses: ControlStatus[];
  labels: LabelSummary[];
  sections: SectionSummary[];
  phases: PhaseSummary[];
}) {
  const { prefs, update } = useViewPrefs();
  const count = filterCount(prefs);

  return (
    <div className="flex items-center gap-0.5 pb-1">
      <Popover>
        <PopoverTrigger className={triggerClass} aria-label={count > 0 ? `Filter, ${count} active` : "Filter"}>
          <ListFilter size={15} strokeWidth={1.75} aria-hidden="true" />
          <span className="@max-[600px]:hidden">Filter</span>
          {count > 0 && <span className="rounded-full bg-accent-tint px-1.5 text-xs text-accent-text">{count}</span>}
        </PopoverTrigger>
        <PopoverContent align="end" className="max-h-[min(85vh,var(--available-height,85vh))] w-[22rem] max-w-[calc(100vw-1.5rem)] overflow-y-auto p-0">
          {/* Every filter is in view at once and the panel stays open, so setting several takes one click each. */}
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-inherit px-3 py-2">
            <span className="text-[13px] font-medium text-fg">Filter</span>
            <button
              type="button"
              onClick={() => update(clearedFilters)}
              disabled={count === 0}
              className="touch-target inline-flex items-center gap-1 rounded-control px-1.5 py-0.5 text-xs text-fg-2 hover:bg-hover hover:text-fg disabled:pointer-events-none disabled:opacity-40"
            >
              <X size={12} strokeWidth={1.75} aria-hidden="true" />
              Clear all
            </button>
          </div>
          <FilterSection title="Assignee" count={prefs.assignees.length}>
            <FilterChip on={prefs.assignees.includes(UNASSIGNED)} onToggle={() => update({ assignees: toggled(prefs.assignees, UNASSIGNED) })}>
              Unassigned
            </FilterChip>
            {people.map((person) => (
              <FilterChip key={person.id} on={prefs.assignees.includes(person.id)} onToggle={() => update({ assignees: toggled(prefs.assignees, person.id) })}>
                <span aria-hidden="true" className="inline-flex">
                  <Avatar name={person.name} id={person.id} size={16} />
                </span>
                <span className="truncate">{person.name}</span>
              </FilterChip>
            ))}
          </FilterSection>
          <FilterSection title="Status" count={prefs.statuses.length}>
            {statuses.map((status) => (
              <FilterChip key={status.uuid} on={prefs.statuses.includes(status.uuid)} onToggle={() => update({ statuses: toggled(prefs.statuses, status.uuid) })}>
                <StatusGlyph category={status.category} progress={statusProgress(statuses, status.uuid)} size={14} />
                <span className="truncate">{status.name}</span>
              </FilterChip>
            ))}
          </FilterSection>
          <FilterSection title="Priority" count={prefs.priorities.length}>
            {priorityOrder.map((priority) => (
              <FilterChip key={priority} on={prefs.priorities.includes(priority)} onToggle={() => update({ priorities: toggled(prefs.priorities, priority) })}>
                <span aria-hidden="true" className="inline-flex w-3.5">
                  <PriorityFlag priority={priority} variant="full" />
                </span>
                {priorityLabel[priority]}
              </FilterChip>
            ))}
          </FilterSection>
          <FilterSection title="Due date" count={prefs.due.length}>
            {dueBuckets.map((bucket) => (
              <FilterChip key={bucket} on={prefs.due.includes(bucket)} onToggle={() => update({ due: toggled(prefs.due, bucket) })}>
                {dueBucketLabel[bucket]}
              </FilterChip>
            ))}
          </FilterSection>
          {sections.length > 0 && (
            <FilterSection title="Section" count={prefs.sections.length}>
              <FilterChip on={prefs.sections.includes(NO_SECTION)} onToggle={() => update({ sections: toggled(prefs.sections, NO_SECTION) })}>
                No section
              </FilterChip>
              {sections.map((section) => (
                <FilterChip key={section.uuid} on={prefs.sections.includes(section.uuid)} onToggle={() => update({ sections: toggled(prefs.sections, section.uuid) })}>
                  <span className="truncate">{section.name}</span>
                </FilterChip>
              ))}
            </FilterSection>
          )}
          {phases.length > 0 && (
            <FilterSection title="Phase" count={prefs.phases.length}>
              <FilterChip on={prefs.phases.includes(NO_PHASE)} onToggle={() => update({ phases: toggled(prefs.phases, NO_PHASE) })}>
                No phase
              </FilterChip>
              {phases.map((phase) => (
                <FilterChip key={phase.uuid} on={prefs.phases.includes(phase.uuid)} onToggle={() => update({ phases: toggled(prefs.phases, phase.uuid) })}>
                  <span className="truncate">{phase.name}</span>
                </FilterChip>
              ))}
            </FilterSection>
          )}
          {labels.length > 0 && (
            <FilterSection title="Label" count={prefs.labels.length}>
              <FilterChip on={prefs.labels.includes(NO_LABEL)} onToggle={() => update({ labels: toggled(prefs.labels, NO_LABEL) })}>
                No label
              </FilterChip>
              {labels.map((label) => (
                <FilterChip key={label.uuid} on={prefs.labels.includes(label.uuid)} onToggle={() => update({ labels: toggled(prefs.labels, label.uuid) })}>
                  <LabelChip label={label} className="max-w-[10rem]" />
                </FilterChip>
              ))}
            </FilterSection>
          )}
        </PopoverContent>
      </Popover>

      {view === "list" && (
        <Menu>
          <MenuTrigger className={triggerClass} aria-label={`Group by: ${groupingLabel[prefs.group]}`}>
            <Rows3 size={15} strokeWidth={1.75} aria-hidden="true" />
            <span className="@max-[600px]:hidden">Group by</span>
            {prefs.group !== "status" && <span className="text-fg-3 @max-[600px]:hidden">{groupingLabel[prefs.group]}</span>}
          </MenuTrigger>
          <MenuContent align="end">
            <MenuLabel>Group by</MenuLabel>
            <MenuRadioGroup value={prefs.group} onValueChange={(group) => update({ group })}>
              {/* "Phase" is offered once the project has a phase (or while it is the saved choice). */}
              {groupings.filter((g) => g !== "phase" || phases.length > 0 || prefs.group === "phase").map((grouping) => (
                <MenuRadioItem key={grouping} value={grouping}>
                  {groupingLabel[grouping]}
                </MenuRadioItem>
              ))}
            </MenuRadioGroup>
          </MenuContent>
        </Menu>
      )}

      <Menu>
        <MenuTrigger className={triggerClass} aria-label="Display">
          <SlidersHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />
          <span className="@max-[600px]:hidden">Display</span>
        </MenuTrigger>
        <MenuContent align="end">
          <MenuLabel>Display</MenuLabel>
          <MenuCheckboxItem checked={prefs.showClosed} onCheckedChange={(showClosed) => update({ showClosed })}>
            Show Done and Canceled
          </MenuCheckboxItem>
          {view === "list" && (
            <MenuCheckboxItem checked={prefs.expandSubtasks} onCheckedChange={(expandSubtasks) => update({ expandSubtasks })}>
              Expand subtasks
            </MenuCheckboxItem>
          )}
          <MenuSeparator />
          <MenuLabel>Sort by</MenuLabel>
          <MenuRadioGroup value={prefs.sort} onValueChange={(sort) => update({ sort })}>
            {sorts.map((sort) => (
              <MenuRadioItem key={sort} value={sort}>
                {sortLabel[sort]}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuContent>
      </Menu>
    </div>
  );
}

/** The filters that are on, as removable chips under the view tabs, with a way to clear them all. */
export function ActiveFilters({
  people,
  statuses,
  labels,
  sections,
  phases,
}: {
  people: ControlPerson[];
  statuses: ControlStatus[];
  labels: LabelSummary[];
  sections: SectionSummary[];
  phases: PhaseSummary[];
}) {
  const { prefs, update } = useViewPrefs();
  if (filterCount(prefs) === 0) return null;

  const chips: Array<{ key: string; label: string; remove: () => void }> = [
    ...prefs.assignees.map((id) => ({
      key: `assignee:${id}`,
      label: `Assignee: ${id === UNASSIGNED ? "Unassigned" : (people.find((p) => p.id === id)?.name ?? "Former member")}`,
      remove: () => update({ assignees: prefs.assignees.filter((v) => v !== id) }),
    })),
    ...prefs.statuses.map((id) => ({
      key: `status:${id}`,
      label: `Status: ${statuses.find((s) => s.uuid === id)?.name ?? "Removed status"}`,
      remove: () => update({ statuses: prefs.statuses.filter((v) => v !== id) }),
    })),
    ...prefs.priorities.map((priority) => ({
      key: `priority:${priority}`,
      label: `Priority: ${priorityLabel[priority]}`,
      remove: () => update({ priorities: prefs.priorities.filter((v) => v !== priority) }),
    })),
    ...prefs.sections.map((id) => ({
      key: `section:${id}`,
      label: `Section: ${id === NO_SECTION ? "None" : (sections.find((s) => s.uuid === id)?.name ?? "Removed section")}`,
      remove: () => update({ sections: prefs.sections.filter((v) => v !== id) }),
    })),
    ...prefs.phases.map((id) => ({
      key: `phase:${id}`,
      label: `Phase: ${id === NO_PHASE ? "None" : (phases.find((p) => p.uuid === id)?.name ?? "Removed phase")}`,
      remove: () => update({ phases: prefs.phases.filter((v) => v !== id) }),
    })),
    ...prefs.labels.map((id) => ({
      key: `label:${id}`,
      label: `Label: ${id === NO_LABEL ? "None" : (labels.find((l) => l.uuid === id)?.name ?? "Removed label")}`,
      remove: () => update({ labels: prefs.labels.filter((v) => v !== id) }),
    })),
    ...prefs.due.map((bucket) => ({
      key: `due:${bucket}`,
      label: `Due: ${dueBucketLabel[bucket]}`,
      remove: () => update({ due: prefs.due.filter((v) => v !== bucket) }),
    })),
  ];

  return (
    <div className="flex flex-wrap items-center gap-1.5 pb-3 pt-1" role="group" aria-label="Active filters">
      {chips.map((chip) => (
        <span key={chip.key} className="inline-flex h-6 items-center gap-1 rounded-full bg-neutral-tint pl-2.5 pr-1 text-xs text-fg-2">
          {chip.label}
          <button
            type="button"
            aria-label={`Remove filter ${chip.label}`}
            onClick={chip.remove}
            className="inline-flex size-4 items-center justify-center rounded-full text-fg-3 hover:bg-hover hover:text-fg"
          >
            <X size={12} strokeWidth={2} aria-hidden="true" />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={() => update(clearedFilters)}
        className={cn("h-6 rounded-full px-2 text-xs text-fg-3 hover:text-fg")}
      >
        Clear
      </button>
    </div>
  );
}

/** The red "N overdue" chip: a button that filters the project to its overdue tasks. */
export function OverdueChip({ count }: { count: number }) {
  const { prefs, update } = useViewPrefs();
  const active = prefs.due.length === 1 && prefs.due[0] === "overdue";
  return (
    <button
      type="button"
      aria-pressed={active}
      title={active ? "Showing overdue tasks" : "Show only overdue tasks"}
      onClick={() => update(active ? { due: [] } : { due: ["overdue"] })}
      className={cn(
        "inline-flex flex-none items-center gap-1 whitespace-nowrap rounded-full bg-danger-tint px-2.5 py-0.5 text-xs text-danger-text hover:opacity-80",
        active && "ring-1 ring-danger/50",
      )}
    >
      {active && <Check size={12} strokeWidth={2} aria-hidden="true" />}
      {count} overdue
    </button>
  );
}
