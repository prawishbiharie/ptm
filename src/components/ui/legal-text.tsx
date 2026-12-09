import { cn } from "@/lib/cn";

/** Small building blocks for long plain-language text (the Terms and the Privacy Policy). */
export function LegalTitle({ children, updated }: { children: React.ReactNode; updated: string }) {
  return (
    <div className="mb-8">
      <h1 className="text-2xl font-medium text-fg">{children}</h1>
      <p className="mt-1.5 text-[13px] text-fg-3">Last updated {updated}</p>
    </div>
  );
}

export function LegalSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-2 text-base font-medium text-fg">{title}</h2>
      <div className="flex flex-col gap-3 text-sm leading-relaxed text-fg-2">{children}</div>
    </section>
  );
}

export function LegalList({ children, className }: { children: React.ReactNode; className?: string }) {
  return <ul className={cn("flex list-disc flex-col gap-1.5 pl-5", className)}>{children}</ul>;
}
