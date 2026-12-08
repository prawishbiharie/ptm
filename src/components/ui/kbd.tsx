import { cn } from "@/lib/cn";

/** A keyboard key hint, e.g. <Kbd>Ctrl K</Kbd>. Hidden on touch screens, where there is no keyboard to press it on. */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd className={cn("pointer-coarse:hidden rounded border border-line-strong px-1.5 font-mono text-[11px] leading-5 text-fg-3", className)}>{children}</kbd>
  );
}
