import { PageSkeleton } from "./page-skeleton";

/**
 * What a first load shows while the shell (who you are, which Workspace) is being worked out: the sidebar's shape and the page
 * skeleton, in the page colors, so the screen is never blank. It follows the saved sidebar state (set before first paint) and has
 * no sidebar on phones, like the real one.
 */
export function ShellSkeleton() {
  const bar = "rounded-md bg-hover motion-safe:animate-pulse";
  return (
    <div role="status" aria-label="Loading" className="flex h-dvh w-screen overflow-hidden bg-s1 text-fg">
      <aside aria-hidden="true" className="flex w-[256px] flex-none flex-col border-r border-line bg-s0 p-3 max-md:hidden sidebar-closed:hidden">
        <div className="flex items-center gap-2">
          <div className={`h-8 flex-1 ${bar}`} />
          <div className={`size-8 ${bar}`} />
        </div>
        <div className={`mt-3 h-9 ${bar}`} />
        <div className="mt-5 flex flex-col gap-2.5">
          {Array.from({ length: 2 }, (_, i) => (
            <div key={i} className={`h-5 w-3/4 ${bar}`} />
          ))}
        </div>
        <div className={`mt-6 h-3 w-16 ${bar}`} />
        <div className="mt-3 flex flex-col gap-2.5">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className={`h-5 ${bar}`} style={{ width: `${85 - i * 9}%` }} />
          ))}
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-hidden">
        <PageSkeleton />
      </main>
    </div>
  );
}
