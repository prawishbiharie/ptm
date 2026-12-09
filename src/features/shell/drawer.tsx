"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { setDrawerOpen } from "./preferences";

/**
 * The frame of the sidebar. From 768 px up it is the plain left column; on a phone it is a drawer
 * that slides over the page. Picking a link or button inside it closes the drawer, and so does a
 * tap on the dimmed page, Escape, or any page change.
 */
export function SidebarFrame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // Any navigation (a link, the Workspace switcher) leaves the drawer behind.
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDrawerOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <div
        aria-hidden="true"
        onClick={() => setDrawerOpen(false)}
        className="invisible fixed inset-0 z-30 bg-black/40 opacity-0 transition-[opacity,visibility] duration-200 ease-out md:hidden max-md:drawer-open:visible max-md:drawer-open:opacity-100"
      />
      {/* Always rendered so it can animate: the width (desktop) or the slide (phone) changes, and `invisible` keeps the hidden sidebar out of the tab order and away from screen readers once the move has finished. */}
      <aside
        aria-label="Sidebar"
        onClick={(event) => {
          // Menus (Workspace, account) keep the drawer; plain links and buttons close it.
          const hit = (event.target as HTMLElement).closest("a, button");
          if (hit && !hit.hasAttribute("aria-haspopup")) setDrawerOpen(false);
        }}
        className="flex flex-none flex-col overflow-hidden transition-[width,translate,visibility,box-shadow] duration-200 ease-out md:w-[256px] md:sidebar-closed:invisible md:sidebar-closed:w-0 max-md:invisible max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:w-[300px] max-md:max-w-[85vw] max-md:-translate-x-full max-md:drawer-open:visible max-md:drawer-open:translate-x-0 max-md:drawer-open:shadow-xl max-md:drawer-open:shadow-black/20"
      >
        <div className="flex min-h-0 w-full flex-1 flex-col border-r border-line bg-s0 p-3 max-md:pt-[max(0.75rem,env(safe-area-inset-top))] max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))] md:w-[256px]">
          {children}
        </div>
      </aside>
    </>
  );
}
