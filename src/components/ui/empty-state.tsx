import { cn } from "@/lib/cn";

/** A calm empty screen: a message, a hint, and optionally one action. No illustrations. */
export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-1 flex-col items-center justify-center gap-1.5 px-6 py-16 text-center", className)}>
      {icon && <div className="mb-1 text-success">{icon}</div>}
      <h2 className="text-[15px] font-medium text-fg">{title}</h2>
      {description && <p className="max-w-sm text-[13px] text-fg-2">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
