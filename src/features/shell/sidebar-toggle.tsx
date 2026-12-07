"use client";

import { useEffect } from "react";
import { Menu, PanelLeft, X } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useUnreadCount } from "@/features/notifications/unread";
import { SearchButton } from "@/features/search/command-palette";
import { setDrawerOpen, toggleSidebar } from "./preferences";

/** Hides the sidebar. Lives in the sidebar header. */
export function HideSidebarButton() {
  // On a phone the same spot closes the drawer.
  return (
    <>
      <span className="max-md:hidden">
        <IconButton label="Hide sidebar ([)" onClick={toggleSidebar}>
          <PanelLeft size={18} strokeWidth={1.75} />
        </IconButton>
      </span>
      <span className="md:hidden">
        <IconButton label="Close menu" onClick={() => setDrawerOpen(false)}>
          <X size={20} strokeWidth={1.75} />
        </IconButton>
      </span>
    </>
  );
}

/** Shows the sidebar again, next to a search button (the sidebar's own is hidden with it). Rendered in page headers, and visible only while the sidebar is hidden. */
export function ShowSidebarButton({ className }: { className?: string }) {
  const unread = useUnreadCount();
  // The bell is inside the sidebar, so while the sidebar is out of sight a dot says something is waiting.
  const hint = unread > 0 ? `, ${unread} unread ${unread === 1 ? "notification" : "notifications"}` : "";
  const dot = unread > 0 && (
    <span aria-hidden="true" className="pointer-events-none absolute right-1 top-1 size-2.5 rounded-full bg-accent ring-2 ring-s1" />
  );
  // The wrappers do the hiding: IconButton sets its own display, which would win over `hidden`.
  // On a phone the button opens the drawer instead, and search lives in the bottom bar.
  return (
    <>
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

/** Global shortcuts for the shell: `[` and Ctrl or Cmd+B toggle the sidebar (never while typing). */
export function ShellShortcuts() {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = !!target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        toggleSidebar();
      } else if (event.key === "[" && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        toggleSidebar();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  return null;
}
