export type DueTone = "overdue" | "today" | "neutral";

const MS_PER_DAY = 86_400_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Parses a calendar date ("YYYY-MM-DD") as a UTC day so day math ignores time zones and DST. */
function parseDay(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function daysBetween(from: string, to: string) {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / MS_PER_DAY);
}

/**
 * Label and tone for a due date, relative to `today` ("YYYY-MM-DD").
 * `today` is passed in so this stays pure; callers compute it at the display edge.
 * Overdue dates show the calendar date ("Dec 3") because a weekday would be ambiguous. A date in another year than
 * `today` carries its year ("Jan 5, 2027"), so a next-year date never reads as a past one.
 */
export function formatDue(date: string, today: string): { label: string; tone: DueTone } {
  const diff = daysBetween(today, date);
  const day = parseDay(date);
  const otherYear = day.getUTCFullYear() !== parseDay(today).getUTCFullYear();
  const short = `${MONTHS[day.getUTCMonth()]} ${day.getUTCDate()}${otherYear ? `, ${day.getUTCFullYear()}` : ""}`;

  if (diff === 0) return { label: "Today", tone: "today" };
  if (diff === 1) return { label: "Tomorrow", tone: "neutral" };
  if (diff === -1) return { label: "Yesterday", tone: "overdue" };
  if (diff < 0) return { label: short, tone: "overdue" };
  if (diff < 7) return { label: WEEKDAYS[day.getUTCDay()], tone: "neutral" };
  return { label: short, tone: "neutral" };
}

/** A calendar date in full, for a tooltip or screen reader: "Thursday, December 17, 2026". */
export function formatFullDate(date: string) {
  return new Intl.DateTimeFormat("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }).format(parseDay(date));
}

/** Adds days to a calendar date ("YYYY-MM-DD"), ignoring time zones and DST. */
export function addDays(date: string, days: number) {
  return new Date(parseDay(date).getTime() + days * MS_PER_DAY).toISOString().slice(0, 10);
}

/** A calendar date as "Dec 19" (no weekday, no year). */
export function formatShortDate(date: string) {
  const day = parseDay(date);
  return `${MONTHS[day.getUTCMonth()]} ${day.getUTCDate()}`;
}

/** Day of the week for a calendar date: 0 is Sunday. */
export function weekdayOf(date: string) {
  return parseDay(date).getUTCDay();
}

/** Today in the browser's local time zone as "YYYY-MM-DD". Call it on the client, at event time. */
export function localToday() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** A day as a list heading: "Today", "Tomorrow", otherwise "Wed, Dec 9". */
export function formatDayHeading(date: string, today: string) {
  const diff = daysBetween(today, date);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  const day = parseDay(date);
  return `${WEEKDAYS[day.getUTCDay()]}, ${MONTHS[day.getUTCMonth()]} ${day.getUTCDate()}`;
}

/** The cookie that tells the server which time zone the browser is in (see TimeZoneSync). */
export const TIME_ZONE_COOKIE = "ptm-tz";

/** True for an IANA time zone name this runtime knows ("Europe/Amsterdam"), in the shape the database accepts. */
export function isTimeZone(zone: string) {
  if (!/^[A-Za-z][A-Za-z0-9_+/-]{0,63}$/.test(zone)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/**
 * The calendar date ("YYYY-MM-DD") at `now` in an IANA time zone such as "Europe/Amsterdam".
 * A missing or unknown zone means UTC, so a first visit (before the browser has said which zone it is in) still works.
 */
export function todayIn(timeZone: string | undefined, now = new Date()) {
  const format = (zone: string | undefined) => {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    return `${get("year")}-${get("month")}-${get("day")}`;
  };
  try {
    return format(timeZone || "UTC");
  } catch {
    return format("UTC");
  }
}
