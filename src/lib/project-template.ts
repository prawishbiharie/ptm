import { z } from "zod";
import { priorities } from "@/lib/task-fields";

/** The most open tasks (and subtasks per task) a template keeps, and the most statuses and sections: guards, far above normal use. */
export const MAX_TEMPLATE_TASKS = 300;
export const MAX_TEMPLATE_SUBTASKS = 50;
export const MAX_TEMPLATES = 50;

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
  tasks: z
    .array(subtask.extend({ sectionIndex: z.number().int().min(0).nullable(), subtasks: z.array(subtask).max(MAX_TEMPLATE_SUBTASKS) }))
    .max(MAX_TEMPLATE_TASKS),
});
export type TemplateSnapshot = z.infer<typeof templateSnapshotSchema>;
