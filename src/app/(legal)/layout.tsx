import Link from "next/link";

/** Public pages (no sign-in): a plain header and footer around the text, readable on a phone. */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-s0">
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-5">
          <Link href="/" className="flex items-center gap-2.5 outline-none">
            <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-[13px] font-semibold text-accent-fg">P</span>
            <span className="text-base font-medium text-fg">PTM</span>
          </Link>
          <nav aria-label="Legal" className="flex gap-4 text-[13px] text-fg-2">
            <Link href="/terms" className="hover:text-fg hover:underline">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-fg hover:underline">
              Privacy
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">{children}</main>
      <footer className="border-t border-line py-6 text-center text-xs text-fg-3">
        <Link href="/" className="hover:text-fg hover:underline">
          Back to PTM
        </Link>
      </footer>
    </div>
  );
}
