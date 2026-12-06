import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/server/auth/session";
import { SignUpForm } from "./sign-up-form";

export const metadata = { title: "Create account · PTM" };

async function Gate() {
  if (await getCurrentUser()) redirect("/");
  return <SignUpForm />;
}

export default function SignUpPage() {
  return (
    <Suspense>
      <Gate />
    </Suspense>
  );
}
