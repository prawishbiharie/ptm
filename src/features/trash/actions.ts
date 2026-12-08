"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { restoreProject, restoreTask, type RestoreResult } from "@/server/trash/trash";
import { getActiveWorkspace } from "@/server/workspaces/context";

const uuid = z.uuid();
const BAD_INPUT = { ok: false, error: "That did not look right. Reload the page and try again." } as const;

/** Brings a deleted task (and the subtasks deleted with it) back. */
export async function restoreTaskAction(taskUuid: string): Promise<RestoreResult> {
  if (!uuid.safeParse(taskUuid).success) return BAD_INPUT;
  const workspace = await getActiveWorkspace(await requireUser());
  const result = await restoreTask(workspace, taskUuid);
  // Counts in the sidebar, lists and boards all change.
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Brings a deleted project back (Owner and Admin). */
export async function restoreProjectAction(projectUuid: string): Promise<RestoreResult> {
  if (!uuid.safeParse(projectUuid).success) return BAD_INPUT;
  const workspace = await getActiveWorkspace(await requireUser());
  const result = await restoreProject(workspace, projectUuid);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
