"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { restoreWorkspaceAction } from "./actions";
import { safe } from "@/lib/safe-action";

/** Restores one deleted Workspace and opens it. A failure (too many Workspaces, window over) is shown next to the button. */
export function RestoreWorkspaceButton({ uuid, name }: { uuid: string; name: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        disabled={pending}
        aria-label={`Restore ${name}`}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await safe(restoreWorkspaceAction)(uuid);
            if (result && !result.ok) setError(result.error);
          });
        }}
      >
        {pending ? "Restoring…" : "Restore"}
      </Button>
      <p role="status" className="m-0 max-w-56 text-right text-xs text-danger-text empty:hidden">
        {error}
      </p>
    </div>
  );
}
