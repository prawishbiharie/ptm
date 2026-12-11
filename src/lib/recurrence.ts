import { z } from "zod";
import { addDays, daysBetween, weekdayOf } from "@/lib/dates";

/**
 * How a repeating task repeats. Dates are calendar days ("YYYY-MM-DD"), never times, so nothing here depends on a time zone.
 * `from` says what the next date counts from: the schedule itself ("due": a weekly report is always due Monday) or the
 * day the task was completed ("completion": water the plants 3 days after the last time).
 */
export const recurrenceSchema = z.object({
  freq: z.enum(["day", "week", "month", "year"]),
  /** Every N days, weeks, months or years. */
  interval: z.number().int().min(1).max(365),
  /** For weeks: which days (0 is Sunday). Empty or missing means the due date's own weekday. */
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  /** For months: the day of the month (1 to 31; shorter months use their last day), or -1 for the last day. Missing means the due date's own day. */
  monthDay: z.number().int().min(-1).max(31).optional(),
  from: z.enum(["due", "completion"]),
  /** Stop after this day. */
  until: z.iso.date().nullable().optional(),
  /** Stop after this many times in all. */
  count: z.number().int().min(1).max(1000).nullable().optional(),
  /** How many times it has been completed so far. */
  done: z.number().int().min(0).default(0),
});
export type Recurrence = z.infer<typeof recurrenceSchema>;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parts(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
}

const pad = (n: number) => String(n).padStart(2, "0");
const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
function make(year: number, month: number, day: number) {
  return `${year}-${pad(month)}-${pad(Math.min(day, daysInMonth(year, month)))}`;
}
/** Monday of the week a date is in, as a day number, so weeks can be counted. */
function weekIndex(date: string) {
  const mondayOffset = (weekdayOf(date) + 6) % 7;
  return Math.floor(daysBetween("2000-01-03", addDays(date, -mondayOffset)) / 7);
}

/**
 * The next due date after a repeating task is completed, or null when the repetition has ended (past `until`, or
 * `count` reached). `due` is the date it was due, `today` the day it is completed. With `from: "due"` the schedule is
 * kept (a task completed late skips to the next date after today; one completed early moves on from its due date);
 * with `from: "completion"` the count starts from today.
 */
export function nextDue(rule: Recurrence, due: string, today: string): string | null {
  if (rule.count && rule.done + 1 >= rule.count) return null;
  const fromCompletion = rule.from === "completion";
  const anchor = fromCompletion ? today : due;
  const base = fromCompletion || due < today ? today : due;
  let next: string | null = null;

  if (rule.freq === "day" || (rule.freq === "week" && !(rule.weekdays?.length))) {
    const step = rule.freq === "day" ? rule.interval : rule.interval * 7;
    const gap = daysBetween(anchor, base);
    const jumps = Math.max(1, Math.floor(gap / step) + 1);
    next = addDays(anchor, jumps * step);
  } else if (rule.freq === "week") {
    const allowed = new Set(rule.weekdays);
    const anchorWeek = weekIndex(anchor);
    for (let i = 1; i <= 7 * rule.interval + 14; i++) {
      const candidate = addDays(base, i);
      if (allowed.has(weekdayOf(candidate)) && (weekIndex(candidate) - anchorWeek) % rule.interval === 0) {
        next = candidate;
        break;
      }
    }
  } else if (rule.freq === "month") {
    const a = parts(anchor);
    const wanted = rule.monthDay ?? a.day;
    for (let k = 0; k < 1200; k++) {
      const index = a.year * 12 + (a.month - 1) + k * rule.interval;
      const year = Math.floor(index / 12);
      const month = (index % 12) + 1;
      const candidate = make(year, month, wanted === -1 ? 31 : wanted);
      if (candidate > base) {
        next = candidate;
        break;
      }
    }
  } else {
    const a = parts(anchor);
    for (let k = 0; k < 200; k++) {
      const candidate = make(a.year + k * rule.interval, a.month, a.day);
      if (candidate > base) {
        next = candidate;
        break;
      }
    }
  }
  if (!next || (rule.until && next > rule.until)) return null;
  return next;
}

export function ordinal(n: number) {
  const tail = n % 100;
  if (tail >= 11 && tail <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** The rule in words: "Every week on Mon, Wed", "Every 2 months on the 15th", "Every 3 days after completion". */
export function describeRecurrence(rule: Recurrence, due?: string | null): string {
  const unit = { day: "day", week: "week", month: "month", year: "year" }[rule.freq];
  let text = rule.interval === 1 ? `Every ${unit}` : `Every ${rule.interval} ${unit}s`;
  if (rule.freq === "week" && rule.weekdays?.length) {
    const days = [...new Set(rule.weekdays)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    const weekdays = days.length === 5 && !days.includes(0) && !days.includes(6);
    text = weekdays && rule.interval === 1 ? "Every weekday" : `${text} on ${days.map((d) => WEEKDAYS[d]).join(", ")}`;
  } else if (rule.freq === "week" && due) {
    text += ` on ${WEEKDAYS[weekdayOf(due)]}`;
  }
  if (rule.freq === "month") {
    if (rule.monthDay === -1) text += " on the last day";
    else if (rule.monthDay) text += ` on the ${ordinal(rule.monthDay)}`;
    else if (due) text += ` on the ${ordinal(parts(due).day)}`;
  }
  if (rule.from === "completion") text += " after completion";
  return text;
}
