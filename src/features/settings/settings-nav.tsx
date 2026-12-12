"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

/** The sections of a settings area (Workspace or Account). Which ones are listed can depend on the person's role (the layout decides). */
export function SettingsNav({ items, label = "Workspace settings" }: { items: { href: string; label: string; danger?: boolean }[]; label?: string }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label={label}
      className="flex w-44 flex-none flex-col gap-0.5 @max-[760px]:w-auto @max-[760px]:flex-row @max-[760px]:gap-1 @max-[760px]:overflow-x-auto @max-[760px]:border-b @max-[760px]:border-line @max-[760px]:pb-2"
    >
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "touch-target flex-none whitespace-nowrap rounded-control px-2.5 py-1.5 text-[13px] outline-none focus-visible:outline-2 focus-visible:outline-accent",
              active ? "bg-accent-tint text-accent-text" : item.danger ? "text-danger-text hover:bg-hover" : "text-fg-2 hover:bg-hover hover:text-fg",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
