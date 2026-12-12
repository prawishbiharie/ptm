"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Menu, PanelLeft, X } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useUnreadCount } from "@/features/notifications/unread";
import { SearchButton } from "@/features/search/command-palette";
import { setDrawerOpen, toggleSidebar } from "./preferences";

/** Closes the phone drawer. Lives in the sidebar header; on a wider screen the sidebar's toggle is in the page header (see SidebarToggle). */
export function CloseMenuButton() {
  return (
    <span className="md:hidden">
      <IconButton label="Close menu" onClick={() => setDrawerOpen(false)}>
        <X size={20} strokeWidth={1.75} />
      </IconButton>
    </span>
  );
}

/**
 * The sidebar's one toggle, rendered in every page header. From 768 px up it hides or shows the sidebar and stays in the same place
 * either way; while the sidebar is hidden a search button joins it (the sidebar's own search is hidden with it). On a phone it opens the drawer.
 */
export function SidebarToggle({ className }: { className?: string }) {
  const unread = useUnreadCount();
  // The bell is inside the sidebar, so while the sidebar is out of sight a dot says something is waiting.
  const hint = unread > 0 ? `, ${unread} unread ${unread === 1 ? "notification" : "notifications"}` : "";
  const dot = unread > 0 && (
    <span aria-hidden="true" className="pointer-events-none absolute right-1 top-1 size-2.5 rounded-full bg-accent ring-2 ring-s1" />
  );
  // The wrappers do the hiding: IconButton sets its own display, which would win over `hidden`.
  // Which label shows follows the saved sidebar state, which is on the page before first paint, so there is no flash.
  return (
    <>
      <span className={cn("hidden md:inline-flex md:sidebar-closed:hidden", className)}>
        <IconButton label="Hide sidebar ([)" onClick={toggleSidebar}>
          <PanelLeft size={18} strokeWidth={1.75} />
        </IconButton>
      </span>
      <span className={cn("hidden md:sidebar-closed:inline-flex", className)}>
        <span className="relative inline-flex">
          <IconButton label={`Show sidebar ([)${hint}`} onClick={toggleSidebar}>
            <PanelLeft size={18} strokeWidth={1.75} />
          </IconButton>
          {dot}
        </span>
        <SearchButton />
      </span>
      <span className={cn("inline-flex md:hidden", className)}>
        <span className="relative inline-flex">
          <IconButton label={`Open menu${hint}`} onClick={() => setDrawerOpen(true)}>
            <Menu size={20} strokeWidth={1.75} />
          </IconButton>
          {dot}
        </span>
      </span>
    </>
  );
}

/** Global shortcuts for the shell: `[` and Ctrl or Cmd+B toggle the sidebar, `M` opens My Tasks, `L` the Calendar, `I` the Inbox, `P` All projects, `/` Search (single keys never while typing or with a dialog open). */
export function ShellShortcuts() {
  const router = useRouter();
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        toggleSidebar();
      } else if (event.key === "[" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        toggleSidebar();
      } else if (event.key.toLowerCase() === "m" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
        if (document.querySelector('[role="dialog"], [role="menu"]')) return;
        router.push("/my-tasks");
      } else if (!typing && !event.metaKey && !event.ctrlKey && !event.altKey && !(event.shiftKey && event.key !== "/")) {
        const destination = ({ l: "/calendar", i: "/inbox", p: "/projects", "/": "/search" } as Record<string, string>)[event.key.toLowerCase()];
        if (!destination) return;
        if (document.querySelector('[role="dialog"], [role="menu"]')) return;
        // "/" is a character in some layouts and a browser quick-find in Firefox; it is ours here.
        if (event.key === "/") event.preventDefault();
        router.push(destination);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router]);
  return null;
}
