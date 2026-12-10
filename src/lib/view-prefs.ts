import { z } from "zod";
import { daysBetween } from "@/lib/dates";
import { NO_LABEL } from "@/lib/labels";
import { NO_SECTION } from "@/lib/sections";
import { priorities, type Priority, type StatusCategory } from "@/lib/task-fields";

/** How the List groups its tasks. The Board always has one column per status. */
export const groupings = ["status", "section", "assignee", "priority", "none"] as const;
export type Grouping = (typeof groupings)[number];

export const groupingLabel: Record<Grouping, string> = {
  status: "Status",
  section: "Section",
  assignee: "Assignee",
  priority: "Priority",
  none: "No grouping",
};

/** Due-date buckets a filter can pick. "week" means the next 7 days, after today. */
export const dueBuckets = ["overdue", "today", "week", "later", "none"] as const;
export type DueBucket = (typeof dueBuckets)[number];

export const dueBucketLabel: Record<DueBucket, string> = {
  overdue: "Overdue",
  today: "Today",
  week: "Next 7 days",
  later: "Later",
  none: "No date",
};

/** Stands for "no assignee" inside the assignee filter. */
export const UNASSIGNED = "none";

/** Which of a project's views opens by default. */
export const views = ["list", "board"] as const;
export type View = (typeof views)[number];

const id = z.string().min(1).max(64);

/**
 * What one member chose for one project's views: what to show, how to group the List, and a few
 * display switches. Stored as JSON in `project_user_state.view_prefs`; anything missing or
 * unreadable falls back to the defaults, so old or hand-edited data never breaks the page.
 */
export const viewPrefsSchema = z.object({
  /** The view this member used last in the project; opens when the address names none. */
  view: z.enum(views),
  group: z.enum(groupings),
  /** Member ids, or `UNASSIGNED`. Empty means no assignee filter. */
  assignees: z.array(id).max(200),
  statuses: z.array(id).max(50),
  priorities: z.array(z.enum(priorities)).max(priorities.length),
  /** Label ids, or `NO_LABEL`. Empty means no label filter. */
  labels: z.array(id).max(100),
  /** Section ids of the project, or `NO_SECTION`. Empty means no section filter. */
  sections: z.array(id).max(100),
  due: z.array(z.enum(dueBuckets)).max(dueBuckets.length),
  /** When off, Done and Canceled tasks are left out of both views. */
  showClosed: z.boolean(),
  /** When on, subtasks start expanded under their parent in the List. */
  expandSubtasks: z.boolean(),
});

export type ViewPrefs = z.infer<typeof viewPrefsSchema>;

export const defaultViewPrefs: ViewPrefs = {
  view: "list",
  group: "status",
  assignees: [],
  statuses: [],
  priorities: [],
  labels: [],
  sections: [],
  due: [],
  showClosed: true,
  expandSubtasks: false,
};

/** Reads stored preferences key by key, so one bad value does not throw away the rest. */
export function parseViewPrefs(raw: unknown): ViewPrefs {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const result = { ...defaultViewPrefs };
  for (const key of Object.keys(defaultViewPrefs) as Array<keyof ViewPrefs>) {
    const parsed = viewPrefsSchema.shape[key].safeParse(source[key]);
    if (parsed.success) (result as Record<string, unknown>)[key] = parsed.data;
  }
  return result;
}

/** Every filter off; spread into an update to clear them all. */
export const clearedFilters = { assignees: [], statuses: [], priorities: [], labels: [], sections: [], due: [] } satisfies Partial<ViewPrefs>;

/** How many filters are on: one per picked value. */
export function filterCount(prefs: ViewPrefs) {
  return prefs.assignees.length + prefs.statuses.length + prefs.priorities.length + prefs.labels.length + prefs.sections.length + prefs.due.length;
}

export function dueBucketOf(dueDate: string | null, today: string): DueBucket {
  if (!dueDate) return "none";
  const diff = daysBetween(today, dueDate);
  if (diff < 0) return "overdue";
  if (diff === 0) return "today";
  return diff <= 7 ? "week" : "later";
}

type Filterable = {
  assignees: { uuid: string }[];
  statusUuid: string;
  priority: Priority;
  labels: { uuid: string }[];
  sectionUuid: string | null;
  dueDate: string | null;
};

/**
 * Keeps the tasks that pass every filter (within one filter any picked value matches) and, when
 * closed tasks are hidden, drops Done and Canceled ones. `categoryOf` maps status ids to categories.
 */
export function visibleTasks<T extends Filterable>(
  tasks: T[],
  prefs: ViewPrefs,
  today: string,
  categoryOf: Map<string, StatusCategory>,
): T[] {
  const noFilters = filterCount(prefs) === 0;
  if (noFilters && prefs.showClosed) return tasks;
  return tasks.filter((t) => {
    if (!prefs.showClosed && isClosed(categoryOf.get(t.statusUuid))) return false;
    if (prefs.assignees.length > 0) {
      const mine = t.assignees.length === 0 ? [UNASSIGNED] : t.assignees.map((a) => a.uuid);
      if (!prefs.assignees.some((id) => mine.includes(id))) return false;
    }
    if (prefs.statuses.length > 0 && !prefs.statuses.includes(t.statusUuid)) return false;
    if (prefs.priorities.length > 0 && !prefs.priorities.includes(t.priority)) return false;
    if (prefs.labels.length > 0) {
      const mine = t.labels.length === 0 ? [NO_LABEL] : t.labels.map((l) => l.uuid);
      if (!prefs.labels.some((id) => mine.includes(id))) return false;
    }
    if (prefs.sections.length > 0 && !prefs.sections.includes(t.sectionUuid ?? NO_SECTION)) return false;
    if (prefs.due.length > 0) {
      // A finished task is never overdue, whatever its date.
      const bucket = dueBucketOf(t.dueDate, today);
      if (!prefs.due.includes(bucket) || (bucket === "overdue" && isClosed(categoryOf.get(t.statusUuid)))) return false;
    }
    return true;
  });
}

export function isClosed(category: StatusCategory | undefined) {
  return category === "done" || category === "canceled";
}

/** Adds or removes `value` from a list, keeping the order stable. */
export function toggled<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** Highest priority first, "No priority" last: the order groups and filter options are listed in. */
export const priorityOrder: Priority[] = ["urgent", "high", "medium", "low", "none"];
