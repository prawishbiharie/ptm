import { cn } from "@/lib/cn";

/** A keyboard key hint, e.g. <Kbd>Ctrl K</Kbd>. */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd className={cn("rounded border border-line-strong px-1.5 font-mono text-[11px] leading-5 text-fg-3", className)}>{children}</kbd>
  );
}
