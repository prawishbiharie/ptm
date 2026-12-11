"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { TOO_FAST, withinContentLimit } from "@/server/auth/content-limits";
import { addToMyDay, MAX_MY_DAY, removeFromMyDay, reorderMyDay } from "@/server/my-day/my-day";
import { getActiveWorkspace } from "@/server/workspaces/context";

type Result = { ok: true } | { ok: false; error: string };

const ids = z.object({ taskUuid: z.uuid(), date: z.iso.date() });

/** A planned day must be within a few days of the server's clock (time zones differ by up to a day). */
function plausible(date: string) {
  return Math.abs(Date.parse(`${date}T00:00:00Z`) - Date.now()) < 3 * 86_400_000;
}

/** Adds a task to My Day for `date` (the member's own today). */
export async function addToMyDayAction(taskUuid: string, date: string): Promise<Result> {
  const parsed = ids.safeParse({ taskUuid, date });
  if (!parsed.success || !plausible(parsed.data.date)) return { ok: false, error: "That day is not valid." };
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  if (!(await withinContentLimit("edit"))) return { ok: false, error: TOO_FAST };
  const result = await addToMyDay(workspace, parsed.data.taskUuid, parsed.data.date);
  if (result === "missing") return { ok: false, error: "That task no longer exists." };
  if (result === "full") return { ok: false, error: `My Day holds at most ${MAX_MY_DAY} tasks.` };
  revalidatePath("/my-tasks");
  return { ok: true };
}

/** Takes a task off My Day. */
export async function removeFromMyDayAction(taskUuid: string): Promise<Result> {
  const parsed = z.uuid().safeParse(taskUuid);
  if (!parsed.success) return { ok: false, error: "That task is not valid." };
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  if (!(await withinContentLimit("edit"))) return { ok: false, error: TOO_FAST };
  await removeFromMyDay(workspace, parsed.data);
  revalidatePath("/my-tasks");
  return { ok: true };
}

/** Saves the order of the day's list after a drag. */
export async function reorderMyDayAction(date: string, taskUuids: string[]): Promise<Result> {
  const parsed = z.object({ date: z.iso.date(), taskUuids: z.array(z.uuid()).max(MAX_MY_DAY) }).safeParse({ date, taskUuids });
  if (!parsed.success || !plausible(parsed.data.date)) return { ok: false, error: "That list is not valid." };
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  if (!(await withinContentLimit("edit"))) return { ok: false, error: TOO_FAST };
  await reorderMyDay(workspace, parsed.data.date, parsed.data.taskUuids);
  revalidatePath("/my-tasks");
  return { ok: true };
}
