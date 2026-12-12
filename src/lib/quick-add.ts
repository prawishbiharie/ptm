import type { LabelColor } from "@/lib/labels";
import { addDays, weekdayOf } from "@/lib/dates";
import type { Recurrence } from "@/lib/recurrence";
import { MAX_ASSIGNEES, type Priority } from "@/lib/task-fields";

export type QuickAddProject = { uuid: string; name: string; key: string };
export type QuickAddPerson = { uuid: string; name: string };
export type QuickAddSection = { uuid: string; name: string; projectUuid: string };
export type QuickAddPhase = { uuid: string; name: string; projectUuid: string };
export type QuickAddLabel = { uuid: string; name: string; color: LabelColor };

export type QuickAddResult = {
  /** What is left of the text once recognized parts are taken out. */
  title: string;
  project: QuickAddProject | null;
  priority: Priority | null;
  /** Calendar day ("YYYY-MM-DD"). */
  dueDate: string | null;
  /** How the task repeats ("every week", "every 2 days", "every monday", "daily"), or null. Comes with a due date (today unless a weekday was named). */
  recurrence: Recurrence | null;
  /** The people named with `+person`, each at most once, in the order typed. */
  assignees: QuickAddPerson[];
  /** The Workspace labels named with `@label`, each at most once. */
  labels: QuickAddLabel[];
  /** The section named with `/section`, one of the sections of the task's project. */
  section: QuickAddSection | null;
  /** The phase named with `^phase`, one of the open phases of the task's project. */
  phase: QuickAddPhase | null;
  /** Words that look like `#project`, `+person`, `@label` or `/section` but name nothing known: they stay in the title, and the box says so. */
  unmatched: Array<{ kind: "project" | "person" | "label" | "section" | "phase"; name: string }>;
};

/** A lookup table without prototype keys, so a title word like "constructor" is never mistaken for a hit. */
const dict = <T,>(entries: Record<string, T>): Record<string, T> => Object.assign(Object.create(null) as Record<string, T>, entries);

const PRIORITY_BY_TOKEN = dict<Priority>({ p1: "urgent", p2: "high", p3: "medium", p4: "low" });

const WEEKDAY_WORDS: Record<string, number> = dict({
  sunday: 0, sun: 0,
  monday: 1, mon: 1,
  tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
});

const MONTH_WORDS: Record<string, number> = dict({
  january: 0, jan: 0, february: 1, feb: 1, march: 2, mar: 2, april: 3, apr: 3, may: 4, june: 5, jun: 5,
  july: 6, jul: 6, august: 7, aug: 7, september: 8, sep: 8, sept: 8, october: 9, oct: 9, november: 10, nov: 10, december: 11, dec: 11,
});

const NUMBER_WORDS: Record<string, number> = dict({
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
});

type Unit = "day" | "week" | "month" | "year" | "business";
const UNIT_WORDS: Record<string, Unit> = dict({
  d: "day", day: "day", days: "day",
  w: "week", wk: "week", wks: "week", week: "week", weeks: "week",
  month: "month", months: "month",
  y: "year", yr: "year", yrs: "year", year: "year", years: "year",
});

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

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM-DD" for a real calendar day, else null (so Feb 30 is refused instead of rolling over). */
function realDate(year: number, month: number, day: number) {
  if (year < 1900 || year > 2200) return null;
  const check = new Date(Date.UTC(year, month, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month || check.getUTCDate() !== day) return null;
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

const yearOf = (date: string) => Number(date.slice(0, 4));
const monthOf = (date: string) => Number(date.slice(5, 7)) - 1;
const dayOf = (date: string) => Number(date.slice(8, 10));
const lastDayOf = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

/** Moves a date by whole months; a day that does not exist in the target month ("Jan 31" + 1 month) lands on its last day. */
function addMonths(date: string, months: number) {
  const index = yearOf(date) * 12 + monthOf(date) + months;
  const year = Math.floor(index / 12);
  const month = index - year * 12;
  return realDate(year, month, Math.min(dayOf(date), lastDayOf(year, month)));
}

/** Moves a date forward by weekdays only, skipping Saturdays and Sundays. */
function addBusinessDays(date: string, count: number) {
  let current = date;
  for (let left = count; left > 0; ) {
    current = addDays(current, 1);
    const weekday = weekdayOf(current);
    if (weekday !== 0 && weekday !== 6) left--;
  }
  return current;
}

/** The Monday of the calendar week (Monday to Sunday) that holds the date. */
const mondayOf = (date: string) => addDays(date, -((weekdayOf(date) + 6) % 7));

/** The next date (strictly after today) that falls on the given weekday. */
function nextWeekday(today: string, weekday: number) {
  const ahead = (weekday - weekdayOf(today) + 7) % 7 || 7;
  return addDays(today, ahead);
}

/** The coming date on the given weekday, today included. */
function upcomingWeekday(today: string, weekday: number) {
  return addDays(today, (weekday - weekdayOf(today) + 7) % 7);
}

/** A "Dec 10" style date without a year: the coming one, so a month-day already past rolls to next year. */
function monthDay(today: string, month: number, day: number) {
  const year = yearOf(today);
  for (const y of [year, year + 1]) {
    const candidate = realDate(y, month, day);
    if (candidate && candidate >= today) return candidate;
  }
  return null;
}

/** "the 15th": the coming date with that day of the month, today included; months without that day are skipped. */
function dayOfMonth(today: string, day: number) {
  for (let ahead = 0; ahead <= 13; ahead++) {
    const month = addMonths(`${today.slice(0, 8)}01`, ahead);
    const candidate = month && realDate(yearOf(month), monthOf(month), day);
    if (candidate && candidate >= today) return candidate;
  }
  return null;
}

/** A number typed as digits (up to 3) or as a word up to twelve; "a" and "an" count as one. */
function readNumber(word: string | undefined) {
  if (!word) return null;
  if (/^\d{1,3}$/.test(word)) return Number(word);
  return NUMBER_WORDS[word] ?? null;
}

/** An ordinal day such as "10th", "1st", "22nd": 1 to 31, or null. */
function readOrdinal(word: string | undefined) {
  const match = /^(\d{1,2})(st|nd|rd|th)$/.exec(word ?? "");
  const day = match ? Number(match[1]) : 0;
  return day >= 1 && day <= 31 ? day : null;
}

/** A day written as "10" or "10th". */
function readDayNumber(word: string | undefined) {
  if (word && /^\d{1,2}$/.test(word)) {
    const day = Number(word);
    return day >= 1 && day <= 31 ? day : null;
  }
  return readOrdinal(word);
}

const readYear = (word: string | undefined) => (word && /^(19|20|21)\d{2}$/.test(word) ? Number(word) : null);

/** `today` moved by an amount of a unit; far-off or impossible results are refused. */
function shift(today: string, amount: number, unit: Unit) {
  if (amount < 1) return null;
  const date =
    unit === "day" ? addDays(today, amount)
    : unit === "week" ? addDays(today, amount * 7)
    : unit === "month" ? addMonths(today, amount)
    : unit === "year" ? addMonths(today, amount * 12)
    : addBusinessDays(today, amount);
  return date && date <= addDays(today, 3660) ? date : null;
}

type DateRead = { date: string; used: number };

/**
 * Reads a date phrase that starts at `at` in a list of lowercase words (punctuation already trimmed), or null.
 * `used` is how many words it takes. Understood: today, tomorrow, "day after tomorrow", weekdays (also short:
 * "fri"; "this fri" is the coming one, "next fri" the one in next week), "next week/month/year", "weekend",
 * "end of week/month/year" (also eow, eom, eoy), "in 2 weeks" (also "a week", "two weeks", "3 business days",
 * "2 weeks from now"), "Dec 10", "Dec 10th 2027", "10 Dec", "10th of December", "the 15th" and "2026-12-10".
 */
function readDate(w: string[], at: number, today: string): DateRead | null {
  const word = w[at];
  if (!word) return null;
  const hit = (date: string | null, used: number): DateRead | null => (date ? { date, used } : null);

  // "the" in front of a phrase ("the weekend", "the 15th") is part of it.
  if (word === "the") {
    const inner = readDate(w, at + 1, today);
    return inner && { date: inner.date, used: inner.used + 1 };
  }

  if (word === "today" || word === "tonight" || word === "eod") return hit(today, 1);
  if (word === "tomorrow" || word === "tmrw" || word === "tmr" || word === "tomorow") return hit(addDays(today, 1), 1);
  if (word === "yesterday") return hit(addDays(today, -1), 1);
  if (word === "day" && w[at + 1] === "after" && w[at + 2] === "tomorrow") return hit(addDays(today, 2), 3);

  if (word === "weekend") return hit(weekdayOf(today) === 0 ? today : upcomingWeekday(today, 6), 1);
  if (word === "eow") return hit(endOfWeek(today), 1);
  if (word === "eom") return hit(endOfMonth(today), 1);
  if (word === "eoy") return hit(`${yearOf(today)}-12-31`, 1);

  if (word === "end" && w[at + 1] === "of") {
    const skip = w[at + 2] === "the" ? 1 : 0;
    const unit = w[at + 2 + skip];
    const used = 3 + skip;
    if (unit === "week") return hit(endOfWeek(today), used);
    if (unit === "month") return hit(endOfMonth(today), used);
    if (unit === "year") return hit(`${yearOf(today)}-12-31`, used);
    if (unit === "day") return hit(today, used);
    return null;
  }

  if (word === "this" || word === "next") {
    const target = w[at + 1];
    const weekday = WEEKDAY_WORDS[target];
    if (weekday !== undefined) {
      return hit(word === "this" ? upcomingWeekday(today, weekday) : addDays(mondayOf(today), 7 + ((weekday + 6) % 7)), 2);
    }
    if (target === "weekend") {
      const saturday = weekdayOf(today) === 0 && word === "this" ? today : upcomingWeekday(today, 6);
      return hit(word === "this" ? saturday : addDays(addDays(mondayOf(today), 7), 5), 2);
    }
    if (word === "next" && target === "week") return hit(addDays(mondayOf(today), 7), 2);
    if (word === "next" && target === "month") return hit(addMonths(`${today.slice(0, 8)}01`, 1), 2);
    if (word === "next" && target === "year") return hit(`${yearOf(today) + 1}-01-01`, 2);
    if (word === "this" && target === "week") return hit(endOfWeek(today), 2);
    if (word === "this" && target === "month") return hit(endOfMonth(today), 2);
    return null;
  }

  const weekday = WEEKDAY_WORDS[word];
  if (weekday !== undefined) return hit(nextWeekday(today, weekday), 1);

  // "in 2 weeks", "in a week", "in 2w", "in 3 business days"
  if (word === "in") {
    const joined = /^(\d{1,3})([a-z]+)$/.exec(w[at + 1] ?? "");
    if (joined && UNIT_WORDS[joined[2]]) return hit(shift(today, Number(joined[1]), UNIT_WORDS[joined[2]]), 2);
    const amount = readNumber(w[at + 1]);
    if (amount !== null) {
      const business = (w[at + 2] === "business" || w[at + 2] === "working" || w[at + 2] === "work") && /^days?$/.test(w[at + 3] ?? "");
      if (business) return hit(shift(today, amount, "business"), 4);
      const unit = UNIT_WORDS[w[at + 2]];
      if (unit && w[at + 2].length > 1) return hit(shift(today, amount, unit), 3);
    }
    if (w[at + 1] === "a" && w[at + 2] === "fortnight") return hit(addDays(today, 14), 3);
    return null;
  }

  // "2 weeks from now", "a week from today", "3 days later"
  const lead = readNumber(word);
  if (lead !== null) {
    const unit = UNIT_WORDS[w[at + 1]];
    const tail = w[at + 2];
    if (unit && w[at + 1].length > 1 && (tail === "later" || ((tail === "from" || tail === "after") && (w[at + 3] === "now" || w[at + 3] === "today")))) {
      return hit(shift(today, lead, unit), tail === "later" ? 3 : 4);
    }
  }

  // Absolute dates.
  if (/^\d{4}-\d{2}-\d{2}$/.test(word)) return hit(realDate(Number(word.slice(0, 4)), Number(word.slice(5, 7)) - 1, Number(word.slice(8, 10))), 1);

  const month = MONTH_WORDS[word];
  if (month !== undefined) {
    // "dec 10", "dec 10th", "dec 10 2027"
    const day = readDayNumber(w[at + 1]);
    if (day === null) return null;
    const year = readYear(w[at + 2]);
    return year ? hit(realDate(year, month, day), 3) : hit(monthDay(today, month, day), 2);
  }

  const day = readDayNumber(word);
  if (day !== null) {
    // "10 dec", "10th of december", "10 dec 2027"
    const ofWord = w[at + 1] === "of" ? 1 : 0;
    const named = MONTH_WORDS[w[at + 1 + ofWord]];
    if (named !== undefined) {
      const year = readYear(w[at + 2 + ofWord]);
      return year ? hit(realDate(year, named, day), 3 + ofWord) : hit(monthDay(today, named, day), 2 + ofWord);
    }
    // "the 15th": a bare ordinal is the coming day of the month (a bare number stays plain text)
    if (readOrdinal(word) !== null) return hit(dayOfMonth(today, day), 1);
  }

  return null;
}

/** Friday of this week; from Saturday on, the Friday after. */
function endOfWeek(today: string) {
  return upcomingWeekday(today, 5);
}

function endOfMonth(today: string) {
  return realDate(yearOf(today), monthOf(today), lastDayOf(yearOf(today), monthOf(today)));
}

/** Records a word like "@urgent" that named nothing known (only words with a letter after the sign; "+1" or "#2" are plain text). */
function noteUnmatched(result: QuickAddResult, kind: QuickAddResult["unmatched"][number]["kind"], typed: string) {
  const name = typed.slice(1);
  if (!/^\p{L}/u.test(name) || result.unmatched.some((u) => u.kind === kind && u.name.toLowerCase() === name.toLowerCase())) return;
  result.unmatched.push({ kind, name });
}

/**
 * Reads a quick-add line like `Fix login bug #Web +Dana p2 tomorrow`.
 * Recognized: `#project` (name or key), `+person` (any number; `+me` is yourself), `p1` to `p4`, and dates (see `readDate`: tomorrow,
 * weekdays, "next week", "in 2 weeks", "end of month", "Dec 10", "10th of March", "2026-12-10"; "on", "by" or "due" in front is taken along). Anything not recognized stays in the
 * title as plain text; an ambiguous or unknown name is never guessed. Pure: `today` is passed in.
 * `/section` names a section of the task's project (the one named with `#project`, else `defaultProjectUuid`); only the first one that resolves is used.
 * `^phase` names an open phase of that same project, the way `/section` names a section.
 * `@label` names a Workspace label (any number; an unknown or ambiguous name stays in the title, a label is never made here). Times are not read; they stay in the title.
 */
const REPEAT_UNITS = dict<Recurrence["freq"]>({ day: "day", days: "day", week: "week", weeks: "week", month: "month", months: "month", year: "year", years: "year" });
const REPEAT_WORDS = dict<Recurrence["freq"]>({ daily: "day", weekly: "week", monthly: "month", yearly: "year" });

/** Reads "daily", "every day", "every weekday", "every 2 weeks" or "every monday" at word `i`; `used` is how many words it takes. */
function readRepeat(words: string[], i: number, today: string): { rule: Recurrence; used: number; date?: string } | null {
  const rule = (freq: Recurrence["freq"], extra: Partial<Recurrence> = {}): Recurrence => ({ freq, interval: 1, from: "due", done: 0, ...extra });
  const w = words[i];
  if (REPEAT_WORDS[w]) return { rule: rule(REPEAT_WORDS[w]), used: 1 };
  if (w !== "every") return null;
  const next = words[i + 1];
  if (!next) return null;
  if (next === "weekday") return { rule: rule("week", { weekdays: [1, 2, 3, 4, 5] }), used: 2 };
  if (REPEAT_UNITS[next] && !next.endsWith("s")) return { rule: rule(REPEAT_UNITS[next]), used: 2 };
  if (/^\d{1,3}$/.test(next) && REPEAT_UNITS[words[i + 2]] && Number(next) >= 1) return { rule: rule(REPEAT_UNITS[words[i + 2]], { interval: Number(next) }), used: 3 };
  if (next in WEEKDAY_WORDS) {
    const date = parseDateText(next, today);
    if (date) return { rule: rule("week", { weekdays: [weekdayOf(date)] }), used: 2, date };
  }
  return null;
}

export function parseQuickAdd(
  text: string,
  context: {
    projects: QuickAddProject[];
    people: QuickAddPerson[];
    labels?: QuickAddLabel[];
    sections?: QuickAddSection[];
    phases?: QuickAddPhase[];
    defaultProjectUuid?: string | null;
    /** The member typing; `+me` assigns to them. */
    meUuid?: string | null;
    today: string;
  },
): QuickAddResult {
  const result: QuickAddResult = { title: "", project: null, priority: null, dueDate: null, recurrence: null, assignees: [], labels: [], section: null, phase: null, unmatched: [] };
  const tokens = text.split(/\s+/).filter(Boolean);
  // Matching ignores case and punctuation at the end of a word ("Friday," or "+Dana."), but the title keeps the words as typed.
  const words = tokens.map((t) => t.toLowerCase().replace(/[.,;:!?)\]]+$/, ""));
  const kept: string[] = [];
  // Words like "/QA" can only be checked once the whole line is read, because `#project` may come after them.
  const slashed: Array<{ token: string; at: number }> = [];
  const careted: Array<{ token: string; at: number }> = [];

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const lower = words[i];
    const typed = token.replace(/[.,;:!?)\]]+$/, "");

    if (token.startsWith("#") && !result.project) {
      const project = resolveName(typed.slice(1), context.projects, (p) => [p.key]);
      if (project) {
        result.project = project;
        continue;
      }
      noteUnmatched(result, "project", typed);
    } else if (token.startsWith("+") && result.assignees.length < MAX_ASSIGNEES) {
      const me = lower === "+me" ? context.people.find((p) => p.uuid === context.meUuid) : undefined;
      const person = me ?? (lower === "+me" ? null : resolveName(typed.slice(1), context.people));
      if (person) {
        if (!result.assignees.some((p) => p.uuid === person.uuid)) result.assignees.push(person);
        continue;
      }
      if (lower !== "+me") noteUnmatched(result, "person", typed);
    } else if (token.startsWith("@")) {
      const label = resolveName(typed.slice(1), context.labels ?? []);
      if (label) {
        if (!result.labels.some((l) => l.uuid === label.uuid)) result.labels.push(label);
        continue;
      }
      noteUnmatched(result, "label", typed);
    } else if (PRIORITY_BY_TOKEN[lower] && !result.priority) {
      result.priority = PRIORITY_BY_TOKEN[lower];
      continue;
    } else if (!result.recurrence && readRepeat(words, i, context.today)) {
      const read = readRepeat(words, i, context.today)!;
      result.recurrence = read.rule;
      if (read.date && !result.dueDate) result.dueDate = read.date;
      i += read.used - 1;
      continue;
    } else if (!result.dueDate) {
      // "by Friday", "on Dec 10", "due tomorrow": the little word in front belongs to the date.
      const lead = lower === "on" || lower === "by" || lower === "due" || lower === "until" ? 1 : 0;
      const read = readDate(words, i + lead, context.today) ?? (lead ? null : readDate(words, i, context.today));
      if (read) {
        result.dueDate = read.date;
        i += lead + read.used - 1;
        continue;
      }
    }
    if (token.length > 1 && token.startsWith("/")) slashed.push({ token, at: kept.length });
    if (token.length > 1 && token.startsWith("^")) careted.push({ token, at: kept.length });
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
    noteUnmatched(result, "section", token.replace(/[.,;:!?)\]]+$/, ""));
  }

  // `^phase`, like `/section`, names one of the task's project; "^2.3.1" finds "Version 2.3.1" (the name without its first word also matches).
  const phasesOfProject = projectUuid ? (context.phases ?? []).filter((s) => s.projectUuid === projectUuid) : [];
  for (const { token, at } of careted) {
    const phase = resolveName(token.slice(1), phasesOfProject, (p) => [p.name.split(/\s+/).slice(1).join(" ")]);
    if (phase) {
      result.phase = phase;
      kept.splice(at, 1);
      break;
    }
    noteUnmatched(result, "phase", token.replace(/[.,;:!?)\]]+$/, ""));
  }

  if (result.recurrence) {
    // A repeating task needs a due date: today unless one was named. Monthly ones keep that day of the month.
    result.dueDate ??= context.today;
    if (result.recurrence.freq === "month") result.recurrence = { ...result.recurrence, monthDay: Number(result.dueDate.slice(8, 10)) };
  }

  // A date taken out of "Review report, Friday." leaves a dangling comma behind.
  result.title = kept.join(" ").replace(/[\s,;:]+$/, "");
  return result;
}

/**
 * Reads a whole text as one date ("fri", "in 2 weeks", "Dec 10", "2026-12-10"), the way quick-add reads dates, or
 * null when the text is not exactly a date. Used where a date is typed on its own (the due date picker).
 */
export function parseDateText(text: string, today: string): string | null {
  const words = text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => t.toLowerCase().replace(/[.,;:!?)\]]+$/, ""));
  if (words.length === 0) return null;
  const lead = words[0] === "on" || words[0] === "by" || words[0] === "due" || words[0] === "until" ? 1 : 0;
  const read = readDate(words, lead, today);
  return read && lead + read.used === words.length ? read.date : null;
}
