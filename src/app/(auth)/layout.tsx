import Link from "next/link";
import { BrandMark } from "@/components/ui/brand-mark";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center bg-s0 px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <BrandMark size={32} />
          <span className="text-lg font-medium text-fg">PTM</span>
        </div>
        <div className="rounded-dialog border border-line bg-s1 p-7">{children}</div>
        <p className="mt-5 flex justify-center gap-4 text-xs text-fg-3">
          <Link href="/terms" className="hover:text-fg hover:underline">
            Terms
          </Link>
          <Link href="/privacy" className="hover:text-fg hover:underline">
            Privacy
          </Link>
        </p>
      </div>
    </main>
  );
}
