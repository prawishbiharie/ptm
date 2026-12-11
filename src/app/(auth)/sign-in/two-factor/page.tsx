import { Suspense } from "react";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/safe-next";
import { getCurrentUser } from "@/server/auth/session";
import { TwoFactorForm } from "./two-factor-form";

export const metadata = { title: "Two-factor sign-in · PTM" };

/** The second step of signing in. Without the short-lived cookie the password step leaves, the form's first try says to start again. */
async function Gate({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getCurrentUser()) redirect(next);
  return <TwoFactorForm next={next === "/" ? undefined : next} />;
}

export default function TwoFactorPage(props: { searchParams: Promise<{ next?: string }> }) {
  return (
    <Suspense>
      <Gate searchParams={props.searchParams} />
    </Suspense>
  );
}
