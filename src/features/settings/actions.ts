"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { renameWorkspace, type RenameResult } from "@/server/workspaces/settings";

/** Renames the signed-in member's active Workspace (Owner and Admin only; checked on the server). */
export async function renameWorkspaceAction(name: string): Promise<RenameResult> {
  const parsed = z.string().max(500).safeParse(name);
  if (!parsed.success) return { ok: false, error: "That name is not valid." };
  const workspace = await getActiveWorkspace(await requireUser());
  const result = await renameWorkspace(workspace, parsed.data);
  // The name shows in the sidebar, the Workspace menu and page titles on every page.
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
