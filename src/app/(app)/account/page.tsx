import Link from "next/link";
import { EmailSection } from "@/features/account/email-section";
import { EmailNotifications } from "@/features/account/email-notifications";
import { DeleteAccount } from "@/features/account/delete-account";
import { Devices } from "@/features/account/devices";
import { TwoFactor } from "@/features/account/two-factor";
import { PasswordForm } from "@/features/account/password-form";
import { ProfileForm } from "@/features/account/profile-form";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";
import { deletionBlockers, getEmailNotifications, getTwoFactorEnabled, listDevices, workspacesDeletedWithAccount } from "@/server/account/account";
import { requireUser } from "@/server/auth/session";

export const metadata = { title: "Account settings · PTM" };

export default async function AccountSettings() {
  const user = await requireUser();
  const [devices, blockers, deletedWithYou, emailNotifications, twoFactorEnabled] = await Promise.all([
    listDevices(user),
    deletionBlockers(user),
    workspacesDeletedWithAccount(user),
    getEmailNotifications(user),
    getTwoFactorEnabled(user),
  ]);

  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <div className="mb-6 flex items-center gap-3">
        <SidebarToggle className="-ml-2" />
        <h1 className="text-xl font-medium text-fg">Account settings</h1>
      </div>
      <ProfileForm name={user.name} />
      <div className="mt-5">
        <EmailSection email={user.email} verified={user.emailVerified} />
      </div>

      <section aria-labelledby="account-password" className="mt-8 max-w-xl border-t border-line pt-5">
        <h2 id="account-password" className="m-0 mb-3 text-[13px] font-medium text-fg">
          Password
        </h2>
        <PasswordForm />
      </section>

      <section aria-labelledby="account-two-factor" className="mt-8 max-w-xl border-t border-line pt-5">
        <h2 id="account-two-factor" className="m-0 mb-3 text-[13px] font-medium text-fg">
          Two-factor authentication
        </h2>
        <TwoFactor enabled={twoFactorEnabled} />
      </section>

      <section aria-labelledby="account-notifications" className="mt-8 max-w-xl border-t border-line pt-5">
        <h2 id="account-notifications" className="m-0 mb-3 text-[13px] font-medium text-fg">
          Notifications
        </h2>
        <EmailNotifications initial={emailNotifications} />
      </section>

      <section aria-labelledby="account-devices" className="mt-8 max-w-xl border-t border-line pt-5">
        <h2 id="account-devices" className="m-0 mb-1 text-[13px] font-medium text-fg">
          Where you are signed in
        </h2>
        <p className="mb-3 mt-0 text-[13px] text-fg-3">Sign out of a device you no longer use or do not recognize.</p>
        <Devices devices={devices} />
      </section>

      <DeleteAccount blockers={blockers.map((b) => b.workspace)} deletedWithYou={deletedWithYou} twoFactor={twoFactorEnabled} />

      <p className="mt-8 flex max-w-xl gap-4 border-t border-line pt-5 text-[13px] text-fg-3">
        <Link href="/terms" className="hover:text-fg hover:underline">
          Terms of Use
        </Link>
        <Link href="/privacy" className="hover:text-fg hover:underline">
          Privacy Policy
        </Link>
      </p>
    </div>
  );
}
