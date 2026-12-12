"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MAX_TEMPLATE_DESCRIPTION_LENGTH, MAX_TEMPLATE_NAME_LENGTH, templateSnapshotSchema } from "@/lib/project-template";
import { canEditWorkspace } from "@/lib/roles";
import { TOO_FAST, withinContentLimit } from "@/server/auth/content-limits";
import { requireUser } from "@/server/auth/session";
import { findProjectForUser } from "@/server/projects/queries";
import { createTemplate, deleteTemplate, duplicateTemplate, saveTemplate, updateTemplate } from "@/server/projects/templates";
import { getActiveWorkspace } from "@/server/workspaces/context";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const name = z.string().trim().min(1, "Enter a template name.").max(MAX_TEMPLATE_NAME_LENGTH, `Use ${MAX_TEMPLATE_NAME_LENGTH} characters or fewer.`);
const description = z.string().trim().max(MAX_TEMPLATE_DESCRIPTION_LENGTH, `Use ${MAX_TEMPLATE_DESCRIPTION_LENGTH} characters or fewer.`).default("");
const templateId = z.union([z.uuid(), z.string().regex(/^std:[a-z]{1,30}$/)]);

/** The signed-in member's Workspace, when they may manage templates (Owners and Admins). */
async function manager() {
  const workspace = await getActiveWorkspace(await requireUser());
  return canEditWorkspace(workspace.role) ? workspace : null;
}

const NOT_ALLOWED = { ok: false, error: "Only Owners and Admins can change templates." } as const;

const newTemplateSchema = z.object({
  name,
  description,
  /** Where it starts: empty, a copy of a template (saved or standard), or a project's current setup. */
  from: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("blank") }),
    z.object({ kind: z.literal("template"), uuid: templateId }),
    z.object({ kind: z.literal("project"), uuid: z.uuid(), includeTasks: z.boolean() }),
  ]),
});

/** Makes a template and returns its id, so the caller can open it in the editor. */
export async function createTemplateAction(input: z.input<typeof newTemplateSchema>): Promise<Result<{ uuid: string }>> {
  const parsed = newTemplateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  if (!canEditWorkspace(workspace.role)) return NOT_ALLOWED;
  if (!(await withinContentLimit("project"))) return { ok: false, error: TOO_FAST };
  const { from } = parsed.data;
  let result: Result<{ uuid: string }>;
  if (from.kind === "project") {
    const found = await findProjectForUser(user, from.uuid);
    if (!found || found.workspace.uuid !== workspace.uuid) return { ok: false, error: "That project is not available." };
    result = await saveTemplate(workspace, found.project.id, parsed.data.name, from.includeTasks, parsed.data.description);
  } else {
    result = await createTemplate(workspace, { name: parsed.data.name, description: parsed.data.description, copyOf: from.kind === "template" ? from.uuid : undefined });
  }
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

const updateSchema = z.object({ uuid: z.uuid(), name, description, snapshot: templateSnapshotSchema, expectedUpdatedAt: z.iso.datetime() });

/** Saves the editor's template. Fails, writing nothing, when someone else saved it since the editor loaded it. */
export async function updateTemplateAction(input: z.input<typeof updateSchema>): Promise<Result<{ updatedAt: string }>> {
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const workspace = await manager();
  if (!workspace) return NOT_ALLOWED;
  const { uuid, ...rest } = parsed.data;
  return updateTemplate(workspace, uuid, rest);
}

/** A copy of a template, saved or standard, which the person can then edit. */
export async function duplicateTemplateAction(uuid: string): Promise<Result<{ uuid: string }>> {
  const parsed = templateId.safeParse(uuid);
  if (!parsed.success) return { ok: false, error: "That template is not valid." };
  const workspace = await manager();
  if (!workspace) return NOT_ALLOWED;
  if (!(await withinContentLimit("project"))) return { ok: false, error: TOO_FAST };
  const result = await duplicateTemplate(workspace, parsed.data);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Deletes a template. Projects already made from it are not touched. */
export async function deleteTemplateAction(uuid: string): Promise<Result> {
  const parsed = z.uuid().safeParse(uuid);
  if (!parsed.success) return { ok: false, error: "That template is not valid." };
  const workspace = await manager();
  if (!workspace) return NOT_ALLOWED;
  await deleteTemplate(workspace, parsed.data);
  revalidatePath("/", "layout");
  return { ok: true };
}
