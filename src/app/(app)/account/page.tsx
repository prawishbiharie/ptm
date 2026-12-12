import Link from "next/link";
import { SettingsSection } from "@/features/settings/settings-section";
import { EmailSection } from "@/features/account/email-section";
import { ProfileForm } from "@/features/account/profile-form";
import { requireUser } from "@/server/auth/session";

export const metadata = { title: "Account settings · PTM" };

export default async function AccountSettings() {
  const user = await requireUser();
  return (
    <>
      <SettingsSection first id="account-name" title="Name" description="Shown to the people in your Workspaces: on tasks, comments and the Members page.">
        <ProfileForm name={user.name} />
      </SettingsSection>
      <SettingsSection id="account-email" title="Email" description="You sign in with this address, and it is where password resets and invitations go.">
        <EmailSection email={user.email} verified={user.emailVerified} />
      </SettingsSection>
      <p className="m-0 flex gap-4 border-t border-line pt-5 text-[13px] text-fg-3">
        <Link href="/terms" className="hover:text-fg hover:underline">
          Terms of Use
        </Link>
        <Link href="/privacy" className="hover:text-fg hover:underline">
          Privacy Policy
        </Link>
      </p>
    </>
  );
}
