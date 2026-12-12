import Link from "next/link";
import { Search } from "lucide-react";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { FILTER_HINTS } from "@/lib/search-query";
import { requireUser } from "@/server/auth/session";
import { MAX_SEARCH_LIMIT, SEARCH_PAGE, fullSearch, type Highlighted } from "@/server/search/full-search";
import { getToday } from "@/server/time/today";
import { getActiveWorkspace } from "@/server/workspaces/context";
import { PageTitle } from "@/features/shell/page-title";

export const metadata = { title: "Search · PTM" };

/** Text with its matched words in bold (odd parts are matches). */
function Marked({ parts }: { parts: Highlighted }) {
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="bg-transparent font-semibold text-fg">
            {part}
          </mark>
        ) : (
          part
        ),
      )}
    </>
  );
}

/** Search across tasks (title, description, comments) with filters: `?q=login assignee:me is:open`. */
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[]; n?: string | string[] }> }) {
  const { q: rawQ, n: rawN } = await searchParams;
  // "Show more" asks for 40 more each time.
  const limit = Number.parseInt((Array.isArray(rawN) ? rawN[0] : rawN) ?? "", 10) || SEARCH_PAGE;
  const q = (Array.isArray(rawQ) ? rawQ[0] : rawQ)?.slice(0, 300) ?? "";
  const user = await requireUser();
  const workspace = await getActiveWorkspace(user);
  const results = q.trim() ? await fullSearch(workspace, q, await getToday(), limit) : null;

  return (
    <div className="px-8 pb-10 pt-6 @max-[600px]:px-5">
      <PageTitle icon={Search}>Search</PageTitle>
      <form action="/search" role="search" className="relative">
        <Search size={16} strokeWidth={1.75} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" />
        <input
          name="q"
          type="search"
          defaultValue={q}
          autoFocus={!q}
          maxLength={300}
          aria-label="Search tasks"
          placeholder="Words, or filters like assignee:me is:open"
          className="h-10 w-full rounded-control border border-line-strong bg-transparent pl-9 pr-3 text-sm text-fg outline-none placeholder:text-fg-3 focus:border-accent"
        />
      </form>
      <details className="mt-2 text-[13px] text-fg-3" open={!q}>
        <summary className="cursor-pointer select-none hover:text-fg-2">Filters you can type</summary>
        <ul className="m-0 mt-2 grid list-none gap-x-6 gap-y-1 p-0 @min-[560px]:grid-cols-2">
          {FILTER_HINTS.map((h) => (
            <li key={h.example}>
              <Link href={`/search?q=${encodeURIComponent(`${q} ${h.example}`.trim())}`} className="font-mono text-xs text-fg-2 hover:text-fg">
                {h.example}
              </Link>
              <span className="ml-2">{h.meaning}</span>
            </li>
          ))}
        </ul>
      </details>

      {results && (
        <section aria-label="Results" className="mt-6">
          {results.unknown.length > 0 && (
            <p role="status" className="mb-3 text-[13px] text-warning-text">
              Not a known value: {results.unknown.join(", ")}
            </p>
          )}
          {results.tasks.length === 0 ? (
            <p className="text-[13px] text-fg-3">Nothing found. Words must all appear (the last ones can be the start of a word); try fewer words or filters.</p>
          ) : (
            <>
              <p className="mb-2 text-xs text-fg-3">
                {results.truncated ? "Showing the first " : ""}
                {results.tasks.length} {results.tasks.length === 1 ? "task" : "tasks"}
              </p>
              <ul className="m-0 flex list-none flex-col p-0">
                {results.tasks.map((t) => (
                  <li key={t.uuid}>
                    <Link
                      href={`/projects/${t.project.uuid}?task=${t.uuid}`}
                      className="flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-hover"
                    >
                      <span className="mt-0.5 flex-none">
                        <StatusGlyph category={t.category} size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm text-fg">
                          <Marked parts={t.title} />
                        </span>
                        <span className="block text-xs text-fg-3">
                          <span className="font-mono">{t.key}</span> · {t.project.name}
                        </span>
                        {t.description && (
                          <span className="mt-0.5 block truncate text-xs text-fg-3">
                            In the description: <Marked parts={t.description} />
                          </span>
                        )}
                        {t.comment && (
                          <span className="mt-0.5 block truncate text-xs text-fg-3">
                            In a comment by {t.comment.author}: <Marked parts={t.comment.text} />
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {results.truncated && (
                <p className="mt-3 px-2 text-[13px] text-fg-3">
                  {results.tasks.length >= MAX_SEARCH_LIMIT ? (
                    "That is the most a search shows. Add words or filters to narrow it down."
                  ) : (
                    <Link href={`/search?q=${encodeURIComponent(q)}&n=${results.tasks.length + SEARCH_PAGE}`} className="text-accent-text hover:underline">
                      Show {SEARCH_PAGE} more
                    </Link>
                  )}
                </p>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
