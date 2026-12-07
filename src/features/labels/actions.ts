"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { findProjectForUser } from "@/server/projects/queries";
import { createLabel, setTaskLabels } from "@/server/labels/labels";
import { MAX_LABEL_NAME_LENGTH, cleanLabelName, type LabelSummary } from "@/lib/labels";

export type CreateLabelResult = { ok: true; label: LabelSummary } | { ok: false; error: string };
export type SetLabelsResult = { ok: true } | { ok: false; error: string };

const nameSchema = z
  .string()
  .transform(cleanLabelName)
  .pipe(z.string().min(1, "Enter a label name.").max(MAX_LABEL_NAME_LENGTH, `Use ${MAX_LABEL_NAME_LENGTH} characters or fewer.`));

/** Makes a label in the project's Workspace, or returns the one that already has that name. Guests may not (v2). */
export async function createLabelAction(projectUuid: string, name: string): Promise<CreateLabelResult> {
  const parsed = z.object({ projectUuid: z.uuid(), name: nameSchema }).safeParse({ projectUuid, name });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That label is not valid." };

  const user = await requireUser();
  const found = await findProjectForUser(user, parsed.data.projectUuid);
  if (!found || found.workspace.role === "guest") return { ok: false, error: "You cannot add labels here." };

  const label = await createLabel(found.workspace, parsed.data.name);
  revalidatePath("/", "layout");
  return { ok: true, label };
}

/** Gives a task exactly these labels. */
export async function setTaskLabelsAction(projectUuid: string, taskUuid: string, labelUuids: string[]): Promise<SetLabelsResult> {
  const parsed = z
    .object({ projectUuid: z.uuid(), taskUuid: z.uuid(), labelUuids: z.array(z.uuid()).max(100) })
    .safeParse({ projectUuid, taskUuid, labelUuids });
  if (!parsed.success) return { ok: false, error: "That change is not valid." };

  const user = await requireUser();
  const found = await findProjectForUser(user, parsed.data.projectUuid);
  if (!found || found.workspace.role === "guest") return { ok: false, error: "You cannot change labels here." };

  if (!(await setTaskLabels(found.workspace, found.project.id, parsed.data.taskUuid, parsed.data.labelUuids))) {
    return { ok: false, error: "That task or label no longer exists." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
