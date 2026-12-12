import { SettingsNav } from "@/features/settings/settings-nav";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";
import { canEditWorkspace } from "@/lib/roles";
import { requireUser } from "@/server/auth/session";
import { getActiveWorkspace } from "@/server/workspaces/context";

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
      <div className="mb-6 flex items-center gap-3">
        <SidebarToggle className="-ml-2" />
        <h1 className="text-xl font-medium text-fg">Workspace settings</h1>
      </div>
      <div className="flex gap-10 @max-[760px]:flex-col @max-[760px]:gap-5">
        <SettingsNav items={items} />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
