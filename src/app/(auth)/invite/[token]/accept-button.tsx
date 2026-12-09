"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { acceptInvitationAction } from "@/features/members/actions";
import { safe } from "@/lib/safe-action";

/** Joins the Workspace; on success the server redirects into it, so only a failure comes back here. */
export function AcceptButton({ token, workspaceName }: { token: string; workspaceName: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div>
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await safe(acceptInvitationAction)(token);
            if (result && !result.ok) setError(result.error);
          })
        }
      >
        {pending ? "Joining…" : `Join ${workspaceName}`}
      </Button>
      <p role="alert" className="mt-3 text-[13px] text-danger-text empty:hidden">
        {error}
      </p>
    </div>
  );
}
