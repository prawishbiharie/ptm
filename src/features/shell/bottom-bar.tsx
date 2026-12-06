"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FolderKanban, Plus, Search, SquareCheckBig } from "lucide-react";
import { cn } from "@/lib/cn";
import { useCommandPalette } from "@/features/search/command-palette";
import { useQuickAdd } from "@/features/tasks/quick-add";

const itemClass = "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] outline-none focus-visible:bg-hover";

/**
 * The phone's bottom bar: My Tasks, Projects, the one primary "+" (quick-add) and Search.
 * Hidden from 768 px up, where the sidebar does these jobs.
 */
export function BottomBar() {
  const pathname = usePathname();
  const quickAdd = useQuickAdd();
  const palette = useCommandPalette();
  const inProjects = pathname === "/projects" || pathname.startsWith("/projects/");

  return (
    <nav
      aria-label="Main"
      className="flex flex-none items-stretch border-t border-line bg-s0 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <Link href="/my-tasks" aria-current={pathname === "/my-tasks" ? "page" : undefined} className={cn(itemClass, pathname === "/my-tasks" ? "text-accent-text" : "text-fg-2")}>
        <SquareCheckBig size={22} strokeWidth={1.75} aria-hidden="true" />
        My Tasks
      </Link>
      <Link href="/projects" aria-current={pathname === "/projects" ? "page" : undefined} className={cn(itemClass, inProjects ? "text-accent-text" : "text-fg-2")}>
        <FolderKanban size={22} strokeWidth={1.75} aria-hidden="true" />
        Projects
      </Link>
      <div className="flex flex-1 items-center justify-center">
        <button
          type="button"
          aria-label="New task"
          onClick={() => quickAdd.open()}
          className="inline-flex size-12 items-center justify-center rounded-2xl bg-accent text-accent-fg outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        >
          <Plus size={24} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
      <button type="button" onClick={palette.open} className={cn(itemClass, "text-fg-2")}>
        <Search size={22} strokeWidth={1.75} aria-hidden="true" />
        Search
      </button>
    </nav>
  );
}
