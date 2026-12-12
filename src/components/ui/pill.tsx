import { cn } from "@/lib/cn";
import type { StatusCategory } from "@/lib/task-fields";
import { StatusGlyph } from "./status-glyph";
import { toneClass, type Tone } from "./tone";

const categoryTone: Record<StatusCategory, Tone> = {
  not_started: "neutral",
  active: "accent",
  done: "success",
  canceled: "neutral",
};

/** Tinted rounded pill. Use `StatusPill` and `LabelPill` for the common cases. */
export function Pill({
  tone = "neutral",
  className,
  children,
}: {
  tone?: Tone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs", toneClass[tone], className)}>
      {children}
    </span>
  );
}

/** A status as a pill: glyph plus the status name. Canceled is struck through. */
export function StatusPill({ category, name, progress }: { category: StatusCategory; name: string; progress?: number }) {
  return (
    <Pill tone={categoryTone[category]} className="pl-2">
      <StatusGlyph category={category} progress={progress} size={13} />
      <span className={category === "canceled" ? "line-through" : undefined}>{name}</span>
    </Pill>
  );
}

/** A label: small tinted rounded rectangle. */
export function LabelPill({ name, tone = "neutral" }: { name: string; tone?: Tone }) {
  return <span className={cn("inline-flex flex-none items-center rounded-md px-2 py-0.5 text-xs", toneClass[tone])}>{name}</span>;
}
