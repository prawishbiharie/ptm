import { SettingsNav } from "@/features/settings/settings-nav";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";

const items = [
  { href: "/account", label: "Profile" },
  { href: "/account/security", label: "Security" },
  { href: "/account/notifications", label: "Notifications" },
  { href: "/account/delete", label: "Delete account", danger: true },
];

/** Account settings, one page per section (the same layout as Workspace settings). */
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <div className="mb-6 flex items-center gap-3">
        <SidebarToggle className="-ml-2" />
        <h1 className="text-xl font-medium text-fg">Account settings</h1>
      </div>
      <div className="flex gap-10 @max-[760px]:flex-col @max-[760px]:gap-5">
        <SettingsNav items={items} label="Account settings" />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
