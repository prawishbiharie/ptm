/** A section of a project as the UI sees it (public id only). Sections group a project's tasks; a task is in at most one. */
export type SectionSummary = { uuid: string; name: string };

/** The longest section name, in characters. */
export const MAX_SECTION_NAME_LENGTH = 80;

/** Trims a section name and collapses runs of spaces. */
export function cleanSectionName(name: string) {
  return name.trim().replace(/\s+/g, " ");
}

/** Stands for "no section" as a group key in the List. */
export const NO_SECTION = "no-section";
