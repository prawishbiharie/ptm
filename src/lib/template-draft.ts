import { MAX_TEMPLATE_SUBTASKS, MAX_TEMPLATE_TASKS, type TemplateSnapshot } from "@/lib/project-template";
import { plainText, type RichText } from "@/lib/rich-text";
import type { Priority } from "@/lib/task-fields";

/**
 * The template editor's working copy. Unlike the stored snapshot (which points at statuses, sections and phases by position), every
 * item has a `key` and others point at it by key, so moving or deleting an item never leaves a task pointing at the wrong one.
 * `toSnapshot` and `fromSnapshot` convert; the positions are worked out only when saving.
 */
export type Category = TemplateSnapshot["statuses"][number]["category"];
export type DraftStatus = { key: string; name: string; category: Category; isDefault: boolean };
export type DraftSection = { key: string; name: string };
export type DraftPhase = { key: string; name: string; start: string; target: string };
export type DraftSub = {
  key: string;
  title: string;
  priority: Priority;
  statusKey: string;
  /** Comma-separated label names, as typed. */
  labels: string;
  /** Days after the start date, as typed ("" for none). */
  due: string;
  /** The stored description, kept as it is until the person edits the text (so formatting survives an untouched task). */
  description: unknown;
  descriptionText: string;
  descriptionEdited: boolean;
};
export type DraftTask = DraftSub & { sectionKey: string | null; phaseKey: string | null; subtasks: DraftSub[] };
export type Draft = { statuses: DraftStatus[]; sections: DraftSection[]; phases: DraftPhase[]; tasks: DraftTask[] };

let counter = 0;
export const newKey = () => `k${++counter}`;

const offsetOf = (text: string): number | null => {
  const n = Number.parseInt(text, 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 3650) : null;
};

const labelsOf = (text: string) => [...new Set(text.split(",").map((l) => l.trim()).filter(Boolean))].map((l) => l.slice(0, 60)).slice(0, 20);

/** A plain-text description as a document of paragraphs, or null when empty. */
function docFromText(text: string): RichText | null {
  if (text.trim() === "") return null;
  return { type: "doc", content: text.split("\n").map((line) => (line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" })) };
}

/** Plain text of a stored description with line breaks between paragraphs, for the editor's text box. */
function textOfDescription(description: unknown): string {
  if (!description || typeof description !== "object") return "";
  const doc = description as RichText;
  return (doc.content ?? []).map((block) => plainText({ type: "doc", content: [block] }, 100_000)).join("\n").trim();
}

function subFrom(s: TemplateSnapshot["tasks"][number]["subtasks"][number], statusKeys: string[]): DraftSub {
  return {
    key: newKey(),
    title: s.title,
    priority: s.priority,
    statusKey: statusKeys[s.statusIndex] ?? statusKeys[0],
    labels: s.labels.join(", "),
    due: s.dueOffset === null ? "" : String(s.dueOffset),
    description: s.description,
    descriptionText: textOfDescription(s.description),
    descriptionEdited: false,
  };
}

export function fromSnapshot(snapshot: TemplateSnapshot): Draft {
  const statuses = snapshot.statuses.map((s) => ({ key: newKey(), ...s }));
  const sections = snapshot.sections.map((name) => ({ key: newKey(), name }));
  const phases = snapshot.phases.map((p) => ({ key: newKey(), name: p.name, start: p.startOffset === null ? "" : String(p.startOffset), target: p.targetOffset === null ? "" : String(p.targetOffset) }));
  const statusKeys = statuses.map((s) => s.key);
  const tasks = snapshot.tasks.map((t) => ({
    ...subFrom(t, statusKeys),
    sectionKey: t.sectionIndex === null ? null : (sections[t.sectionIndex]?.key ?? null),
    phaseKey: t.phaseIndex === null ? null : (phases[t.phaseIndex]?.key ?? null),
    subtasks: t.subtasks.map((s) => subFrom(s, statusKeys)),
  }));
  return { statuses, sections, phases, tasks };
}

export function toSnapshot(draft: Draft): TemplateSnapshot {
  const statusIndex = (key: string) => Math.max(0, draft.statuses.findIndex((s) => s.key === key));
  const sub = (s: DraftSub) => ({
    title: s.title.trim() || "Untitled task",
    priority: s.priority,
    statusIndex: statusIndex(s.statusKey),
    labels: labelsOf(s.labels),
    dueOffset: offsetOf(s.due),
    description: s.descriptionEdited ? docFromText(s.descriptionText) : (s.description ?? null),
  });
  return {
    statuses: draft.statuses.map((s) => ({ name: s.name.trim(), category: s.category, isDefault: s.isDefault })),
    sections: draft.sections.map((s) => s.name.trim()),
    phases: draft.phases.map((p) => ({ name: p.name.trim(), startOffset: offsetOf(p.start), targetOffset: offsetOf(p.target) })),
    // A row still waiting for its title is not saved (an empty one would come back as "Untitled task").
    tasks: draft.tasks
      .map((t) => ({ ...t, subtasks: t.subtasks.filter((s) => s.title.trim() !== "") }))
      .filter((t) => t.title.trim() !== "" || t.subtasks.length > 0)
      .map((t) => ({
      ...sub(t),
      sectionIndex: t.sectionKey === null ? null : (draft.sections.findIndex((s) => s.key === t.sectionKey) >= 0 ? draft.sections.findIndex((s) => s.key === t.sectionKey) : null),
      phaseIndex: t.phaseKey === null ? null : (draft.phases.findIndex((p) => p.key === t.phaseKey) >= 0 ? draft.phases.findIndex((p) => p.key === t.phaseKey) : null),
      subtasks: t.subtasks.map(sub),
    })),
  };
}

/** The first problem with the names a person typed (empty names), before the snapshot's own rules are checked. */
export function draftProblem(draft: Draft): string | null {
  if (draft.statuses.some((s) => s.name.trim() === "")) return "A status has no name.";
  if (draft.sections.some((s) => s.name.trim() === "")) return "A section has no name.";
  if (draft.phases.some((p) => p.name.trim() === "")) return "A phase has no name.";
  return null;
}

export const emptySub = (statusKey: string): DraftSub => ({ key: newKey(), title: "", priority: "none", statusKey, labels: "", due: "", description: null, descriptionText: "", descriptionEdited: false });
export const emptyTask = (statusKey: string, sectionKey: string | null): DraftTask => ({ ...emptySub(statusKey), sectionKey, phaseKey: null, subtasks: [] });

/** The status new tasks start in: the default one. */
export const defaultStatusKey = (draft: Draft) => (draft.statuses.find((s) => s.isDefault) ?? draft.statuses[0]).key;

export const canAddTask = (draft: Draft) => draft.tasks.length < MAX_TEMPLATE_TASKS;
export const canAddSubtask = (task: DraftTask) => task.subtasks.length < MAX_TEMPLATE_SUBTASKS;

/** Moves the item at `index` one place up (-1) or down (1) in a list; returns the list unchanged at the ends. */
export function moved<T>(list: T[], index: number, step: -1 | 1): T[] {
  const to = index + step;
  if (to < 0 || to >= list.length) return list;
  const copy = [...list];
  [copy[index], copy[to]] = [copy[to], copy[index]];
  return copy;
}

/** Deleting a status sends its tasks to the default one (never leaving one pointing at nothing). */
export function withoutStatus(draft: Draft, key: string): Draft {
  const rest = draft.statuses.filter((s) => s.key !== key);
  if (rest.length === 0) return draft;
  const fallback = (rest.find((s) => s.isDefault) ?? rest[0]).key;
  const fix = <T extends DraftSub>(t: T): T => (t.statusKey === key ? { ...t, statusKey: fallback } : t);
  return { ...draft, statuses: rest, tasks: draft.tasks.map((t) => ({ ...fix(t), subtasks: t.subtasks.map(fix) })) };
}

export const withoutSection = (draft: Draft, key: string): Draft => ({
  ...draft,
  sections: draft.sections.filter((s) => s.key !== key),
  tasks: draft.tasks.map((t) => (t.sectionKey === key ? { ...t, sectionKey: null } : t)),
});

export const withoutPhase = (draft: Draft, key: string): Draft => ({
  ...draft,
  phases: draft.phases.filter((p) => p.key !== key),
  tasks: draft.tasks.map((t) => (t.phaseKey === key ? { ...t, phaseKey: null } : t)),
});
