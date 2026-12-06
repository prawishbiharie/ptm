"use client";

import { useEffect } from "react";
import { Menu, PanelLeft, X } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";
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
  // The wrappers do the hiding: IconButton sets its own display, which would win over `hidden`.
  // On a phone the button opens the drawer instead, and search lives in the bottom bar.
  return (
    <>
      <span className={cn("hidden md:sidebar-closed:inline-flex", className)}>
        <IconButton label="Show sidebar ([)" onClick={toggleSidebar}>
          <PanelLeft size={18} strokeWidth={1.75} />
        </IconButton>
        <SearchButton />
      </span>
      <span className={cn("inline-flex md:hidden", className)}>
        <IconButton label="Open menu" onClick={() => setDrawerOpen(true)}>
          <Menu size={20} strokeWidth={1.75} />
        </IconButton>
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
