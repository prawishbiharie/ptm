/** The longest project name, in characters. */
export const MAX_PROJECT_NAME_LENGTH = 80;

/** The longest status name, in characters. */
export const MAX_STATUS_NAME_LENGTH = 40;

/** What a result of a project-settings change looks like: done, or a sentence to show the person. */
export type SettingsResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/** The longest project description, in characters (the database enforces the same limit). */
export const MAX_PROJECT_DESCRIPTION_LENGTH = 2000;

/** A description as stored: line breaks kept, space around it and runs of blank lines trimmed; null when nothing is left. */
export function tidyDescription(raw: string): string | null {
  const text = raw.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return text === "" ? null : text;
}
