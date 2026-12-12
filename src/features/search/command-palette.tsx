"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArchiveRestore, CalendarDays, CheckSquare, Download, FileStack, Flag, Folder, FolderPlus, Inbox, KeyRound, Bell, Plus, Search, Settings, Sun, Tag, Trash2, UserCog, Users } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { IconButton } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { ProjectIcon } from "@/components/ui/project-icon";
import { StatusGlyph } from "@/components/ui/status-glyph";
import { cn } from "@/lib/cn";
import { useModKey } from "@/lib/use-mod-key";
import type { SearchResults } from "@/server/search/search";
import { useQuickAdd } from "@/features/tasks/quick-add";
import { useNewProject } from "@/features/projects/new-project";
import { searchAction } from "./actions";

const PaletteContext = createContext<{ open: () => void } | null>(null);

/** Opens the command palette from anywhere inside the app shell. */
export function useCommandPalette() {
  const context = useContext(PaletteContext);
  if (!context) throw new Error("useCommandPalette must be used inside CommandPaletteProvider");
  return context;
}

type RecentProject = { uuid: string; name: string; key: string };

/**
 * Holds the command palette for the whole shell: Cmd or Ctrl+K (or the search icon) opens it.
 * `recentProjects` is what it offers before anything is typed.
 */
export function CommandPaletteProvider({
  recentProjects,
  canEditWorkspace = false,
  children,
}: {
  recentProjects: RecentProject[];
  /** Owners and Admins: the Workspace settings destinations are offered only to them. */
  canEditWorkspace?: boolean;
  children: React.ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  // Every opening gets a fresh palette, so it always starts empty.
  const [session, setSession] = useState(0);

  const value = useMemo(
    () => ({
      open: () => {
        setSession((n) => n + 1);
        setIsOpen(true);
      },
    }),
    [],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      if (isOpen) return setIsOpen(false);
      // Leave other dialogs (quick-add, the New project dialog) alone while they are open.
      if (document.querySelector('[role="dialog"]')) return;
      value.open();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, value]);

  return (
    <PaletteContext.Provider value={value}>
      {children}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent placement="top" className="max-w-[584px] overflow-hidden">
          <DialogTitle className="sr-only">Command palette</DialogTitle>
          <Palette key={session} recentProjects={recentProjects} canEditWorkspace={canEditWorkspace} close={() => setIsOpen(false)} />
        </DialogContent>
      </Dialog>
    </PaletteContext.Provider>
  );
}

/** The search icon button for the sidebar header and the collapsed page headers. */
export function SearchButton() {
  const { open } = useCommandPalette();
  const modKey = useModKey();
  return (
    <IconButton label={`Search (${modKey} K)`} onClick={open}>
      <Search size={17} strokeWidth={1.75} />
    </IconButton>
  );
}

type Entry = {
  id: string;
  /** The group heading above it; entries of one group sit together. */
  group: string | null;
  label: string;
  icon: React.ReactNode;
  hint?: React.ReactNode;
  run: () => void;
};

const SEARCH_DELAY_MS = 120;

function Palette({ recentProjects, canEditWorkspace, close }: { recentProjects: RecentProject[]; canEditWorkspace: boolean; close: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  // The project whose page is open, for its own destinations.
  const projectUuid = /^\/projects\/([0-9a-f-]{36})/.exec(pathname)?.[1] ?? null;
  const quickAdd = useQuickAdd();
  const newProject = useNewProject();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  // With nothing found, "Create task" is only offered: it is not chosen (and Enter does nothing) until the person moves to it.
  const [armed, setArmed] = useState(false);
  // What the server last answered, and for which text. It can lag a keystroke behind the box.
  const [found, setFound] = useState<{ text: string; results: SearchResults } | null>(null);

  const text = query.trim();

  useEffect(() => {
    if (!text) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const results = await searchAction(text);
        if (cancelled) return;
        setFound({ text, results });
        setActiveIndex(0);
      } catch {
        // A failed search just leaves the list as it was; typing again retries.
      }
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [text]);

  const entries = useMemo(() => {
    const go = (href: string) => () => {
      close();
      router.push(href);
    };
    const openTask = (projectUuid: string, taskUuid: string) => () => {
      close();
      // Stay in the same view when it is the project already on screen; elsewhere the saved view applies.
      const here = window.location;
      const hereView = here.pathname === `/projects/${projectUuid}` ? new URLSearchParams(here.search).get("view") : null;
      router.push(`/projects/${projectUuid}?${hereView === "board" || hereView === "list" ? `view=${hereView}&` : ""}task=${taskUuid}`);
    };
    const createTask: Entry = {
      id: "action-create-task",
      group: "Actions",
      label: "Create task",
      icon: <Plus size={16} strokeWidth={1.75} aria-hidden="true" />,
      hint: <Kbd>C</Kbd>,
      run: () => {
        close();
        quickAdd.open();
      },
    };
    const actions: Entry[] = [
      createTask,
      { id: "action-my-tasks", group: "Actions", label: "Go to My Tasks", icon: <CheckSquare size={16} strokeWidth={1.75} aria-hidden="true" />, hint: <Kbd>M</Kbd>, run: go("/my-tasks") },
      { id: "action-calendar", group: "Actions", label: "Go to Calendar", icon: <CalendarDays size={16} strokeWidth={1.75} aria-hidden="true" />, hint: <Kbd>L</Kbd>, run: go("/calendar") },
      { id: "action-plan-day", group: "Actions", label: "Plan my day", icon: <Sun size={16} strokeWidth={1.75} aria-hidden="true" />, run: go("/my-tasks?plan=1") },
      { id: "action-inbox", group: "Actions", label: "Go to Inbox", icon: <Inbox size={16} strokeWidth={1.75} aria-hidden="true" />, hint: <Kbd>I</Kbd>, run: go("/inbox") },
      { id: "action-projects", group: "Actions", label: "Browse all projects", icon: <Folder size={16} strokeWidth={1.75} aria-hidden="true" />, hint: <Kbd>P</Kbd>, run: go("/projects") },
      { id: "action-search", group: "Actions", label: "Search all tasks", icon: <Search size={16} strokeWidth={1.75} aria-hidden="true" />, hint: <Kbd>/</Kbd>, run: go("/search") },
      { id: "action-trash", group: "Actions", label: "Go to Trash", icon: <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />, run: go("/trash") },
    ];
    // Found by typing only, so the list shown on opening stays short.
    const moreActions: Entry[] = [
      {
        id: "action-new-project",
        group: "Actions",
        label: "Create project",
        icon: <FolderPlus size={16} strokeWidth={1.75} aria-hidden="true" />,
        run: () => {
          close();
          newProject.open();
        },
      },
      { id: "action-members", group: "Actions", label: "Go to Members", icon: <Users size={16} strokeWidth={1.75} aria-hidden="true" />, run: go("/members") },
      { id: "action-labels", group: "Actions", label: "Go to Labels", icon: <Tag size={16} strokeWidth={1.75} aria-hidden="true" />, run: go("/labels") },
      { id: "action-account", group: "Actions", label: "Account settings", icon: <UserCog size={16} strokeWidth={1.75} aria-hidden="true" />, run: go("/account") },
      { id: "action-account-security", group: "Actions", label: "Account security (password, two-factor, devices)", icon: <KeyRound size={16} strokeWidth={1.75} aria-hidden="true" />, run: go("/account/security") },
      { id: "action-account-notifications", group: "Actions", label: "Email notification settings", icon: <Bell size={16} strokeWidth={1.75} aria-hidden="true" />, run: go("/account/notifications") },
      { id: "action-templates", group: "Actions", label: "Project templates", icon: <FileStack size={16} strokeWidth={1.75} aria-hidden="true" />, run: go("/settings/templates") },
      { id: "action-recently-deleted", group: "Actions", label: "Recently deleted Workspaces", icon: <ArchiveRestore size={16} strokeWidth={1.75} aria-hidden="true" />, run: go("/recently-deleted") },
      ...(canEditWorkspace
        ? [
            { id: "action-workspace-settings", group: "Actions", label: "Workspace settings", icon: <Settings size={16} strokeWidth={1.75} aria-hidden="true" />, run: go("/settings") },
            { id: "action-export", group: "Actions", label: "Export and import data", icon: <Download size={16} strokeWidth={1.75} aria-hidden="true" />, run: go("/settings/export") },
          ]
        : []),
      // On a project's page, its own pages are one step away too.
      ...(projectUuid
        ? [
            { id: "action-project-phases", group: "Actions", label: "Phases of this project", icon: <Flag size={16} strokeWidth={1.75} aria-hidden="true" />, run: go(`/projects/${projectUuid}/phases`) },
            { id: "action-project-settings", group: "Actions", label: "Settings of this project", icon: <Settings size={16} strokeWidth={1.75} aria-hidden="true" />, run: go(`/projects/${projectUuid}/settings`) },
          ]
        : []),
    ];
    const projectEntry = (p: RecentProject, group: string): Entry => ({
      id: `project-${p.uuid}`,
      group,
      label: p.name,
      icon: <ProjectIcon id={p.uuid} name={p.name} size={18} />,
      hint: <span className="font-mono text-xs text-fg-3">{p.key}</span>,
      run: go(`/projects/${p.uuid}`),
    });

    if (!text) return [...recentProjects.map((p) => projectEntry(p, "Projects")), ...actions];

    const results = found?.results;
    const taskEntries: Entry[] = (results?.tasks ?? []).map((t) => ({
      id: `task-${t.uuid}`,
      group: "Tasks",
      label: t.title,
      icon: <StatusGlyph category={t.category} size={16} />,
      hint: (
        <span className="font-mono text-xs text-fg-3">
          {t.parentKey ? `${t.parentKey} › ` : ""}
          {t.key}
        </span>
      ),
      run: openTask(t.project.uuid, t.uuid),
    }));
    const projectEntries = (results?.projects ?? []).map((p) => projectEntry(p, "Projects"));
    const matchingActions = [...actions, ...moreActions].filter((a) => a.label.toLowerCase().includes(text.toLowerCase()));
    const seeAll: Entry = {
      id: "action-search-all",
      group: "Search",
      label: `Search everywhere for “${text}”`,
      icon: <Search size={16} strokeWidth={1.75} aria-hidden="true" />,
      hint: <span className="text-xs text-fg-3">titles, descriptions, comments</span>,
      run: go(`/search?q=${encodeURIComponent(text)}`),
    };
    const list = [...taskEntries, ...projectEntries, ...matchingActions];

    // Only claim there is nothing once the server has answered for exactly this text.
    if (list.length === 0 && found?.text === text) {
      return [
        {
          id: "action-create-from-text",
          group: null,
          label: `Create task “${text}”`,
          icon: <Plus size={16} strokeWidth={1.75} aria-hidden="true" />,
          hint: <Kbd>Enter</Kbd>,
          run: () => {
            close();
            quickAdd.open({ text });
          },
        },
        seeAll,
      ];
    }
    return [...list, seeAll];
  }, [text, found, recentProjects, canEditWorkspace, projectUuid, close, router, quickAdd, newProject]);

  const nothingFound = !!text && found?.text === text && entries[0]?.id === "action-create-from-text";
  const active = Math.min(activeIndex, Math.max(entries.length - 1, 0));
  const activeId = entries[active] ? `palette-option-${entries[active].id}` : undefined;

  // Keep the highlighted row visible while arrowing through a long list.
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (entries.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setArmed(true);
      // While nothing is highlighted yet (nothing found), the first press chooses the first row (the last going up), not the next one.
      if (nothingFound && !armed) setActiveIndex(step === 1 ? 0 : entries.length - 1);
      else setActiveIndex((active + step + entries.length) % entries.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (nothingFound && !armed) return;
      entries[active]?.run();
    }
  }

  return (
    <div>
      <div className="flex h-[52px] items-center gap-3 border-b border-line px-4">
        <Search size={18} strokeWidth={1.75} className="flex-none text-fg-3" aria-hidden="true" />
        <input
          autoFocus
          role="combobox"
          aria-label="Search tasks, projects, or run an action"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          placeholder="Search tasks, projects, or run an action"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
            setArmed(false);
          }}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 bg-transparent text-[15px] text-fg outline-none placeholder:text-fg-3"
        />
        <Kbd className="max-md:hidden">Esc</Kbd>
      </div>

      <div id="palette-list" role="listbox" aria-label="Results" className="max-h-[50vh] overflow-y-auto px-2 pb-2 pt-1">
        {nothingFound && <p className="px-2.5 pb-1 pt-3 text-[13px] text-fg-3">No titles or names match “{text}”.</p>}
        {entries.map((entry, index) => (
          <div key={entry.id}>
            {entry.group && entry.group !== entries[index - 1]?.group && (
              <div role="presentation" className="px-2.5 pb-1 pt-3 text-xs text-fg-3">
                {entry.group}
              </div>
            )}
            <div
              id={`palette-option-${entry.id}`}
              role="option"
              aria-selected={index === active && (!nothingFound || armed)}
              onMouseMove={() => {
                setActiveIndex(index);
                setArmed(true);
              }}
              onClick={entry.run}
              className={cn(
                "flex cursor-default items-center gap-3 rounded-lg px-2.5 py-2 text-[14px] text-fg",
                index === active && (!nothingFound || armed) && "bg-accent-tint",
              )}
            >
              <span className="flex w-[18px] flex-none items-center justify-center text-fg-2">{entry.icon}</span>
              <span className="min-w-0 flex-1 truncate">{entry.label}</span>
              {nothingFound && !armed ? null : entry.hint}
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-4 border-t border-line px-4 py-2.5 text-xs text-fg-3 max-md:hidden">
        <span className="flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> move
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>Enter</Kbd> open
        </span>
      </div>
    </div>
  );
}
