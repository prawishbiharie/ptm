import { addDays, weekdayOf } from "@/lib/dates";

/** The Calendar shows a whole month as a grid of weeks, or one week. Weeks start on Monday. */
export const calendarViews = ["month", "week"] as const;
export type CalendarView = (typeof calendarViews)[number];

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const FULL_WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** A valid calendar day ("YYYY-MM-DD") or null. Rejects things like 2026-02-31. */
export function parseDay(value: string | undefined): string | null {
  if (!value || !DAY_PATTERN.test(value)) return null;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? value : null;
}

/** The Monday on or before `day`. */
export function startOfWeek(day: string) {
  return addDays(day, -((weekdayOf(day) + 6) % 7));
}

export function startOfMonth(day: string) {
  return `${day.slice(0, 7)}-01`;
}

function endOfMonth(day: string) {
  const [y, m] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** The same day in the month `delta` months away, or that month's last day when it is shorter. */
export function addMonths(day: string, delta: number) {
  const [y, m, d] = day.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + delta, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
}

/** Every day the view shows, in order: whole weeks that cover the month, or the seven days of the week. */
export function visibleDays(view: CalendarView, anchor: string): string[] {
  const from = startOfWeek(view === "month" ? startOfMonth(anchor) : anchor);
  const to = view === "month" ? addDays(startOfWeek(endOfMonth(anchor)), 6) : addDays(from, 6);
  const days: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

/** Where the previous or next page of the view starts. */
export function shiftAnchor(view: CalendarView, anchor: string, direction: -1 | 1) {
  return view === "month" ? addMonths(anchor, direction) : addDays(anchor, 7 * direction);
}

/** "December 2026" for a month; "Dec 7 – 13, 2026" or "Nov 30 – Dec 6, 2026" for a week. */
export function formatCalendarTitle(view: CalendarView, anchor: string) {
  const [y, m] = anchor.split("-").map(Number);
  if (view === "month") return `${MONTH_NAMES[m - 1]} ${y}`;
  const from = startOfWeek(anchor);
  const to = addDays(from, 6);
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  if (fy !== ty) return `${SHORT_MONTHS[fm - 1]} ${fd}, ${fy} – ${SHORT_MONTHS[tm - 1]} ${td}, ${ty}`;
  return fm === tm ? `${SHORT_MONTHS[fm - 1]} ${fd} – ${td}, ${ty}` : `${SHORT_MONTHS[fm - 1]} ${fd} – ${SHORT_MONTHS[tm - 1]} ${td}, ${ty}`;
}

/** Where the Calendar lives for a view, a day and a scope; the defaults stay out of the address. */
export function calendarHref({ view, date, all, task }: { view: CalendarView; date: string | null; all: boolean; task?: string }) {
  const query = new URLSearchParams();
  if (view !== "month") query.set("view", view);
  if (date) query.set("date", date);
  if (all) query.set("who", "all");
  if (task) query.set("task", task);
  const text = query.toString();
  return text ? `/calendar?${text}` : "/calendar";
}
