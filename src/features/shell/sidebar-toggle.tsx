"use client";

import { useEffect } from "react";
import { PanelLeft } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { SearchButton } from "@/features/search/command-palette";
import { toggleSidebar } from "./preferences";

/** Hides the sidebar. Lives in the sidebar header. */
export function HideSidebarButton() {
  return (
    <IconButton label="Hide sidebar ([)" onClick={toggleSidebar}>
      <PanelLeft size={18} strokeWidth={1.75} />
    </IconButton>
  );
}

/** Shows the sidebar again, next to a search button (the sidebar's own is hidden with it). Rendered in page headers, and visible only while the sidebar is hidden. */
export function ShowSidebarButton({ className }: { className?: string }) {
  // The wrapper does the hiding: IconButton sets its own display, which would win over `hidden`.
  return (
    <span className={cn("hidden sidebar-closed:inline-flex", className)}>
      <IconButton label="Show sidebar ([)" onClick={toggleSidebar}>
        <PanelLeft size={18} strokeWidth={1.75} />
      </IconButton>
      <SearchButton />
    </span>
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
