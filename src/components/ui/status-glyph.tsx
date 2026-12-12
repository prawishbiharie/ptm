import { cn } from "@/lib/cn";
import type { StatusCategory } from "@/lib/task-fields";

const colorClass: Record<StatusCategory, string> = {
  not_started: "text-fg-3",
  active: "text-accent",
  done: "text-success",
  canceled: "text-fg-3",
};

export const statusCategoryLabel: Record<StatusCategory, string> = {
  not_started: "Not started",
  active: "Active",
  done: "Done",
  canceled: "Canceled",
};

/**
 * The status icon. The shape alone tells the category (never color alone):
 * empty ring, ring with dot, filled check, ring with x. When a project has several Active statuses, `progress` (0 to 1,
 * see `statusProgress`) fills that much of the ring like a pie, so the later ones look further along.
 * Decorative by default; pair it with the status name as text or pass `label`.
 */
export function StatusGlyph({
  category,
  progress,
  size = 16,
  label,
  className,
}: {
  category: StatusCategory;
  progress?: number;
  size?: number;
  label?: string;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("flex-none", colorClass[category], className)}
    >
      {category === "done" ? (
        <>
          <circle cx="8" cy="8" r="7" fill="currentColor" />
          <path
            d="M4.8 8.2l2.2 2.2 4.2-4.4"
            stroke="var(--check)"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <circle cx="8" cy="8" r="6.25" stroke="currentColor" strokeWidth="1.5" />
          {category === "active" && (progress === undefined ? <circle cx="8" cy="8" r="2.6" fill="currentColor" /> : <path d={pie(progress)} fill="currentColor" />)}
          {category === "canceled" && (
            <path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          )}
        </>
      )}
    </svg>
  );
}

/** A pie slice inside the ring, starting at 12 o'clock and going clockwise. */
function pie(fraction: number) {
  const r = 4;
  const angle = Math.min(Math.max(fraction, 0.05), 0.95) * 2 * Math.PI;
  const x = 8 + r * Math.sin(angle);
  const y = 8 - r * Math.cos(angle);
  return `M8 8 L8 ${8 - r} A${r} ${r} 0 ${fraction > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`;
}
