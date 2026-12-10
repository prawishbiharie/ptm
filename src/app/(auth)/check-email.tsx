/** Shown instead of the form once a confirmation link was emailed: after sign-up, or when signing in to an unconfirmed account. */
export function CheckEmail({ email, after }: { email: string; after: "sign-up" | "sign-in" }) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-medium text-fg">Check your inbox</h1>
      <p role="status" className="text-[13px] text-fg-2">
        We sent a link to <span className="font-medium text-fg">{email}</span>.{" "}
        {after === "sign-up" ? "Open it to confirm your address and finish creating your account." : "Open it to confirm your address and sign in."} The link
        works for 24 hours.
      </p>
      <p className="text-xs text-fg-3">
        No email after a few minutes? Check your spam folder, or sign in with your password to get a new link.
        {after === "sign-up" && " If you already had an account with this address, just sign in."}
      </p>
      {/* A full page load, so the form starts empty again. */}
      <a href="/sign-in" className="text-[13px] font-medium text-accent-text hover:underline">
        Go to sign in
      </a>
    </div>
  );
}
