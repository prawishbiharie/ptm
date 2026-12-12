import { cn } from "@/lib/cn";
import type { LabelSummary } from "@/lib/labels";
import { toneClass } from "./tone";

/** A label as a small tinted pill. The name is always written out, so color is never the only signal. */
export function LabelChip({ label, className }: { label: Pick<LabelSummary, "name" | "color">; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 max-w-[9rem] flex-none items-center rounded-full px-2 text-xs", toneClass[label.color], className)}>
      <span className="truncate">{label.name}</span>
    </span>
  );
}

/** The first few labels as chips, then "+N" for the rest (the full list is in the tooltip). Renders nothing without labels. */
export function LabelChips({ labels, max = 2, className, chipClassName }: { labels: LabelSummary[]; max?: number; className?: string; chipClassName?: string }) {
  if (labels.length === 0) return null;
  const rest = labels.slice(max);
  return (
    <span className={cn("flex min-w-0 items-center gap-1", className)}>
      {labels.slice(0, max).map((label) => (
        <LabelChip key={label.uuid} label={label} className={chipClassName} />
      ))}
      {rest.length > 0 && (
        <span
          className="inline-flex h-5 flex-none items-center rounded-full bg-neutral-tint px-1.5 text-xs text-fg-2"
          title={rest.map((l) => l.name).join(", ")}
        >
          +{rest.length}
        </span>
      )}
    </span>
  );
}
