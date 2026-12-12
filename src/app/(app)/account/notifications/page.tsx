import { NotificationSettings } from "@/features/account/notification-settings";
import { getNotificationPreferences } from "@/server/account/account";
import { requireUser } from "@/server/auth/session";

export const metadata = { title: "Notifications · Account settings · PTM" };

export default async function AccountNotifications() {
  const initial = await getNotificationPreferences(await requireUser());
  return (
    <section aria-labelledby="account-notifications" className="max-w-xl">
      <h2 id="account-notifications" className="m-0 mb-3 text-[13px] font-medium text-fg">
        Notifications
      </h2>
      <NotificationSettings initial={initial} />
    </section>
  );
}
