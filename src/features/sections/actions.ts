"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { TOO_FAST, withinContentLimit } from "@/server/auth/content-limits";
import { findProjectForUser } from "@/server/projects/queries";
import { createSection, deleteSection, moveSection, renameSection, setTaskSection } from "@/server/sections/sections";
import { MAX_SECTION_NAME_LENGTH, cleanSectionName, type SectionSummary } from "@/lib/sections";

export type SectionResult = { ok: true } | { ok: false; error: string };
export type CreateSectionResult = { ok: true; section: SectionSummary } | { ok: false; error: string };

const nameSchema = z
  .string()
  .transform(cleanSectionName)
  .pipe(z.string().min(1, "Enter a section name.").max(MAX_SECTION_NAME_LENGTH, `Use ${MAX_SECTION_NAME_LENGTH} characters or fewer.`));

const taken = "This project already has a section with that name.";

/** The project for a signed-in member who may change its sections (every role but Guest, who arrive in v2). */
async function editableProject(projectUuid: string) {
  const user = await requireUser();
  const found = await findProjectForUser(user, projectUuid);
  return found && found.workspace.role !== "guest" ? found : null;
}

/** Adds a section at the end of the project's list. */
export async function createSectionAction(projectUuid: string, name: string): Promise<CreateSectionResult> {
  const parsed = z.object({ projectUuid: z.uuid(), name: nameSchema }).safeParse({ projectUuid, name });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That section is not valid." };
  const found = await editableProject(parsed.data.projectUuid);
  if (!found) return { ok: false, error: "You cannot change sections here." };
  if (!(await withinContentLimit("section"))) return { ok: false, error: TOO_FAST };

  const section = await createSection(found.workspace, found.project.id, parsed.data.name);
  if (!section) return { ok: false, error: taken };
  revalidatePath("/", "layout");
  return { ok: true, section };
}

export async function renameSectionAction(projectUuid: string, sectionUuid: string, name: string): Promise<SectionResult> {
  const parsed = z.object({ projectUuid: z.uuid(), sectionUuid: z.uuid(), name: nameSchema }).safeParse({ projectUuid, sectionUuid, name });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That name is not valid." };
  const found = await editableProject(parsed.data.projectUuid);
  if (!found) return { ok: false, error: "You cannot change sections here." };

  const result = await renameSection(found.workspace, found.project.id, parsed.data.sectionUuid, parsed.data.name);
  if (result === "missing") return { ok: false, error: "That section no longer exists." };
  if (result === "taken") return { ok: false, error: taken };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Deletes a section; its tasks stay in the project with no section. */
export async function deleteSectionAction(projectUuid: string, sectionUuid: string): Promise<SectionResult> {
  const parsed = z.object({ projectUuid: z.uuid(), sectionUuid: z.uuid() }).safeParse({ projectUuid, sectionUuid });
  if (!parsed.success) return { ok: false, error: "That section is not valid." };
  const found = await editableProject(parsed.data.projectUuid);
  if (!found) return { ok: false, error: "You cannot change sections here." };

  if (!(await deleteSection(found.workspace, found.project.id, parsed.data.sectionUuid))) return { ok: false, error: "That section no longer exists." };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function moveSectionAction(projectUuid: string, sectionUuid: string, direction: "up" | "down"): Promise<SectionResult> {
  const parsed = z
    .object({ projectUuid: z.uuid(), sectionUuid: z.uuid(), direction: z.enum(["up", "down"]) })
    .safeParse({ projectUuid, sectionUuid, direction });
  if (!parsed.success) return { ok: false, error: "That move is not valid." };
  const found = await editableProject(parsed.data.projectUuid);
  if (!found) return { ok: false, error: "You cannot change sections here." };

  if (!(await moveSection(found.workspace, found.project.id, parsed.data.sectionUuid, parsed.data.direction))) {
    return { ok: false, error: "That section no longer exists." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Puts a task in a section, or in none when `sectionUuid` is null. With `place` it also takes a spot in that
 * section: above `beforeTaskUuid`, or at the end when that is null. Without `place` it keeps its position.
 */
export async function setTaskSectionAction(
  projectUuid: string,
  taskUuid: string,
  sectionUuid: string | null,
  place?: { beforeTaskUuid: string | null },
): Promise<SectionResult> {
  const parsed = z
    .object({
      projectUuid: z.uuid(),
      taskUuid: z.uuid(),
      sectionUuid: z.uuid().nullable(),
      place: z.object({ beforeTaskUuid: z.uuid().nullable() }).optional(),
    })
    .safeParse({ projectUuid, taskUuid, sectionUuid, place });
  if (!parsed.success) return { ok: false, error: "That change is not valid." };
  const found = await editableProject(parsed.data.projectUuid);
  if (!found) return { ok: false, error: "You cannot change sections here." };

  if (!(await setTaskSection(found.workspace, found.project.id, parsed.data.taskUuid, parsed.data.sectionUuid, parsed.data.place))) {
    return { ok: false, error: "That task or section no longer exists." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
