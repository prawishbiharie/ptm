import { Suspense } from "react";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/safe-next";
import Link from "next/link";
import { getCurrentUser } from "@/server/auth/session";
import { getSignUpPolicy } from "@/server/auth/signup-policy";
import { previewInvitation } from "@/server/workspaces/invitations";
import { SignUpForm } from "./sign-up-form";

export const metadata = { title: "Create account · PTM" };

/** The token of the invitation page a person came from, if `next` is one. */
function inviteToken(next: string) {
  return next.startsWith("/invite/") ? next.slice("/invite/".length) : null;
}

async function Gate({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getCurrentUser()) redirect(next);

  const [policy, token] = [await getSignUpPolicy(), inviteToken(next)];
  const invite = token ? await previewInvitation(token) : null;
  const invited = invite?.state === "valid";

  // By invitation only, and this visitor has no valid invitation link: say so instead of showing a form that cannot work.
  if (!policy.openToAll && !invited) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-medium text-fg">Sign-up is by invitation</h1>
        <p className="text-[13px] text-fg-2">Ask a member of a Workspace to invite you, then open the link in the invitation.</p>
        <Link href="/sign-in" className="text-[13px] font-medium text-accent-text hover:underline">
          Sign in
        </Link>
      </div>
    );
  }
  return <SignUpForm next={next === "/" ? undefined : next} invitedEmail={invited ? invite.email : undefined} />;
}

export default function SignUpPage(props: { searchParams: Promise<{ next?: string }> }) {
  return (
    <Suspense>
      <Gate searchParams={props.searchParams} />
    </Suspense>
  );
}
