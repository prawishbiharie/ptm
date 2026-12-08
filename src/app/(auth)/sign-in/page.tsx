import { Suspense } from "react";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/safe-next";
import { getCurrentUser } from "@/server/auth/session";
import { SignInForm } from "./sign-in-form";

export const metadata = { title: "Sign in · PTM" };

async function Gate({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const params = await searchParams;
  const next = safeNext(params.next);
  if (await getCurrentUser()) redirect(next);
  return <SignInForm next={next === "/" ? undefined : next} justReset={params.reset === "1"} />;
}

export default function SignInPage(props: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  return (
    <Suspense>
      <Gate searchParams={props.searchParams} />
    </Suspense>
  );
}
