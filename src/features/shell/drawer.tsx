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
        className="fixed inset-0 z-30 hidden bg-black/40 max-md:drawer-open:block"
      />
      <aside
        aria-label="Sidebar"
        onClick={(event) => {
          // Menus (Workspace, account) keep the drawer; plain links and buttons close it.
          const hit = (event.target as HTMLElement).closest("a, button");
          if (hit && !hit.hasAttribute("aria-haspopup")) setDrawerOpen(false);
        }}
        className="hidden w-[232px] flex-none flex-col border-r border-line bg-s0 p-3 md:flex md:sidebar-closed:hidden max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:w-[300px] max-md:max-w-[85vw] max-md:pt-[max(0.75rem,env(safe-area-inset-top))] max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))] max-md:shadow-xl max-md:shadow-black/20 max-md:drawer-open:flex"
      >
        {children}
      </aside>
    </>
  );
}
