import { Calendar } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDue, formatFullDate, type DueTone } from "@/lib/dates";

const toneClass: Record<DueTone, string> = {
  overdue: "bg-danger-tint text-danger-text",
  today: "bg-warning-tint text-warning-text",
  neutral: "text-fg-2",
};

/** Due-date chip: red tint when overdue, amber when due today, plain otherwise. `today` is "YYYY-MM-DD". */
export function DueChip({ date, today, className }: { date: string; today: string; className?: string }) {
  const { label, tone } = formatDue(date, today);
  return (
    <span title={formatFullDate(date)} className={cn("inline-flex flex-none items-center gap-1 rounded-md px-1.5 py-0.5 text-xs", toneClass[tone], className)}>
      <Calendar size={12} strokeWidth={1.75} aria-hidden="true" />
      {tone === "overdue" && <span className="sr-only">Overdue, </span>}
      {label}
    </span>
  );
}
