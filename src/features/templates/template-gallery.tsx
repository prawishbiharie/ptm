import { LayoutTemplate } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import type { TemplateSummary } from "@/server/projects/templates";
import { TemplateCard } from "./template-card";

const gridClass = "m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-3 p-0";

function Group({ id, title, hint, children }: { id: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="mb-8">
      <h2 id={id} className="m-0 text-[13px] font-medium text-fg">
        {title}
      </h2>
      {hint && <p className="mb-3 mt-1 text-[13px] text-fg-3">{hint}</p>}
      {!hint && <div className="mb-3" />}
      {children}
    </section>
  );
}

/** The Workspace's own templates first, then the ones that come with PTM. */
export function TemplateGallery({ own, standard, canEdit, canUse }: { own: TemplateSummary[]; standard: TemplateSummary[]; canEdit: boolean; canUse: boolean }) {
  return (
    <>
      <Group id="own-templates" title="Your Workspace" hint="Made by your team. Anyone can start a project from them.">
        {own.length === 0 ? (
          <EmptyState
            className="rounded-card border border-dashed border-line py-10"
            icon={<LayoutTemplate size={20} strokeWidth={1.75} aria-hidden="true" />}
            title="No templates of your own yet"
            description={canEdit ? "Use New template to build one, or open a standard template below and duplicate it to make it yours." : "Owners and Admins can add templates for the team."}
          />
        ) : (
          <ul className={gridClass}>
            {own.map((t) => (
              <TemplateCard key={t.uuid} template={t} canEdit={canEdit} canUse={canUse} />
            ))}
          </ul>
        )}
      </Group>
      <Group id="standard-templates" title="Standard" hint="Come with PTM, for everyone. Duplicate one to change it.">
        <ul className={gridClass}>
          {standard.map((t) => (
            <TemplateCard key={t.uuid} template={t} canEdit={canEdit} canUse={canUse} />
          ))}
        </ul>
      </Group>
    </>
  );
}
