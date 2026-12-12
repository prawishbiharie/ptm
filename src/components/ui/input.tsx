"use client";

import { useId } from "react";
import { Input as BaseInput } from "@base-ui/react/input";
import { cn } from "@/lib/cn";

/**
 * A labeled text input with an optional error message. The label is always visible
 * (placeholders are hints only), and an error is linked to the input for screen readers.
 */
export function TextField({
  label,
  labelHidden,
  error,
  hint,
  className,
  ...props
}: Omit<React.ComponentProps<typeof BaseInput>, "className"> & {
  label: string;
  /** Keep the label for screen readers only, when the page already shows it as a heading beside the field. */
  labelHidden?: boolean;
  error?: string;
  hint?: string;
  className?: string;
}) {
  const id = useId();
  const messageId = `${id}-message`;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className={cn("text-[13px] font-medium text-fg", labelHidden && "sr-only")}>
        {label}
      </label>
      <BaseInput
        // A field that asks for no autofill is not a login field: tell password managers (1Password, LastPass, Bitwarden) to keep out of it.
        {...(props.autoComplete === "off" ? { "data-1p-ignore": true, "data-lpignore": "true", "data-bwignore": "true" } : {})}
        {...props}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? messageId : undefined}
        className={cn(
          "h-10 w-full rounded-control border bg-transparent px-3 text-sm text-fg outline-none transition-shadow placeholder:text-fg-3",
          "focus:border-accent focus:ring-[3px] focus:ring-accent-tint",
          error ? "border-danger" : "border-line-strong",
        )}
      />
      {(error || hint) && (
        <p id={messageId} className={cn("text-xs", error ? "text-danger-text" : "text-fg-3")}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

/** A labeled multi-line text box, styled like `TextField`. */
export function TextAreaField({
  label,
  error,
  hint,
  className,
  ...props
}: Omit<React.ComponentProps<"textarea">, "className"> & {
  label: string;
  error?: string;
  hint?: string;
  className?: string;
}) {
  const id = useId();
  const messageId = `${id}-message`;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-fg">
        {label}
      </label>
      <textarea
        rows={3}
        {...props}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? messageId : undefined}
        className={cn(
          "w-full resize-y rounded-control border bg-transparent px-3 py-2 text-sm text-fg outline-none transition-shadow placeholder:text-fg-3",
          "focus:border-accent focus:ring-[3px] focus:ring-accent-tint",
          error ? "border-danger" : "border-line-strong",
        )}
      />
      {(error || hint) && (
        <p id={messageId} className={cn("text-xs", error ? "text-danger-text" : "text-fg-3")}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}
