"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { statusCategories } from "@/lib/task-fields";
import type { SettingsResult } from "@/lib/project-settings";
import { requireUser } from "@/server/auth/session";
import { TOO_FAST, withinContentLimit } from "@/server/auth/content-limits";
import { findProjectForUser } from "@/server/projects/queries";
import {
  addStatus,
  deleteProject,
  deleteStatus,
  moveStatus,
  renameStatus,
  setDefaultStatus,
  setProjectArchived,
  updateProjectDetails,
} from "@/server/projects/settings";

const uuid = z.uuid();
const BAD_INPUT = { ok: false, error: "That did not look right. Reload the page and try again." } as const;

/**
 * Runs a settings change on a project the signed-in member can open (archived ones included, so they can be restored).
 * Everything here is checked again on the server: the role, and that the project is in the member's Workspace.
 */
async function withProject<T extends object>(
  projectUuid: string,
  run: (found: NonNullable<Awaited<ReturnType<typeof findProjectForUser>>>) => Promise<SettingsResult<T>>,
): Promise<SettingsResult<T>> {
  if (!uuid.safeParse(projectUuid).success) return BAD_INPUT;
  const found = await findProjectForUser(await requireUser(), projectUuid, true);
  if (!found) return { ok: false, error: "That project is not available." };
  const result = await run(found);
  // Names, keys and archiving show in the sidebar, the lists and page titles.
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

const detailsSchema = z.object({ name: z.string().max(500), key: z.string().max(40), description: z.string().max(10_000) });

/** Renames a project and/or changes its key. */
export async function updateProjectDetailsAction(projectUuid: string, input: { name: string; key: string; description: string }) {
  const parsed = detailsSchema.safeParse(input);
  if (!parsed.success) return BAD_INPUT;
  return withProject(projectUuid, (f) => updateProjectDetails(f.workspace, f.project.id, parsed.data));
}

/** Archives a project, or brings an archived one back. */
export async function setProjectArchivedAction(projectUuid: string, archived: boolean) {
  return withProject(projectUuid, (f) => setProjectArchived(f.workspace, f.project.id, archived === true));
}

/** Deletes a project after the member typed its key. */
export async function deleteProjectAction(projectUuid: string, confirmKey: string) {
  const parsed = z.string().max(40).safeParse(confirmKey);
  if (!parsed.success) return BAD_INPUT;
  return withProject(projectUuid, (f) => deleteProject(f.workspace, f.project.id, parsed.data));
}

const newStatusSchema = z.object({ name: z.string().max(500), category: z.enum(statusCategories) });

export async function addStatusAction(projectUuid: string, input: { name: string; category: string }) {
  const parsed = newStatusSchema.safeParse(input);
  if (!parsed.success) return BAD_INPUT;
  return withProject(projectUuid, async (f) =>
    (await withinContentLimit("status")) ? addStatus(f.workspace, f.project.id, parsed.data) : { ok: false, error: TOO_FAST },
  );
}

export async function renameStatusAction(projectUuid: string, statusUuid: string, name: string) {
  const parsed = z.object({ statusUuid: uuid, name: z.string().max(500) }).safeParse({ statusUuid, name });
  if (!parsed.success) return BAD_INPUT;
  return withProject(projectUuid, (f) => renameStatus(f.workspace, f.project.id, parsed.data.statusUuid, parsed.data.name));
}

export async function moveStatusAction(projectUuid: string, statusUuid: string, direction: "up" | "down") {
  const parsed = z.object({ statusUuid: uuid, direction: z.enum(["up", "down"]) }).safeParse({ statusUuid, direction });
  if (!parsed.success) return BAD_INPUT;
  return withProject(projectUuid, (f) => moveStatus(f.workspace, f.project.id, parsed.data.statusUuid, parsed.data.direction));
}

export async function setDefaultStatusAction(projectUuid: string, statusUuid: string) {
  const parsed = uuid.safeParse(statusUuid);
  if (!parsed.success) return BAD_INPUT;
  return withProject(projectUuid, (f) => setDefaultStatus(f.workspace, f.project.id, parsed.data));
}

/** Deletes a status; its tasks move to `moveToUuid` (another status of the same category). */
export async function deleteStatusAction(projectUuid: string, statusUuid: string, moveToUuid: string | null) {
  const parsed = z.object({ statusUuid: uuid, moveToUuid: uuid.nullable() }).safeParse({ statusUuid, moveToUuid });
  if (!parsed.success) return BAD_INPUT;
  return withProject(projectUuid, (f) => deleteStatus(f.workspace, f.project.id, parsed.data.statusUuid, parsed.data.moveToUuid));
}
