"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { getActiveWorkspace } from "@/server/workspaces/context";
import type { EmailSettingsInput, EmailSettingsResult } from "@/lib/email-settings";
import { saveEmailSettings, sendTestEmail } from "@/server/email/settings";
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

/** Saves the Workspace's SMTP settings (Owner and Admin only; checked again on the server). */
export async function saveEmailSettingsAction(input: EmailSettingsInput): Promise<EmailSettingsResult> {
  const workspace = await getActiveWorkspace(await requireUser());
  const result = await saveEmailSettings(workspace, {
    host: String(input?.host ?? ""),
    port: Number(input?.port),
    security: String(input?.security ?? ""),
    username: String(input?.username ?? ""),
    password: String(input?.password ?? ""),
    fromEmail: String(input?.fromEmail ?? ""),
    fromName: String(input?.fromName ?? ""),
    enabled: input?.enabled === true,
  });
  if (result.ok) revalidatePath("/settings");
  return result;
}

/** Sends a test email to the signed-in member's own address. */
export async function sendTestEmailAction(): Promise<EmailSettingsResult> {
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  return sendTestEmail(workspace, user.email);
}
