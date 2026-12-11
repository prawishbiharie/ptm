"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { setRequestWorkspace } from "@/server/db/scope";
import { requireUser } from "@/server/auth/session";
import { TOO_FAST, withinContentLimit } from "@/server/auth/content-limits";
import { isValidProjectKey } from "@/lib/project-key";
import { viewPrefsSchema } from "@/lib/view-prefs";
import { MAX_PROJECT_DESCRIPTION_LENGTH, tidyDescription } from "@/lib/project-settings";
import { canEditWorkspace } from "@/lib/roles";
import { createProject, type CreateProjectResult } from "@/server/projects/create-project";
import { createFromTemplate, deleteTemplate, duplicateProject, saveTemplate } from "@/server/projects/templates";
import { findProjectForUser, saveSidebarOrder, saveViewPrefs, setProjectFavorite } from "@/server/projects/queries";
import { getActiveWorkspace, listUserWorkspaces } from "@/server/workspaces/context";

const projectUuid = z.uuid();

/** Stars or unstars a project for the signed-in member. */
export async function setFavoriteAction(uuid: string, isFavorite: boolean) {
  const parsed = projectUuid.safeParse(uuid);
  if (!parsed.success) return;
  const user = await requireUser();
  const found = await findProjectForUser(user, parsed.data);
  if (!found) return;
  await setProjectFavorite(found.workspace, found.project.id, isFavorite);
  revalidatePath("/", "layout");
}

/** Saves the order the signed-in member gave one sidebar list (favorites or the other projects). */
export async function reorderSidebarProjectsAction(uuids: string[]) {
  const parsed = z.array(projectUuid).max(500).safeParse(uuids);
  if (!parsed.success) return { ok: false as const, error: "That order is not valid." };
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  if (!(await withinContentLimit("edit"))) return { ok: false as const, error: TOO_FAST };
  await saveSidebarOrder(workspace, parsed.data);
  revalidatePath("/", "layout");
  return { ok: true as const };
}

/** Remembers the signed-in member's filters, grouping and display choices for a project. */
export async function saveViewPrefsAction(uuid: string, prefs: unknown) {
  const parsedUuid = projectUuid.safeParse(uuid);
  const parsedPrefs = viewPrefsSchema.safeParse(prefs);
  if (!parsedUuid.success || !parsedPrefs.success) return;
  const user = await requireUser();
  const found = await findProjectForUser(user, parsedUuid.data);
  if (!found) return;
  await saveViewPrefs(found.workspace, found.project.id, parsedPrefs.data);
}

const newProjectSchema = z.object({
  workspaceUuid: z.uuid(),
  name: z.string().trim().min(1, "Enter a project name.").max(80, "Use 80 characters or fewer."),
  key: z.string().refine(isValidProjectKey, "Use 2 to 10 capital letters or digits, starting with a letter."),
  description: z.string().max(MAX_PROJECT_DESCRIPTION_LENGTH + 500, "Use 2000 characters or fewer.").default(""),
  /** Start the project from this saved template (its tasks' due dates count from `startDate`, the member's own today). */
  templateUuid: z.union([z.uuid(), z.string().regex(/^std:[a-z]{1,30}$/)]).nullable().default(null),
  startDate: z.iso.date().nullable().default(null),
});

/** Creates a project in a Workspace the signed-in user belongs to (every role but Guest may). */
export async function createProjectAction(input: z.input<typeof newProjectSchema>): Promise<CreateProjectResult> {
  const parsed = newProjectSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const user = await requireUser();
  const workspace = (await listUserWorkspaces(user.id)).find((w) => w.uuid === parsed.data.workspaceUuid);
  if (!workspace) return { ok: false, error: "That Workspace is not available." };
  if (workspace.role === "guest") return { ok: false, error: "Guests cannot create projects." };
  // The user belongs to this Workspace (checked above), so the database may work in it.
  await setRequestWorkspace(workspace.id);
  const description = tidyDescription(parsed.data.description);
  if (description && description.length > MAX_PROJECT_DESCRIPTION_LENGTH) return { ok: false, error: "Use 2000 characters or fewer." };
  if (!(await withinContentLimit("project"))) return { ok: false, error: TOO_FAST };

  const result = parsed.data.templateUuid
    ? await createFromTemplate(workspace, parsed.data.templateUuid, { name: parsed.data.name, key: parsed.data.key, description, startDate: parsed.data.startDate ?? new Date().toISOString().slice(0, 10) })
    : await createProject(workspace, { name: parsed.data.name, key: parsed.data.key, description });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

const copySchema = z.object({
  projectUuid: z.uuid(),
  name: z.string().trim().min(1, "Enter a project name.").max(80, "Use 80 characters or fewer."),
  key: z.string().refine(isValidProjectKey, "Use 2 to 10 capital letters or digits, starting with a letter."),
  includeTasks: z.boolean(),
});

/** Copies a project: same statuses and sections, plus its open tasks when asked. Every role but Guest may. */
export async function duplicateProjectAction(input: z.input<typeof copySchema>): Promise<CreateProjectResult> {
  const parsed = copySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const user = await requireUser();
  const found = await findProjectForUser(user, parsed.data.projectUuid);
  if (!found) return { ok: false, error: "That project is not available." };
  if (found.workspace.role === "guest") return { ok: false, error: "Guests cannot create projects." };
  if (!(await withinContentLimit("project"))) return { ok: false, error: TOO_FAST };
  const { name, key, includeTasks } = parsed.data;
  const result = await duplicateProject(found.workspace, found.project.id, { name, key, description: found.project.description ?? null, includeTasks });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Saves a project's statuses, sections and (when asked) open tasks as a Workspace template. Owners and Admins only. */
export async function saveTemplateAction(projectUuidValue: string, name: string, includeTasks: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = z.object({ uuid: z.uuid(), name: z.string().trim().min(1, "Enter a template name.").max(80, "Use 80 characters or fewer.") }).safeParse({ uuid: projectUuidValue, name });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const user = await requireUser();
  const found = await findProjectForUser(user, parsed.data.uuid);
  if (!found) return { ok: false, error: "That project is not available." };
  if (!canEditWorkspace(found.workspace.role)) return { ok: false, error: "Only Owners and Admins can save templates." };
  if (!(await withinContentLimit("project"))) return { ok: false, error: TOO_FAST };
  const result = await saveTemplate(found.workspace, found.project.id, parsed.data.name, includeTasks === true);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Deletes a template. Projects already made from it are not touched. Owners and Admins only. */
export async function deleteTemplateAction(uuid: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = projectUuid.safeParse(uuid);
  if (!parsed.success) return { ok: false, error: "That template is not valid." };
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  if (!canEditWorkspace(workspace.role)) return { ok: false, error: "Only Owners and Admins can delete templates." };
  await deleteTemplate(workspace, parsed.data);
  revalidatePath("/", "layout");
  return { ok: true };
}
