/**
 * The search box language: plain words plus `key:value` filters, such as `login assignee:me is:open due:overdue`.
 * Values with spaces are quoted: `label:"big bug"`. Anything that is not a known filter stays a plain word, so a
 * title containing "note:" is still found. Pure, so the page can show what was understood.
 */

export const FILTER_KEYS = ["assignee", "project", "label", "priority", "due", "is"] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

export type SearchFilter = { key: FilterKey; value: string };
export type ParsedQuery = { words: string[]; filters: SearchFilter[] };

const TOKEN = /([A-Za-z]+):("[^"]*"|\S+)|"([^"]*)"|\S+/g;

export function parseSearchQuery(input: string): ParsedQuery {
  const words: string[] = [];
  const filters: SearchFilter[] = [];
  for (const match of input.slice(0, 300).matchAll(TOKEN)) {
    const [whole, key, rawValue, quoted] = match;
    const lower = key?.toLowerCase();
    if (lower && (FILTER_KEYS as readonly string[]).includes(lower)) {
      const value = rawValue.replace(/^"|"$/g, "").trim();
      if (value) {
        filters.push({ key: lower as FilterKey, value });
        continue;
      }
    }
    const word = (quoted ?? whole).trim();
    if (word) words.push(word);
  }
  return { words, filters: filters.slice(0, 8) };
}

/** A Postgres `to_tsquery('simple', …)` string: every word must match, the words as prefixes ("deplo" finds "deploy"). Null when no word has a letter or digit. */
export function toTsQuery(words: string[]): string | null {
  const terms = words
    .flatMap((w) => w.match(/[\p{L}\p{N}]+/gu) ?? [])
    .slice(0, 10)
    .map((t) => `${t.slice(0, 50)}:*`);
  return terms.length > 0 ? terms.join(" & ") : null;
}

/** Filters shown in the hint list under the search box. */
export const FILTER_HINTS: Array<{ example: string; meaning: string }> = [
  { example: "assignee:me", meaning: "Assigned to you (or a name, or none)" },
  { example: "project:WEB", meaning: "In a project, by key or name" },
  { example: "label:bug", meaning: "Has the label" },
  { example: "priority:p1", meaning: "p1 to p4, or none" },
  { example: "due:overdue", meaning: "overdue, today, week, none, or a date" },
  { example: "is:open", meaning: "open, done, canceled or closed" },
];
