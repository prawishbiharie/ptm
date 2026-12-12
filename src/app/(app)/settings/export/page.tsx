import { notFound } from "next/navigation";
import { ExportSection } from "@/features/settings/export-section";
import { ImportSection } from "@/features/settings/import-section";
import { canEditWorkspace } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { getActiveWorkspace } from "@/server/workspaces/context";

export const metadata = { title: "Export and import · Workspace settings · PTM" };

export default async function SettingsExport() {
  const workspace = await getActiveWorkspace(await requireUser());
  if (!canEditWorkspace(workspace.role)) notFound();
  return (
    <>
      <ExportSection />
      <ImportSection />
    </>
  );
}
