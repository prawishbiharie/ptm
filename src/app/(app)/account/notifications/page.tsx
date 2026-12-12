import { SettingsSection } from "@/features/settings/settings-section";
import { NotificationSettings } from "@/features/account/notification-settings";
import { getNotificationPreferences } from "@/server/account/account";
import { requireUser } from "@/server/auth/session";

export const metadata = { title: "Notifications · Account settings · PTM" };

export default async function AccountNotifications() {
  const initial = await getNotificationPreferences(await requireUser());
  return (
    <SettingsSection first id="account-notifications" title="Notifications" description="What reaches your inbox, and which of it is also emailed. Each switch saves at once.">
      <NotificationSettings initial={initial} />
    </SettingsSection>
  );
}
