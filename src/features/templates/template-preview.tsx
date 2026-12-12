import { StatusGlyph, statusCategoryLabel } from "@/components/ui/status-glyph";
import type { TemplateSnapshot } from "@/lib/project-template";
import { priorityLabel } from "@/lib/task-fields";

const day = (n: number | null) => (n === null ? null : `Day ${n}`);

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="mt-8 border-t border-line pt-5">
      <h2 className="m-0 mb-3 text-[13px] font-medium text-fg">{title}</h2>
      {children}
    </section>
  );
}

/** A template as a read-only outline: standard templates, and saved ones for people who cannot edit. */
export function TemplatePreview({ snapshot, note }: { snapshot: TemplateSnapshot; note?: string }) {
  const { statuses, sections, phases, tasks } = snapshot;
  const groups = [{ name: sections.length > 0 ? "No section" : null, index: null as number | null }, ...sections.map((name, index) => ({ name, index }))];
  return (
    <div className="max-w-3xl">
      {note && <p className="m-0 text-[13px] text-fg-3">{note}</p>}
      <Block title="Statuses">
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {statuses.map((s) => (
            <li key={s.name} className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[13px] text-fg-2">
              <StatusGlyph category={s.category} size={14} />
              {s.name}
              <span className="text-xs text-fg-3">{s.isDefault ? "default" : statusCategoryLabel[s.category]}</span>
            </li>
          ))}
        </ul>
      </Block>
      {phases.length > 0 && (
        <Block title="Phases">
          <ul className="m-0 list-none p-0 text-[13px]">
            {phases.map((p) => (
              <li key={p.name} className="flex gap-3 border-b border-line py-1.5 last:border-b-0">
                <span className="flex-1 text-fg">{p.name}</span>
                <span className="text-fg-3">{[day(p.startOffset), day(p.targetOffset)].filter(Boolean).join(" to ") || "No dates"}</span>
              </li>
            ))}
          </ul>
        </Block>
      )}
      {sections.length > 0 && (
        <Block title="Sections">
          <p className="m-0 text-[13px] text-fg-2">{sections.join(" · ")}</p>
        </Block>
      )}
      <Block title={`Tasks (${tasks.length})`}>
        {tasks.length === 0 ? (
          <p className="m-0 text-[13px] text-fg-3">No tasks: a project made from it starts empty.</p>
        ) : (
          groups.map((group) => {
            const inGroup = tasks.filter((t) => t.sectionIndex === group.index);
            if (inGroup.length === 0) return null;
            return (
              <div key={group.index ?? "none"} className="mb-5 last:mb-0">
                {group.name && <h3 className="m-0 mb-1 text-xs font-medium text-fg-3">{group.name}</h3>}
                <ul className="m-0 list-none p-0">
                  {inGroup.map((t, i) => (
                    <li key={`${t.title}-${i}`} className="border-b border-line py-1.5 text-[13px] last:border-b-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                        <span className="min-w-0 flex-1 text-fg">{t.title}</span>
                        <span className="text-xs text-fg-3">
                          {[t.priority !== "none" ? priorityLabel[t.priority] : null, t.phaseIndex !== null ? phases[t.phaseIndex]?.name : null, day(t.dueOffset), t.labels.join(", ") || null]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                      {t.subtasks.length > 0 && (
                        <ul className="m-0 mt-1 list-none p-0 pl-5 text-fg-2">
                          {t.subtasks.map((s, j) => (
                            <li key={`${s.title}-${j}`} className="flex gap-3 py-0.5">
                              <span className="flex-1">{s.title}</span>
                              <span className="text-xs text-fg-3">{day(s.dueOffset)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })
        )}
      </Block>
    </div>
  );
}
