import { cn } from "@/lib/cn";

/**
 * One block of a settings page: the title and a short explanation on the left, the controls on the right
 * (stacked on a narrow screen). The page fills the width while each field stays a sensible size.
 * `first` drops the divider above the first block of a page.
 */
export function SettingsSection({
  id,
  title,
  description,
  first,
  className,
  children,
}: {
  id: string;
  title: string;
  description?: React.ReactNode;
  first?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "grid grid-cols-[minmax(0,15rem)_minmax(0,1fr)] gap-x-10 gap-y-3 py-6 @max-[900px]:grid-cols-1",
        first ? "pt-0" : "border-t border-line",
        className,
      )}
    >
      <div>
        <h2 id={id} className="m-0 text-[13px] font-medium text-fg">
          {title}
        </h2>
        {description && <p className="mb-0 mt-1 text-xs leading-snug text-fg-3">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
