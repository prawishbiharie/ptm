import type { Tone } from "@/components/ui/tone";
import { addDays, weekdayOf } from "@/lib/dates";
import type { Priority } from "@/lib/task-fields";

export type QuickAddProject = { uuid: string; name: string; key: string };
export type QuickAddPerson = { uuid: string; name: string };
export type QuickAddSection = { uuid: string; name: string; projectUuid: string };
export type QuickAddLabel = { uuid: string; name: string; color: Tone };

export type QuickAddResult = {
  /** What is left of the text once recognized parts are taken out. */
  title: string;
  project: QuickAddProject | null;
  priority: Priority | null;
  /** Calendar day ("YYYY-MM-DD"). */
  dueDate: string | null;
  assignee: QuickAddPerson | null;
  /** The Workspace labels named with `@label`, each at most once. */
  labels: QuickAddLabel[];
  /** The section named with `/section`, one of the sections of the task's project. */
  section: QuickAddSection | null;
};

const PRIORITY_BY_TOKEN: Record<string, Priority> = { p1: "urgent", p2: "high", p3: "medium", p4: "low" };

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Lowercase letters and digits only, so "Web Site" and "web-site" both match `#website`. */
const squash = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** The one match for a name typed after a sigil: exact on the squashed name or key first, then a unique prefix. */
function resolveName<T extends { name: string }>(typed: string, items: T[], extraKeys: (item: T) => string[] = () => []): T | null {
  const wanted = squash(typed);
  if (!wanted) return null;
  const exact = items.filter((item) => [item.name, ...extraKeys(item)].some((k) => squash(k) === wanted));
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  const firstNames = items.filter((item) => squash(item.name.split(/\s+/)[0]) === wanted);
  if (firstNames.length === 1) return firstNames[0];
  const prefixed = items.filter((item) => squash(item.name).startsWith(wanted));
  return prefixed.length === 1 ? prefixed[0] : null;
}

/** The next date (strictly after today) that falls on the given weekday. */
function nextWeekday(today: string, weekday: number) {
  const ahead = (weekday - weekdayOf(today) + 7) % 7 || 7;
  return addDays(today, ahead);
}

/** A "Dec 10" style date: the coming one, so a month-day already past rolls to next year. */
function monthDay(today: string, month: number, day: number) {
  const year = Number(today.slice(0, 4));
  for (const y of [year, year + 1]) {
    const candidate = `${y}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const real = new Date(`${candidate}T00:00:00Z`);
    if (real.getUTCMonth() !== month || real.getUTCDate() !== day) return null;
    if (candidate >= today) return candidate;
  }
  return null;
}

/**
 * Reads a quick-add line like `Fix login bug #Web +Dana p2 tomorrow`.
 * Recognized: `#project` (name or key), `+person`, `p1` to `p4`, and dates (today, tomorrow,
 * a weekday name, "in 3 days", "Dec 10", "2026-12-10"). Anything not recognized stays in the
 * title as plain text; an ambiguous or unknown name is never guessed. Pure: `today` is passed in.
 * `/section` names a section of the task's project (the one named with `#project`, else `defaultProjectUuid`); only the first one that resolves is used.
 * `@label` names a Workspace label (any number; an unknown or ambiguous name stays in the title, a label is never made here). Times are not read yet.
 */
export function parseQuickAdd(
  text: string,
  context: { projects: QuickAddProject[]; people: QuickAddPerson[]; labels?: QuickAddLabel[]; sections?: QuickAddSection[]; defaultProjectUuid?: string | null; today: string },
): QuickAddResult {
  const result: QuickAddResult = { title: "", project: null, priority: null, dueDate: null, assignee: null, labels: [], section: null };
  const tokens = text.split(/\s+/).filter(Boolean);
  const kept: string[] = [];
  // Words like "/QA" can only be checked once the whole line is read, because `#project` may come after them.
  const slashed: Array<{ token: string; at: number }> = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const lower = token.toLowerCase();
    const next = tokens[i + 1]?.toLowerCase();

    if (token.startsWith("#") && !result.project) {
      const project = resolveName(token.slice(1), context.projects, (p) => [p.key]);
      if (project) {
        result.project = project;
        continue;
      }
    } else if (token.startsWith("+") && !result.assignee) {
      const person = resolveName(token.slice(1), context.people);
      if (person) {
        result.assignee = person;
        continue;
      }
    } else if (token.startsWith("@")) {
      const label = resolveName(token.slice(1), context.labels ?? []);
      if (label) {
        if (!result.labels.some((l) => l.uuid === label.uuid)) result.labels.push(label);
        continue;
      }
    } else if (PRIORITY_BY_TOKEN[lower] && !result.priority) {
      result.priority = PRIORITY_BY_TOKEN[lower];
      continue;
    } else if (!result.dueDate) {
      const weekday = WEEKDAYS.indexOf(lower);
      if (lower === "today") {
        result.dueDate = context.today;
        continue;
      }
      if (lower === "tomorrow") {
        result.dueDate = addDays(context.today, 1);
        continue;
      }
      if (weekday >= 0) {
        result.dueDate = nextWeekday(context.today, weekday);
        continue;
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(token) && !Number.isNaN(Date.parse(token))) {
        result.dueDate = token;
        continue;
      }
      if (lower === "in" && /^\d{1,3}$/.test(next ?? "") && /^days?$/.test(tokens[i + 2]?.toLowerCase() ?? "")) {
        result.dueDate = addDays(context.today, Number(next));
        i += 2;
        continue;
      }
      const month = MONTHS.findIndex((m) => lower.startsWith(m) && (lower.length === 3 || MONTH_NAMES.has(lower)));
      if (month >= 0 && /^\d{1,2}$/.test(next ?? "")) {
        const date = monthDay(context.today, month, Number(next));
        if (date) {
          result.dueDate = date;
          i += 1;
          continue;
        }
      }
    }
    if (token.length > 1 && token.startsWith("/")) slashed.push({ token, at: kept.length });
    kept.push(token);
  }

  const projectUuid = result.project?.uuid ?? context.defaultProjectUuid ?? null;
  const ofProject = projectUuid ? (context.sections ?? []).filter((s) => s.projectUuid === projectUuid) : [];
  for (const { token, at } of slashed) {
    const section = resolveName(token.slice(1), ofProject);
    if (section) {
      result.section = section;
      kept.splice(at, 1);
      break;
    }
  }

  result.title = kept.join(" ");
  return result;
}

const MONTH_NAMES = new Set([
  "january",
  "february",
  "march",
  "april",
  "june",
  "july",
  "august",
  "september",
  "sept",
  "october",
  "november",
  "december",
]);
