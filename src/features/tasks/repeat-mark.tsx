import { Repeat } from "lucide-react";
import { describeRecurrence, type Recurrence } from "@/lib/recurrence";

/** A small repeat icon beside the due date of a repeating task; its tooltip says how it repeats. Nothing for other tasks. */
export function RepeatMark({ rule, due }: { rule: Recurrence | null; due: string | null }) {
  if (!rule) return null;
  const text = describeRecurrence(rule, due);
  return (
    <span title={text} className="flex flex-none text-fg-3">
      <Repeat size={12} strokeWidth={1.75} aria-hidden="true" />
      <span className="sr-only">{text}</span>
    </span>
  );
}
