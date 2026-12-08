import { Suspense } from "react";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata = { title: "Choose a new password · PTM", referrer: "no-referrer" };

async function Form({ params }: { params: Promise<{ token: string }> }) {
  return <ResetPasswordForm token={(await params).token} />;
}

export default function ResetPasswordPage(props: { params: Promise<{ token: string }> }) {
  return (
    <Suspense>
      <Form params={props.params} />
    </Suspense>
  );
}
