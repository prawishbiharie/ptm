import { SettingsNav } from "@/features/settings/settings-nav";
import { canEditWorkspace } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { PageTitle } from "@/features/shell/page-title";
import { Settings } from "lucide-react";

/** Workspace settings, one page per section: General and Templates for everyone, the rest by role. */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const workspace = await getActiveWorkspace(await requireUser());
  const canEdit = canEditWorkspace(workspace.role);
  const items = [
    { href: "/settings", label: "General" },
    { href: "/settings/templates", label: "Templates" },
    ...(canEdit ? [{ href: "/settings/export", label: "Export and import" }, { href: "/settings/activity", label: "Activity" }] : []),
    ...(workspace.role === "owner" ? [{ href: "/settings/delete", label: "Delete Workspace", danger: true }] : []),
  ];
  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <PageTitle icon={Settings} className="mb-6">Workspace settings</PageTitle>
      <div className="flex gap-10 @max-[760px]:flex-col @max-[760px]:gap-5">
        <SettingsNav items={items} />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
