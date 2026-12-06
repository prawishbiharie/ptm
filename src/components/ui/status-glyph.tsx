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
 * empty ring, ring with dot, filled check, ring with x.
 * Decorative by default; pair it with the status name as text or pass `label`.
 */
export function StatusGlyph({
  category,
  size = 16,
  label,
  className,
}: {
  category: StatusCategory;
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
          {category === "active" && <circle cx="8" cy="8" r="2.6" fill="currentColor" />}
          {category === "canceled" && (
            <path d="M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          )}
        </>
      )}
    </svg>
  );
}
