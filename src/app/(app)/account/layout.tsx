import { SettingsNav } from "@/features/settings/settings-nav";
import { PageTitle } from "@/features/shell/page-title";
import { UserCog } from "lucide-react";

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
      <PageTitle icon={UserCog} className="mb-6">Account settings</PageTitle>
      <div className="flex gap-10 @max-[760px]:flex-col @max-[760px]:gap-5">
        <SettingsNav items={items} label="Account settings" />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
