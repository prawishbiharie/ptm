"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

type Preview = {
  workspaceName: string;
  projects: { id: string; name: string; key: string; newKey: string; tasks: number; comments: number; archived: boolean; isPrivate: boolean }[];
  people: { total: number; matched: number; missing: string[] };
};
type Done = { uuid: string; name: string; key: string; tasks: number }[];

/**
 * Import: choose the zip (or workspace.json) that Export made, see what is inside, pick the projects, and add them as new projects.
 * Owners and Admins only (the page does not render it for anyone else). Nothing that exists is changed. The file is read twice by the
 * server, once to look and once to import, so nothing is kept between the two steps.
 */
export function ImportSection() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<"look" | "import" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  function reset() {
    setFile(null);
    setPreview(null);
    setChosen(new Set());
    setError(null);
    if (input.current) input.current.value = "";
  }

  async function send(body: File, query: string) {
    const response = await fetch(`/api/import${query}`, { method: "POST", body, cache: "no-store" });
    const result = (await response.json().catch(() => null)) as { error?: string } & Record<string, unknown> | null;
    if (!response.ok) throw new Error(result?.error ?? "The import failed. Try again.");
    return result as Record<string, unknown>;
  }

  async function pick(next: File | null) {
    setDone(null);
    setError(null);
    setPreview(null);
    setFile(next);
    if (!next) return;
    setBusy("look");
    try {
      const result = (await send(next, "")) as { preview: Preview };
      setPreview(result.preview);
      setChosen(new Set(result.preview.projects.map((p) => p.id)));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The file could not be read.");
    } finally {
      setBusy(null);
    }
  }

  async function run() {
    if (!file || !preview) return;
    setBusy("import");
    setError(null);
    try {
      const result = (await send(file, `?projects=${[...chosen].join(",")}`)) as { projects: Done };
      setDone(result.projects);
      reset();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The import failed. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const toggle = (id: string) =>
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section aria-labelledby="workspace-import" className="mt-8 max-w-xl border-t border-line pt-5">
      <h2 id="workspace-import" className="m-0 text-[13px] font-medium text-fg">
        Import
      </h2>
      <p className="mb-3 mt-1 text-xs text-fg-3">
        Bring projects in from a zip or <code className="font-mono">workspace.json</code> made by Export, to restore a backup or to move work from another Workspace. They are
        added as new projects; nothing you already have is changed or replaced. People are matched by email address.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={input}
          type="file"
          accept=".zip,.json,application/zip,application/json"
          className="sr-only"
          id="import-file"
          onChange={(event) => pick(event.target.files?.[0] ?? null)}
        />
        <Button variant="secondary" disabled={busy !== null} onClick={() => input.current?.click()}>
          {busy === "look" ? "Reading…" : file ? "Choose another file" : "Choose a file…"}
        </Button>
        {file && <span className="min-w-0 truncate text-xs text-fg-3">{file.name}</span>}
      </div>

      <p role="status" className="mt-2 text-xs text-danger-text empty:hidden">
        {error ?? ""}
      </p>

      {preview && (
        <div className="mt-3 rounded-md border border-line p-3">
          <p className="m-0 text-xs text-fg-2">
            From “{preview.workspaceName}”: choose what to add.
          </p>
          <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
            {preview.projects.map((project) => (
              <li key={project.id}>
                <label className="flex cursor-pointer items-start gap-2 text-[13px] text-fg">
                  <input type="checkbox" className="mt-0.5" checked={chosen.has(project.id)} onChange={() => toggle(project.id)} />
                  <span className="min-w-0">
                    {project.name}
                    <span className="ml-2 text-xs text-fg-3">
                      {project.tasks} task{project.tasks === 1 ? "" : "s"}
                      {project.comments > 0 ? `, ${project.comments} comment${project.comments === 1 ? "" : "s"}` : ""}
                      {project.archived ? ", archived" : ""}
                      {project.isPrivate ? ", private" : ""}
                      {project.newKey !== project.key ? `, key ${project.key} is taken so it becomes ${project.newKey}` : ""}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {preview.people.missing.length > 0 && (
            <p className="mb-0 mt-3 text-xs text-fg-3">
              {preview.people.missing.length} {preview.people.missing.length === 1 ? "person who was" : "people who were"} assigned tasks {preview.people.missing.length === 1 ? "is" : "are"}{" "}
              not in this Workspace ({preview.people.missing.slice(0, 5).join(", ")}
              {preview.people.missing.length > 5 ? ", …" : ""}); those tasks will come in without them.
            </p>
          )}
          <div className="mt-3 flex items-center gap-3">
            <Button variant="primary" disabled={busy !== null || chosen.size === 0} onClick={run}>
              {busy === "import" ? "Importing…" : `Import ${chosen.size} project${chosen.size === 1 ? "" : "s"}`}
            </Button>
            <Button variant="ghost" disabled={busy !== null} onClick={reset}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {done && (
        <div role="status" className="mt-3 text-xs text-success-text">
          Imported {done.length} project{done.length === 1 ? "" : "s"}:{" "}
          {done.map((project, index) => (
            <span key={project.uuid}>
              {index > 0 ? ", " : ""}
              <Link href={`/projects/${project.uuid}`} className="underline">
                {project.name} ({project.key}, {project.tasks} tasks)
              </Link>
            </span>
          ))}
          .
        </div>
      )}
    </section>
  );
}
