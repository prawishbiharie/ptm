"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { TOO_FAST, withinContentLimit } from "@/server/auth/content-limits";
import { findProjectForUser } from "@/server/projects/queries";
import { completePhase, createPhase, deletePhase, reopenPhase, setTaskPhase, updatePhase } from "@/server/phases/phases";
import { MAX_PHASE_NAME_LENGTH, cleanPhaseName, type PhaseSummary } from "@/lib/phases";

export type PhaseResult = { ok: true } | { ok: false; error: string };
export type CreatePhaseResult = { ok: true; phase: PhaseSummary } | { ok: false; error: string };

const nameSchema = z
  .string()
  .transform(cleanPhaseName)
  .pipe(z.string().min(1, "Enter a phase name.").max(MAX_PHASE_NAME_LENGTH, `Use ${MAX_PHASE_NAME_LENGTH} characters or fewer.`));

const day = z.iso.date().nullable();
const datesSchema = z
  .object({ startDate: day, targetDate: day })
  .refine((d) => !d.startDate || !d.targetDate || d.startDate <= d.targetDate, { message: "The start date must not be after the target date." });

const taken = "This project already has a phase with that name.";

/** The project for a signed-in member who may change its phases (every role but Guest). */
async function editableProject(projectUuid: string) {
  const user = await requireUser();
  const found = await findProjectForUser(user, projectUuid);
  return found && found.workspace.role !== "guest" ? found : null;
}

/** Adds a phase at the end of the project's list. */
export async function createPhaseAction(projectUuid: string, name: string, startDate: string | null, targetDate: string | null): Promise<CreatePhaseResult> {
  const parsed = z.object({ projectUuid: z.uuid(), name: nameSchema, dates: datesSchema }).safeParse({ projectUuid, name, dates: { startDate, targetDate } });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That phase is not valid." };
  const found = await editableProject(parsed.data.projectUuid);
  if (!found) return { ok: false, error: "You cannot change phases here." };
  if (!(await withinContentLimit("phase"))) return { ok: false, error: TOO_FAST };

  const phase = await createPhase(found.workspace, found.project.id, parsed.data.name, parsed.data.dates);
  if (!phase) return { ok: false, error: taken };
  revalidatePath("/", "layout");
  return { ok: true, phase };
}

export async function updatePhaseAction(
  projectUuid: string,
  phaseUuid: string,
  name: string,
  startDate: string | null,
  targetDate: string | null,
): Promise<PhaseResult> {
  const parsed = z
    .object({ projectUuid: z.uuid(), phaseUuid: z.uuid(), name: nameSchema, dates: datesSchema })
    .safeParse({ projectUuid, phaseUuid, name, dates: { startDate, targetDate } });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That phase is not valid." };
  const found = await editableProject(parsed.data.projectUuid);
  if (!found) return { ok: false, error: "You cannot change phases here." };

  const result = await updatePhase(found.workspace, found.project.id, parsed.data.phaseUuid, parsed.data.name, parsed.data.dates);
  if (result === "missing") return { ok: false, error: "That phase no longer exists." };
  if (result === "taken") return { ok: false, error: taken };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Completes a phase; its open tasks stay in it, or move to the open phase `moveOpenToUuid`. */
export async function completePhaseAction(projectUuid: string, phaseUuid: string, moveOpenToUuid: string | null): Promise<PhaseResult> {
  const parsed = z.object({ projectUuid: z.uuid(), phaseUuid: z.uuid(), moveOpenToUuid: z.uuid().nullable() }).safeParse({ projectUuid, phaseUuid, moveOpenToUuid });
  if (!parsed.success) return { ok: false, error: "That phase is not valid." };
  const found = await editableProject(parsed.data.projectUuid);
  if (!found) return { ok: false, error: "You cannot change phases here." };

  const result = await completePhase(found.workspace, found.project.id, parsed.data.phaseUuid, parsed.data.moveOpenToUuid);
  if (result === "missing") return { ok: false, error: "That phase no longer exists." };
  if (result === "target") return { ok: false, error: "Pick an open phase of this project to move the tasks to." };
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function reopenPhaseAction(projectUuid: string, phaseUuid: string): Promise<PhaseResult> {
  const parsed = z.object({ projectUuid: z.uuid(), phaseUuid: z.uuid() }).safeParse({ projectUuid, phaseUuid });
  if (!parsed.success) return { ok: false, error: "That phase is not valid." };
  const found = await editableProject(parsed.data.projectUuid);
  if (!found) return { ok: false, error: "You cannot change phases here." };

  if (!(await reopenPhase(found.workspace, found.project.id, parsed.data.phaseUuid))) return { ok: false, error: "That phase no longer exists." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Deletes a phase; its tasks stay in the project with no phase. */
export async function deletePhaseAction(projectUuid: string, phaseUuid: string): Promise<PhaseResult> {
  const parsed = z.object({ projectUuid: z.uuid(), phaseUuid: z.uuid() }).safeParse({ projectUuid, phaseUuid });
  if (!parsed.success) return { ok: false, error: "That phase is not valid." };
  const found = await editableProject(parsed.data.projectUuid);
  if (!found) return { ok: false, error: "You cannot change phases here." };

  if (!(await deletePhase(found.workspace, found.project.id, parsed.data.phaseUuid))) return { ok: false, error: "That phase no longer exists." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Puts a task in a phase, or in none when `phaseUuid` is null. With `place` it also takes a spot among that phase's tasks. */
export async function setTaskPhaseAction(
  projectUuid: string,
  taskUuid: string,
  phaseUuid: string | null,
  place?: { beforeTaskUuid: string | null },
): Promise<PhaseResult> {
  const parsed = z
    .object({
      projectUuid: z.uuid(),
      taskUuid: z.uuid(),
      phaseUuid: z.uuid().nullable(),
      place: z.object({ beforeTaskUuid: z.uuid().nullable() }).optional(),
    })
    .safeParse({ projectUuid, taskUuid, phaseUuid, place });
  if (!parsed.success) return { ok: false, error: "That change is not valid." };
  const found = await editableProject(parsed.data.projectUuid);
  if (!found) return { ok: false, error: "You cannot change phases here." };

  if (!(await setTaskPhase(found.workspace, found.project.id, parsed.data.taskUuid, parsed.data.phaseUuid, parsed.data.place))) {
    return { ok: false, error: "That task or phase no longer exists." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
