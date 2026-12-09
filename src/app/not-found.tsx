import Link from "next/link";
import { NoticeScreen, noticeLinkPrimary } from "@/components/ui/notice-screen";

export const metadata = { title: "Page not found · PTM" };

/** Any address that does not exist, for signed-out visitors and signed-in people alike. */
export default function NotFound() {
  return (
    <NoticeScreen title="Page not found" description="This page does not exist, or the link is out of date.">
      <Link href="/" className={noticeLinkPrimary}>
        Go to PTM
      </Link>
    </NoticeScreen>
  );
}
