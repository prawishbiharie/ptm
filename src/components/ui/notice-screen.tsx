import Link from "next/link";
import { cn } from "@/lib/cn";

/** Link styles that match the buttons, for screens that sit outside the app (no client code needed). */
export const noticeLinkPrimary =
  "inline-flex h-9 items-center justify-center rounded-control bg-accent px-4 text-sm font-medium text-accent-fg hover:opacity-90";
export const noticeLinkSecondary =
  "inline-flex h-9 items-center justify-center rounded-control border border-line bg-neutral-tint px-4 text-sm font-medium text-fg hover:border-line-strong";

/**
 * A full-page message for places outside the signed-in app: a page that does not exist, or something that broke.
 * Same card as the sign-in pages, so it looks like part of the product even with nothing else loaded.
 */
export function NoticeScreen({
  title,
  description,
  reference,
  children,
}: {
  title: string;
  description: string;
  /** An error reference people can quote; it matches the line in the server log. */
  reference?: string;
  children?: React.ReactNode;
}) {
  return (
    <main className="flex min-h-dvh flex-1 items-center justify-center bg-s0 px-4 py-12">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-6 flex items-center justify-center gap-2.5 outline-none">
          <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-sm font-semibold text-accent-fg">P</span>
          <span className="text-lg font-medium text-fg">PTM</span>
        </Link>
        <div className="rounded-dialog border border-line bg-s1 p-7">
          <h1 className="text-xl font-medium text-fg">{title}</h1>
          <p className="mt-2 text-[13px] text-fg-2">{description}</p>
          {reference && <p className={cn("mt-3 text-xs text-fg-3")}>Reference: <span className="font-mono">{reference}</span></p>}
          {children && <div className="mt-5 flex flex-wrap gap-2">{children}</div>}
        </div>
      </div>
    </main>
  );
}
