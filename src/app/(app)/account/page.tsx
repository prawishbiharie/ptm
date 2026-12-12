import Link from "next/link";
import { EmailSection } from "@/features/account/email-section";
import { ProfileForm } from "@/features/account/profile-form";
import { requireUser } from "@/server/auth/session";

export const metadata = { title: "Account settings · PTM" };

export default async function AccountSettings() {
  const user = await requireUser();
  return (
    <>
      <ProfileForm name={user.name} />
      <div className="mt-5">
        <EmailSection email={user.email} verified={user.emailVerified} />
      </div>
      <p className="mt-8 flex max-w-xl gap-4 border-t border-line pt-5 text-[13px] text-fg-3">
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
