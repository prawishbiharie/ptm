"use client";

import { useRouter } from "next/navigation";
import { startTransition } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { noticeLinkPrimary } from "@/components/ui/notice-screen";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";

/** A page inside the app failed to load. The sidebar stays, so people can go elsewhere or try again. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  return (
    <div className="flex h-full flex-col px-8 pt-6 @max-[600px]:px-5">
      <SidebarToggle className="-ml-2 self-start" />
      <EmptyState
        title="Something went wrong"
        description={error.digest ? `This page could not be shown. If it keeps happening, tell us the reference ${error.digest}.` : "This page could not be shown."}
        action={
          <button
            type="button"
            className={noticeLinkPrimary}
            onClick={() =>
              startTransition(() => {
                router.refresh();
                reset();
              })
            }
          >
            Try again
          </button>
        }
      />
    </div>
  );
}
