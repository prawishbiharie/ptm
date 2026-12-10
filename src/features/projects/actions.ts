"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { TOO_FAST, withinContentLimit } from "@/server/auth/content-limits";
import { isValidProjectKey } from "@/lib/project-key";
import { viewPrefsSchema } from "@/lib/view-prefs";
import { MAX_PROJECT_DESCRIPTION_LENGTH, tidyDescription } from "@/lib/project-settings";
import { createProject, type CreateProjectResult } from "@/server/projects/create-project";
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
});

/** Creates a project in a Workspace the signed-in user belongs to (every role but Guest may). */
export async function createProjectAction(input: z.input<typeof newProjectSchema>): Promise<CreateProjectResult> {
  const parsed = newProjectSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const user = await requireUser();
  const workspace = (await listUserWorkspaces(user.id)).find((w) => w.uuid === parsed.data.workspaceUuid);
  if (!workspace) return { ok: false, error: "That Workspace is not available." };
  if (workspace.role === "guest") return { ok: false, error: "Guests cannot create projects." };
  const description = tidyDescription(parsed.data.description);
  if (description && description.length > MAX_PROJECT_DESCRIPTION_LENGTH) return { ok: false, error: "Use 2000 characters or fewer." };
  if (!(await withinContentLimit("project"))) return { ok: false, error: TOO_FAST };

  const result = await createProject(workspace, { name: parsed.data.name, key: parsed.data.key, description });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
