import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";
import { SidebarToggle } from "./sidebar-toggle";

/**
 * The title row every page starts with: the sidebar toggle, the page's icon (the same one its menu entry uses), the title, and
 * optional actions on the right. One component so every page looks and spaces the same.
 */
export function PageTitle({
  icon: Icon,
  children,
  actions,
  className,
}: {
  icon: LucideIcon;
  children: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-5 flex items-center gap-3", className)}>
      <SidebarToggle className="-ml-2" />
      <Icon size={20} strokeWidth={1.75} className="flex-none text-fg-2" aria-hidden="true" />
      <h1 className="min-w-0 truncate text-xl font-medium text-fg">{children}</h1>
      {actions && <div className="ml-auto flex flex-none items-center gap-2">{actions}</div>}
    </div>
  );
}
