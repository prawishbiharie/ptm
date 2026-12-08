import { Suspense } from "react";
import { peekEmailToken } from "@/lib/email-token";
import { VerifyEmailForm } from "./verify-email-form";

export const metadata = { title: "Confirm your email · PTM", referrer: "no-referrer" };

async function Gate({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = (await searchParams).token ?? "";
  const info = peekEmailToken(token);
  return <VerifyEmailForm token={token} info={info} />;
}

export default function VerifyEmailPage(props: { searchParams: Promise<{ token?: string }> }) {
  return (
    <Suspense>
      <Gate searchParams={props.searchParams} />
    </Suspense>
  );
}
