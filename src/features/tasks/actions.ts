"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db";
import { workspaceMembers } from "@/server/db/schema";
import { requireUser } from "@/server/auth/session";
import { findProjectForUser } from "@/server/projects/queries";
import { createTask } from "@/server/tasks/create-task";
import { setTaskDone } from "@/server/tasks/set-task-done";
import { priorities } from "@/lib/task-fields";

const newTaskSchema = z.object({
  projectUuid: z.uuid(),
  title: z.string().trim().min(1).max(500),
  priority: z.enum(priorities).default("none"),
  dueDate: z.iso.date().nullable().default(null),
  assigneeUuid: z.uuid().nullable().default(null),
});

export type CreateTaskResult = { ok: true; key: string } | { ok: false; error: string };

/** Creates a task in a project the signed-in member can use. */
export async function createTaskAction(input: z.input<typeof newTaskSchema>): Promise<CreateTaskResult> {
  const parsed = newTaskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Enter a task title." };
  const { projectUuid, title, priority, dueDate, assigneeUuid } = parsed.data;

  const user = await requireUser();
  const found = await findProjectForUser(user, projectUuid);
  if (!found) return { ok: false, error: "That project is not available." };

  let assigneeMemberId: number | null = null;
  if (assigneeUuid) {
    const [member] = await db
      .select({ id: workspaceMembers.id })
      .from(workspaceMembers)
      .where(and(eq(workspaceMembers.uuid, assigneeUuid), eq(workspaceMembers.workspaceId, found.workspace.id)));
    if (!member) return { ok: false, error: "That person is not in this Workspace." };
    assigneeMemberId = member.id;
  }

  const task = await createTask(found.workspace, { projectId: found.project.id, title, priority, dueDate, assigneeMemberId });
  revalidatePath(`/projects/${projectUuid}`);
  return { ok: true, key: `${found.project.key}-${task.number}` };
}

/** Completes or reopens a task. */
export async function setTaskDoneAction(projectUuid: string, taskUuid: string, done: boolean) {
  const ids = z.object({ projectUuid: z.uuid(), taskUuid: z.uuid() }).safeParse({ projectUuid, taskUuid });
  if (!ids.success) return;
  const user = await requireUser();
  const found = await findProjectForUser(user, ids.data.projectUuid);
  if (!found) return;
  if (await setTaskDone(found.workspace, found.project.id, ids.data.taskUuid, done)) {
    revalidatePath(`/projects/${ids.data.projectUuid}`);
  }
}
