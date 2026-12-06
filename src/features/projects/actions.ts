"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { findProjectForUser, recordProjectVisit, setProjectFavorite } from "@/server/projects/queries";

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

/** Notes that the signed-in member opened a project (feeds the sidebar's Recent list). */
export async function visitProjectAction(uuid: string) {
  const parsed = projectUuid.safeParse(uuid);
  if (!parsed.success) return;
  const user = await requireUser();
  const found = await findProjectForUser(user, parsed.data);
  if (!found) return;
  await recordProjectVisit(found.workspace, found.project.id);
}
