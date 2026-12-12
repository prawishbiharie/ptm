"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { TOO_FAST, withinContentLimit } from "@/server/auth/content-limits";
import { findProjectForUser } from "@/server/projects/queries";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { createLabel, deleteLabel, setTaskLabels, updateLabel } from "@/server/labels/labels";
import { MAX_LABEL_NAME_LENGTH, cleanLabelName, isHexColor, parseLabelColor, toneColors, type LabelSummary } from "@/lib/labels";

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
  if (!(await withinContentLimit("label"))) return { ok: false, error: TOO_FAST };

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

export type LabelChangeResult = { ok: true } | { ok: false; error: string };

const colorSchema = z.string().refine((c) => (toneColors as string[]).includes(c) || isHexColor(c), "Choose a color.");

/** Makes a label from the Labels page (optionally with a color), or returns the one that already has that name. */
export async function addLabelAction(name: string, color: string | null): Promise<CreateLabelResult> {
  const parsed = z.object({ name: nameSchema, color: colorSchema.nullable() }).safeParse({ name, color });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That label is not valid." };

  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  if (workspace.role === "guest") return { ok: false, error: "You cannot add labels here." };
  if (!(await withinContentLimit("label"))) return { ok: false, error: TOO_FAST };

  const label = await createLabel(workspace, parsed.data.name, parsed.data.color ? parseLabelColor(parsed.data.color) : undefined);
  revalidatePath("/", "layout");
  return { ok: true, label };
}

/** Renames and/or recolors a label. */
export async function updateLabelAction(labelUuid: string, name: string, color: string): Promise<LabelChangeResult> {
  const parsed = z.object({ labelUuid: z.uuid(), name: nameSchema, color: colorSchema }).safeParse({ labelUuid, name, color });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That label is not valid." };

  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  if (workspace.role === "guest") return { ok: false, error: "You cannot change labels here." };

  const result = await updateLabel(workspace, parsed.data.labelUuid, { name: parsed.data.name, color: parseLabelColor(parsed.data.color) });
  if (result === "missing") return { ok: false, error: "That label no longer exists." };
  if (result === "taken") return { ok: false, error: "A label with that name already exists." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Deletes a label; it disappears from every task. */
export async function deleteLabelAction(labelUuid: string): Promise<LabelChangeResult> {
  const parsed = z.uuid().safeParse(labelUuid);
  if (!parsed.success) return { ok: false, error: "That label is not valid." };

  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  if (workspace.role === "guest") return { ok: false, error: "You cannot delete labels here." };

  if (!(await deleteLabel(workspace, parsed.data))) return { ok: false, error: "That label no longer exists." };
  revalidatePath("/", "layout");
  return { ok: true };
}
