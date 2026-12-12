import { z } from "zod";
import { priorities } from "@/lib/task-fields";

/** The most open tasks (and subtasks per task) a template keeps, and the most statuses and sections: guards, far above normal use. */
export const MAX_TEMPLATE_TASKS = 300;
export const MAX_TEMPLATE_SUBTASKS = 50;
export const MAX_TEMPLATES = 50;
export const MAX_TEMPLATE_PHASES = 30;
export const MAX_TEMPLATE_NAME_LENGTH = 80;
export const MAX_TEMPLATE_DESCRIPTION_LENGTH = 300;

const labelNames = z.array(z.string().max(60)).max(20);
const description = z.unknown().nullable();

const subtask = z.object({
  title: z.string().min(1).max(500),
  priority: z.enum(priorities),
  /** Position in `statuses`. */
  statusIndex: z.number().int().min(0),
  labels: labelNames,
  /** Days after the project's start date, or null for no due date. */
  dueOffset: z.number().int().min(0).max(3650).nullable(),
  description,
});

/**
 * What a template stores: the project's statuses and sections, and its open tasks with subtasks. Never people,
 * comments, activity or real dates (due dates are days after the start date) so a template stays valid forever.
 */
export const templateSnapshotSchema = z.object({
  statuses: z
    .array(z.object({ name: z.string().min(1).max(60), category: z.enum(["not_started", "active", "done", "canceled"]), isDefault: z.boolean() }))
    .min(1)
    .max(30),
  sections: z.array(z.string().min(1).max(80)).max(50),
  /** Stages of the project; dates are days after the start date. Older templates have none. */
  phases: z
    .array(
      z.object({
        name: z.string().min(1).max(80),
        startOffset: z.number().int().min(0).max(3650).nullable(),
        targetOffset: z.number().int().min(0).max(3650).nullable(),
      }),
    )
    .max(MAX_TEMPLATE_PHASES)
    .default([]),
  tasks: z
    .array(
      subtask.extend({
        sectionIndex: z.number().int().min(0).nullable(),
        /** Position in `phases`; subtasks never have one. */
        phaseIndex: z.number().int().min(0).nullable().default(null),
        subtasks: z.array(subtask).max(MAX_TEMPLATE_SUBTASKS),
      }),
    )
    .max(MAX_TEMPLATE_TASKS),
});
export type TemplateSnapshot = z.infer<typeof templateSnapshotSchema>;

const categories = ["not_started", "active", "done", "canceled"] as const;
const dup = (names: string[]) => names.find((n, i) => names.findIndex((m) => m.trim().toLowerCase() === n.trim().toLowerCase()) !== i);

/**
 * What a template must satisfy beyond its shape, so a project made from it is valid: a status of every category, one default
 * that is Not started, no repeated names, and every index pointing at something. Returns a message for the person, or null.
 */
export function templateProblem(snapshot: TemplateSnapshot): string | null {
  const { statuses, sections, phases, tasks } = snapshot;
  for (const category of categories) {
    if (!statuses.some((s) => s.category === category)) {
      const label = { not_started: "Not started", active: "Active", done: "Done", canceled: "Canceled" }[category];
      return `Add a status in the ${label} category: every project needs one of each.`;
    }
  }
  const defaults = statuses.filter((s) => s.isDefault);
  if (defaults.length !== 1 || defaults[0].category !== "not_started") return "Choose exactly one default status, in the Not started category.";
  const status = dup(statuses.map((s) => s.name));
  if (status) return `Two statuses are named “${status}”.`;
  const section = dup(sections);
  if (section) return `Two sections are named “${section}”.`;
  const phase = dup(phases.map((p) => p.name));
  if (phase) return `Two phases are named “${phase}”.`;
  for (const p of phases) {
    if (p.startOffset !== null && p.targetOffset !== null && p.startOffset > p.targetOffset) return `The phase “${p.name}” starts after its target day.`;
  }
  for (const t of tasks) {
    if (t.sectionIndex !== null && t.sectionIndex >= sections.length) return "A task points at a section that no longer exists.";
    if (t.phaseIndex !== null && t.phaseIndex >= phases.length) return "A task points at a phase that no longer exists.";
    if (t.statusIndex >= statuses.length || t.subtasks.some((s) => s.statusIndex >= statuses.length)) return "A task points at a status that no longer exists.";
  }
  return null;
}
