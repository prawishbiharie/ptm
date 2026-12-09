"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { startTransition } from "react";
import { NoticeScreen, noticeLinkPrimary, noticeLinkSecondary } from "@/components/ui/notice-screen";

/** Something threw while a page outside the app (sign-in, an invitation, the legal pages) was loading. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  return (
    <NoticeScreen title="Something went wrong" description="This page could not be shown. Try again; if it keeps happening, tell us the reference below." reference={error.digest}>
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
      <Link href="/" className={noticeLinkSecondary}>
        Go to PTM
      </Link>
    </NoticeScreen>
  );
}
