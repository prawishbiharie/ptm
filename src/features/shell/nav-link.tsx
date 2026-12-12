"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

/** A sidebar row that links somewhere and highlights when that page is open. */
export function NavLink({
  href,
  prefix = false,
  className,
  children,
}: {
  href: string;
  /** Also highlight on pages below `href` (a list and its detail pages). */
  prefix?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const active = pathname === href || (prefix && pathname.startsWith(`${href}/`));
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px]",
        active ? "bg-neutral-tint font-medium text-fg" : "text-fg-2 hover:bg-hover hover:text-fg",
        className,
      )}
    >
      {children}
    </Link>
  );
}
