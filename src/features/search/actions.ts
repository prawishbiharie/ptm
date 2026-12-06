"use server";

import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { searchWorkspace, type SearchResults } from "@/server/search/search";
import { getActiveWorkspace } from "@/server/workspaces/context";

/** Searches the signed-in member's active Workspace for tasks and projects. */
export async function searchAction(query: string): Promise<SearchResults> {
  const parsed = z.string().max(200).safeParse(query);
  if (!parsed.success) return { tasks: [], projects: [] };
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  return searchWorkspace(workspace, parsed.data);
}
