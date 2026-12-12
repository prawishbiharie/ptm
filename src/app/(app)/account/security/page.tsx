import { SettingsSection } from "@/features/settings/settings-section";
import { Devices } from "@/features/account/devices";
import { PasswordForm } from "@/features/account/password-form";
import { TwoFactor } from "@/features/account/two-factor";
import { getTwoFactorEnabled, listDevices } from "@/server/account/account";
import { requireUser } from "@/server/auth/session";

export const metadata = { title: "Security · Account settings · PTM" };

export default async function AccountSecurity() {
  const user = await requireUser();
  const [devices, twoFactorEnabled] = await Promise.all([listDevices(user), getTwoFactorEnabled(user)]);
  return (
    <>
      <SettingsSection first id="account-password" title="Password">
        <PasswordForm />
      </SettingsSection>
      <SettingsSection id="account-two-factor" title="Two-factor authentication">
        <TwoFactor enabled={twoFactorEnabled} />
      </SettingsSection>
      <SettingsSection id="account-devices" title="Where you are signed in" description="Sign out of a device you no longer use or do not recognize.">
        <Devices devices={devices} />
      </SettingsSection>
    </>
  );
}
