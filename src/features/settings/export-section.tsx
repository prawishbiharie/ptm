"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

type Format = "zip" | "json" | "csv";

/**
 * Export your data: a zip of everything split by project (with the single JSON inside), the single JSON, or the tasks as a CSV.
 * Owners and Admins only (the page does not render it for anyone else). The file is fetched and saved
 * here so a refusal (too many exports, no longer allowed) shows as a message instead of a broken download.
 */
export function ExportSection() {
  const [busy, setBusy] = useState<Format | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function download(format: Format) {
    setBusy(format);
    setMessage(null);
    try {
      const response = await fetch(`/api/export?format=${format}`, { cache: "no-store" });
      if (!response.ok) {
        setMessage({ kind: "error", text: (await response.text()) || "The export failed. Try again." });
        return;
      }
      const filename = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? `workspace.${format}`;
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setMessage({ kind: "ok", text: `Saved ${filename}.` });
    } catch {
      setMessage({ kind: "error", text: "The export failed. Check your connection and try again." });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="workspace-export" className="max-w-xl">
      <h2 id="workspace-export" className="m-0 text-[13px] font-medium text-fg">
        Export your data
      </h2>
      <p className="mb-3 mt-1 text-xs text-fg-3">
        Download a copy of this Workspace: its people, labels, projects, statuses, sections, phases, tasks, subtasks, comments and change history (not the
        Trash, passwords or private plans). It includes private projects and everyone&apos;s email address, so keep the file safe.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={busy !== null} onClick={() => download("zip")}>
          {busy === "zip" ? "Preparing…" : "Download everything (ZIP)"}
        </Button>
      </div>
      <p className="mb-2 mt-3 text-xs text-fg-3">
        The zip has one folder per project (details, tasks as a spreadsheet and as JSON) and a <code className="font-mono">workspace.json</code> that holds it all. Or take just one file:
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" disabled={busy !== null} onClick={() => download("json")}>
          {busy === "json" ? "Preparing…" : "workspace.json"}
        </Button>
        <Button variant="secondary" disabled={busy !== null} onClick={() => download("csv")}>
          {busy === "csv" ? "Preparing…" : "Tasks (CSV)"}
        </Button>
        <p role="status" className={message?.kind === "error" ? "text-xs text-danger-text" : "text-xs text-success-text"}>
          {message?.text ?? ""}
        </p>
      </div>
    </section>
  );
}
