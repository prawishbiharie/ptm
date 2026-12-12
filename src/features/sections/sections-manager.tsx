import { AddSection } from "./add-section";
import { SectionActions } from "./section-actions";
import type { SectionSummary } from "@/lib/sections";

/** A project's sections as a list with the same rename, move and delete actions the List's section headings have, plus "Add section". */
export function SectionsManager({ projectUuid, sections }: { projectUuid: string; sections: SectionSummary[] }) {
  return (
    <div>
      {sections.length === 0 ? (
        <p className="m-0 mb-2 text-[13px] text-fg-3">No sections yet.</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {sections.map((section, index) => (
            <li key={section.uuid} className="flex items-center gap-3 border-b border-line px-1 py-1.5 last:border-b-0">
              <span className="min-w-0 flex-1 truncate text-sm text-fg">{section.name}</span>
              <SectionActions projectUuid={projectUuid} section={section} canMoveUp={index > 0} canMoveDown={index < sections.length - 1} />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-1">
        <AddSection projectUuid={projectUuid} />
      </div>
    </div>
  );
}
