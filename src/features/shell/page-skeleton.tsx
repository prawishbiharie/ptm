/** What the page area shows while a page loads for the first time. The sidebar around it stays as it is. */
export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <span className="sr-only">Loading…</span>
      <div className="flex items-center gap-3">
        <div className="h-6 w-48 rounded-md bg-hover motion-safe:animate-pulse" />
      </div>
      <div className="mt-8 flex flex-col gap-3">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="size-5 flex-none rounded-full bg-hover motion-safe:animate-pulse" />
            <div className="h-4 flex-1 rounded-md bg-hover motion-safe:animate-pulse" style={{ maxWidth: `${88 - ((i * 13) % 40)}%` }} />
          </div>
        ))}
      </div>
    </div>
  );
}
