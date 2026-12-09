import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";
import { noticeLinkPrimary } from "@/components/ui/notice-screen";
import { SidebarToggle } from "@/features/shell/sidebar-toggle";

export const metadata = { title: "Not found · PTM" };

/** A project or page inside the app that is not there, or that this person cannot open. The sidebar stays. */
export default function AppNotFound() {
  return (
    <div className="flex h-full flex-col px-8 pt-6 @max-[600px]:px-5">
      <SidebarToggle className="-ml-2 self-start" />
      <EmptyState
        title="Not found"
        description="This does not exist, or you do not have access to it. The link may be out of date."
        action={
          <Link href="/projects" className={noticeLinkPrimary}>
            All projects
          </Link>
        }
      />
    </div>
  );
}
