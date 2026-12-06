import { Suspense } from "react";
import Link from "next/link";
import { roleLabel } from "@/lib/roles";
import { getCurrentUser } from "@/server/auth/session";
import { previewInvitation } from "@/server/workspaces/invitations";
import { signOutAction } from "../../actions";
import { AcceptButton } from "./accept-button";

export const metadata = { title: "Invitation · PTM" };

const closedText = {
  expired: "This invitation has expired. Ask the person who invited you for a new link.",
  revoked: "This invitation was withdrawn. Ask the person who invited you for a new link.",
  accepted: "This invitation was already used.",
} as const;

async function Invite({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [invite, user] = await Promise.all([previewInvitation(token), getCurrentUser()]);

  if (!invite || invite.state !== "valid") {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-medium text-fg">Invitation not available</h1>
        <p className="text-[13px] text-fg-2">{invite && invite.state !== "valid" ? closedText[invite.state] : "This invitation link is not valid."}</p>
        <Link href="/" className="text-[13px] font-medium text-accent-text hover:underline">
          Go to PTM
        </Link>
      </div>
    );
  }

  const next = encodeURIComponent(`/invite/${token}`);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-medium text-fg">Join {invite.workspaceName}</h1>
      <p className="text-[13px] text-fg-2">
        {invite.invitedBy} invited {invite.email} to join as {roleLabel[invite.role]}.
      </p>
      {!user ? (
        <>
          <p className="text-[13px] text-fg-2">Sign in or create an account with {invite.email} to accept.</p>
          <Link
            href={`/sign-up?next=${next}`}
            className="inline-flex h-9 w-full items-center justify-center rounded-control bg-accent text-sm font-medium text-accent-fg hover:opacity-90"
          >
            Create an account
          </Link>
          <p className="text-center text-[13px] text-fg-2">
            Already have one?{" "}
            <Link href={`/sign-in?next=${next}`} className="font-medium text-accent-text hover:underline">
              Sign in
            </Link>
          </p>
        </>
      ) : user.email.trim().toLowerCase() === invite.email ? (
        <AcceptButton token={token} workspaceName={invite.workspaceName} />
      ) : (
        <>
          <p role="alert" className="rounded-lg bg-danger-tint px-3 py-2 text-[13px] text-danger-text">
            You are signed in as {user.email}. This invitation is for {invite.email}.
          </p>
          <form action={signOutAction}>
            <button type="submit" className="text-[13px] font-medium text-accent-text hover:underline">
              Sign out, then open the link again
            </button>
          </form>
        </>
      )}
    </div>
  );
}

export default function Page(props: { params: Promise<{ token: string }> }) {
  return (
    <Suspense>
      <Invite params={props.params} />
    </Suspense>
  );
}
