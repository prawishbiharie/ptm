/** The longest project name, in characters. */
export const MAX_PROJECT_NAME_LENGTH = 80;

/** The longest status name, in characters. */
export const MAX_STATUS_NAME_LENGTH = 40;

/** What a result of a project-settings change looks like: done, or a sentence to show the person. */
export type SettingsResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };
