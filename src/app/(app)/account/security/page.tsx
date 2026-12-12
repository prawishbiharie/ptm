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
      <section aria-labelledby="account-password" className="max-w-xl">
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

      <section aria-labelledby="account-devices" className="mt-8 max-w-xl border-t border-line pt-5">
        <h2 id="account-devices" className="m-0 mb-1 text-[13px] font-medium text-fg">
          Where you are signed in
        </h2>
        <p className="mb-3 mt-0 text-[13px] text-fg-3">Sign out of a device you no longer use or do not recognize.</p>
        <Devices devices={devices} />
      </section>
    </>
  );
}
