export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center bg-s0 px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-accent text-sm font-semibold text-accent-fg">P</span>
          <span className="text-lg font-medium text-fg">PTM</span>
        </div>
        <div className="rounded-dialog border border-line bg-s1 p-7">{children}</div>
      </div>
    </main>
  );
}
