"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { TOO_FAST, withinContentLimit } from "@/server/auth/content-limits";
import { clearReminder, setReminder } from "@/server/reminders/reminders";
import { getActiveWorkspace } from "@/server/workspaces/context";

type Result = { ok: true } | { ok: false; error: string };

const inputSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("at_due") }),
  z.object({ kind: z.literal("day_before") }),
  z.object({ kind: z.literal("custom"), at: z.iso.datetime({ offset: true }) }),
]);

/** Sets the signed-in member's own reminder on a task (replacing any earlier one). Only they ever see it. */
export async function setReminderAction(taskUuid: string, input: z.input<typeof inputSchema>): Promise<Result> {
  const ids = z.uuid().safeParse(taskUuid);
  const parsed = inputSchema.safeParse(input);
  if (!ids.success || !parsed.success) return { ok: false, error: "That reminder is not valid." };
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  if (!(await withinContentLimit("edit"))) return { ok: false, error: TOO_FAST };
  const result = await setReminder(workspace, ids.data, parsed.data.kind === "custom" ? { kind: "custom", at: new Date(parsed.data.at) } : { kind: parsed.data.kind });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Removes the member's reminder on a task. */
export async function clearReminderAction(taskUuid: string): Promise<Result> {
  const ids = z.uuid().safeParse(taskUuid);
  if (!ids.success) return { ok: false, error: "That task is not valid." };
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  if (!(await withinContentLimit("edit"))) return { ok: false, error: TOO_FAST };
  await clearReminder(workspace, ids.data);
  revalidatePath("/", "layout");
  return { ok: true };
}
