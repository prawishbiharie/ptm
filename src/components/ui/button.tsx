"use client";

import { Button as BaseButton } from "@base-ui/react/button";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "md" | "lg";

const variantClass: Record<Variant, string> = {
  primary: "bg-accent text-accent-fg hover:opacity-90",
  secondary: "border border-line bg-neutral-tint text-fg hover:border-line-strong",
  ghost: "text-fg-2 hover:bg-hover hover:text-fg",
  danger: "border border-danger/40 bg-danger-tint text-danger-text hover:border-danger",
};

const sizeClass: Record<Size, string> = {
  md: "h-8 gap-1.5 px-3 text-[13px]",
  lg: "h-9 gap-2 px-3 text-sm",
};

/**
 * The button styles. There is one primary button per view (the sidebar's "New task",
 * the "+" in the phone bottom bar); everything else is secondary or ghost. `danger` is for the
 * confirm button of a destructive action inside a dialog.
 */
export function Button({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: React.ComponentProps<typeof BaseButton> & { variant?: Variant; size?: Size }) {
  return (
    <BaseButton
      {...props}
      className={cn(
        "touch-target inline-flex flex-none items-center justify-center whitespace-nowrap rounded-control font-medium transition-colors disabled:pointer-events-none disabled:opacity-50",
        variantClass[variant],
        sizeClass[size],
        className as string | undefined,
      )}
    />
  );
}

/** Square 32px ghost button holding one icon. `label` is required: it is the accessible name and the tooltip. */
export function IconButton({
  label,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof BaseButton>, "aria-label"> & { label: string }) {
  return (
    <BaseButton
      {...props}
      aria-label={label}
      title={label}
      className={cn(
        "touch-target inline-flex size-8 flex-none items-center justify-center rounded-lg text-fg-3 transition-colors hover:bg-hover hover:text-fg disabled:pointer-events-none disabled:opacity-50",
        className as string | undefined,
      )}
    >
      {children}
    </BaseButton>
  );
}
