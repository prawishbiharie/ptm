import { DeleteAccount } from "@/features/account/delete-account";
import { deletionBlockers, getTwoFactorEnabled, workspacesDeletedWithAccount } from "@/server/account/account";
import { requireUser } from "@/server/auth/session";

export const metadata = { title: "Delete account · Account settings · PTM" };

export default async function AccountDelete() {
  const user = await requireUser();
  const [blockers, deletedWithYou, twoFactorEnabled] = await Promise.all([
    deletionBlockers(user),
    workspacesDeletedWithAccount(user),
    getTwoFactorEnabled(user),
  ]);
  return <DeleteAccount blockers={blockers.map((b) => b.workspace)} deletedWithYou={deletedWithYou} twoFactor={twoFactorEnabled} />;
}
