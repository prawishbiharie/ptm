"use client";

import { Tabs as BaseTabs } from "@base-ui/react/tabs";
import { cn } from "@/lib/cn";

export const Tabs = BaseTabs.Root;

/** The row of tabs: underline style, matching the page header's view tabs. */
export function TabsList({ className, ...props }: React.ComponentProps<typeof BaseTabs.List>) {
  return <BaseTabs.List {...props} className={cn("flex gap-5", className as string | undefined)} />;
}

export function TabsTab({ className, ...props }: React.ComponentProps<typeof BaseTabs.Tab>) {
  return (
    <BaseTabs.Tab
      {...props}
      className={cn(
        "touch-target -mb-px flex h-[42px] flex-none items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent text-sm text-fg-2 transition-colors hover:text-fg",
        "data-[active]:border-accent data-[active]:font-medium data-[active]:text-fg",
        className as string | undefined,
      )}
    />
  );
}

export function TabsPanel({ className, ...props }: React.ComponentProps<typeof BaseTabs.Panel>) {
  return <BaseTabs.Panel {...props} className={cn("outline-none", className as string | undefined)} />;
}
