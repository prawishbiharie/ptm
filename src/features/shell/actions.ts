"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { ACTIVE_WORKSPACE_COOKIE, listUserWorkspaces } from "@/server/workspaces/context";

/** Switches the active Workspace (only to one the user belongs to) and returns to the start page. */
export async function switchWorkspaceAction(workspaceUuid: string) {
  const user = await requireUser();
  const mine = await listUserWorkspaces(user.id);
  const target = mine.find((w) => w.uuid === workspaceUuid);
  if (target) {
    (await cookies()).set(ACTIVE_WORKSPACE_COOKIE, target.uuid, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  redirect("/");
}
