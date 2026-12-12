"use client";

import { Menu as BaseMenu } from "@base-ui/react/menu";
import { Check, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { menuRowClass, surfaceClass } from "./surface";

export const Menu = BaseMenu.Root;

export function MenuTrigger({ className, ...props }: React.ComponentProps<typeof BaseMenu.Trigger>) {
  return <BaseMenu.Trigger {...props} className={className} />;
}

export function MenuContent({
  align = "start",
  side = "bottom",
  anchor,
  className,
  children,
}: {
  align?: "start" | "center" | "end";
  side?: "top" | "bottom" | "left" | "right";
  /** Where to open instead of at the trigger: a point, for a menu opened by a right-click. */
  anchor?: { getBoundingClientRect: () => DOMRect };
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <BaseMenu.Portal>
      <BaseMenu.Positioner side={side} align={align} sideOffset={6} anchor={anchor} className="z-50">
        <BaseMenu.Popup className={cn(surfaceClass, "min-w-52", className)}>{children}</BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  );
}

export function MenuItem({
  shortcut,
  destructive,
  className,
  children,
  ...props
}: React.ComponentProps<typeof BaseMenu.Item> & { shortcut?: string; destructive?: boolean }) {
  return (
    <BaseMenu.Item
      {...props}
      className={cn(menuRowClass, destructive && "text-danger-text data-[highlighted]:text-danger-text", className as string | undefined)}
    >
      {children}
      {shortcut && <span className="ml-auto pl-4 font-mono text-[11px] text-fg-3">{shortcut}</span>}
    </BaseMenu.Item>
  );
}

export function MenuSeparator() {
  return <BaseMenu.Separator className="-mx-1.5 my-1.5 h-px bg-line" />;
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return <div className="px-2.5 pb-1 pt-1.5 text-xs text-fg-3">{children}</div>;
}

/** One choice out of several, with a check on the selected row. */
export function MenuRadioGroup<T extends string>({
  value,
  onValueChange,
  children,
}: {
  value: T;
  onValueChange: (value: T) => void;
  children: React.ReactNode;
}) {
  return (
    <BaseMenu.RadioGroup value={value} onValueChange={(next) => onValueChange(next as T)}>
      {children}
    </BaseMenu.RadioGroup>
  );
}

export function MenuRadioItem({
  value,
  shortcut,
  children,
}: {
  value: string;
  shortcut?: string;
  children: React.ReactNode;
}) {
  return (
    <BaseMenu.RadioItem value={value} closeOnClick className={menuRowClass}>
      {children}
      <span className="ml-auto flex items-center gap-3 pl-4">
        {shortcut && <span className="font-mono text-[11px] text-fg-3">{shortcut}</span>}
        <span className="flex w-3.5 justify-center">
          <BaseMenu.RadioItemIndicator>
            <Check size={14} strokeWidth={2} className="text-accent" aria-hidden="true" />
          </BaseMenu.RadioItemIndicator>
        </span>
      </span>
    </BaseMenu.RadioItem>
  );
}

/** A toggle row (for example a filter option) with a check when on. */
export function MenuCheckboxItem({
  checked,
  onCheckedChange,
  children,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <BaseMenu.CheckboxItem checked={checked} onCheckedChange={onCheckedChange} className={menuRowClass}>
      {children}
      <span className="ml-auto flex w-3.5 justify-center pl-4">
        <BaseMenu.CheckboxItemIndicator>
          <Check size={14} strokeWidth={2} className="text-accent" aria-hidden="true" />
        </BaseMenu.CheckboxItemIndicator>
      </span>
    </BaseMenu.CheckboxItem>
  );
}

/** A menu inside a menu: `MenuSub` holds a `MenuSubTrigger` row and the `MenuSubContent` it opens to the side. */
export const MenuSub = BaseMenu.SubmenuRoot;

export function MenuSubTrigger({ detail, children }: { /** A short note at the right, such as how many choices are on. */ detail?: React.ReactNode; children: React.ReactNode }) {
  return (
    <BaseMenu.SubmenuTrigger className={menuRowClass}>
      {children}
      {detail !== undefined && <span className="ml-auto pl-4 text-xs text-accent">{detail}</span>}
      <ChevronRight size={14} strokeWidth={1.75} className={cn("text-fg-3", detail === undefined ? "ml-auto" : "ml-1.5")} aria-hidden="true" />
    </BaseMenu.SubmenuTrigger>
  );
}

export function MenuSubContent({ children }: { children: React.ReactNode }) {
  return (
    <BaseMenu.Portal>
      <BaseMenu.Positioner side="right" align="start" sideOffset={4} className="z-50">
        <BaseMenu.Popup className={cn(surfaceClass, "max-h-80 min-w-44 overflow-y-auto")}>{children}</BaseMenu.Popup>
      </BaseMenu.Positioner>
    </BaseMenu.Portal>
  );
}
