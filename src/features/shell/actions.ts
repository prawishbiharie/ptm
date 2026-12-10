"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { isTimeZone } from "@/lib/dates";
import { MAX_WORKSPACE_NAME_LENGTH } from "@/lib/roles";
import { rateLimit } from "@/server/auth/rate-limit";
import { requireUser } from "@/server/auth/session";
import { ACTIVE_WORKSPACE_COOKIE, listUserWorkspaces } from "@/server/workspaces/context";
import { MAX_OWNED_WORKSPACES, countOwnedWorkspaces, createWorkspace } from "@/server/workspaces/create-workspace";
import { dismissOnboarding } from "@/server/onboarding/onboarding";
import { restoreWorkspace } from "@/server/workspaces/delete-workspace";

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

const nameSchema = z
  .string()
  .transform((value) => value.trim().replace(/\s+/g, " "))
  .pipe(z.string().min(1, "Enter a name.").max(MAX_WORKSPACE_NAME_LENGTH, `Use ${MAX_WORKSPACE_NAME_LENGTH} characters or fewer.`));

/**
 * Creates another Workspace for the signed-in person (they become its Owner, with the default General
 * project), makes it the active one and opens it. Returns an error message instead when it cannot.
 */
export async function createWorkspaceAction(name: string): Promise<{ ok: false; error: string }> {
  const parsed = nameSchema.safeParse(name);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "That name is not valid." };
  const user = await requireUser();
  if (!rateLimit(`create-workspace:${user.id}`, { max: 5, windowMs: 60 * 60 * 1000 })) {
    return { ok: false, error: "You created several Workspaces just now. Try again in a while." };
  }
  if ((await countOwnedWorkspaces(user.id)) >= MAX_OWNED_WORKSPACES) {
    return { ok: false, error: `You can own up to ${MAX_OWNED_WORKSPACES} Workspaces.` };
  }
  const { workspace } = await createWorkspace({ userId: user.id, name: parsed.data });
  (await cookies()).set(ACTIVE_WORKSPACE_COOKIE, workspace.uuid, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  // The sidebar, the Workspace list and every page now belong to the new Workspace.
  revalidatePath("/", "layout");
  redirect("/");
}

/** Restores a Workspace the person owned and deleted within the last 30 days, makes it the active one and opens it. */
export async function restoreWorkspaceAction(workspaceUuid: string): Promise<{ ok: false; error: string }> {
  const user = await requireUser();
  if (!rateLimit(`restore-workspace:${user.id}`, { max: 10, windowMs: 60 * 60 * 1000 })) {
    return { ok: false, error: "Too many attempts. Try again in a while." };
  }
  const result = await restoreWorkspace(user, String(workspaceUuid ?? "").slice(0, 64));
  if (!result.ok) return result;
  (await cookies()).set(ACTIVE_WORKSPACE_COOKIE, result.workspaceUuid, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
  redirect("/");
}

/** Closes the welcome checklist for the signed-in person. */
export async function dismissOnboardingAction() {
  await dismissOnboarding(await requireUser());
  revalidatePath("/", "layout");
}

/** Remembers the time zone the browser reports, for dates worked out without a browser (emails, reminders). */
export async function saveTimeZoneAction(zone: string) {
  if (typeof zone !== "string" || !isTimeZone(zone)) return;
  const user = await requireUser();
  if (user.timeZone === zone || !rateLimit(`time-zone:${user.id}`, { max: 20, windowMs: 60 * 60 * 1000 })) return;
  await db.update(users).set({ timeZone: zone }).where(eq(users.id, user.id));
}
