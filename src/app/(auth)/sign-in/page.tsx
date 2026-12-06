import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/session";
import { SignInForm } from "./sign-in-form";

export const metadata = { title: "Sign in · PTM" };

async function Gate() {
  if (await getCurrentUser()) redirect("/");
  return <SignInForm />;
}

export default function SignInPage() {
  return (
    <Suspense>
      <Gate />
    </Suspense>
  );
}
