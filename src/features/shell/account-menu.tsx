"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronsUpDown, Keyboard, LogOut, MessageSquare, Monitor, Moon, Settings, Sun } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { signOutAction } from "@/app/(auth)/actions";
import { useShortcuts } from "./shortcuts";
import { getTheme, setTheme, type ThemePreference } from "./preferences";

/** The account row at the bottom of the sidebar: theme choice, Account settings and sign out. */
export function AccountMenu({ user, feedbackHref }: { user: { uuid: string; name: string }; feedbackHref: string | null }) {
  const router = useRouter();
  const shortcuts = useShortcuts();
  const [theme, setThemeState] = useState<ThemePreference>("system");

  return (
    <Menu onOpenChange={(open) => open && setThemeState(getTheme())}>
      <MenuTrigger
        aria-label="Account menu"
        className="flex h-10 w-full items-center gap-2.5 rounded-control px-2 text-left text-sm text-fg hover:bg-hover"
      >
        <Avatar id={user.uuid} name={user.name} size={24} />
        <span className="min-w-0 flex-1 truncate">{user.name}</span>
        <ChevronsUpDown size={14} strokeWidth={1.75} className="flex-none text-fg-3" aria-hidden="true" />
      </MenuTrigger>
      <MenuContent side="top" className="w-56">
        <MenuLabel>Theme</MenuLabel>
        <MenuRadioGroup
          value={theme}
          onValueChange={(next: ThemePreference) => {
            setThemeState(next);
            setTheme(next);
          }}
        >
          <MenuRadioItem value="system">
            <Monitor size={15} strokeWidth={1.75} aria-hidden="true" /> Match system
          </MenuRadioItem>
          <MenuRadioItem value="light">
            <Sun size={15} strokeWidth={1.75} aria-hidden="true" /> Light
          </MenuRadioItem>
          <MenuRadioItem value="dark">
            <Moon size={15} strokeWidth={1.75} aria-hidden="true" /> Dark
          </MenuRadioItem>
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuItem onClick={() => router.push("/account")}>
          <Settings size={15} strokeWidth={1.75} aria-hidden="true" /> Account settings
        </MenuItem>
        <MenuItem onClick={shortcuts.open} shortcut="?" className="pointer-coarse:hidden">
          <Keyboard size={15} strokeWidth={1.75} aria-hidden="true" /> Keyboard shortcuts
        </MenuItem>
        {feedbackHref && (
          <MenuItem
            onClick={() => {
              // A mail link opens the mail app; a web address opens in a new tab so the work in this one stays.
              if (feedbackHref.startsWith("mailto:")) window.location.href = feedbackHref;
              else window.open(feedbackHref, "_blank", "noopener,noreferrer");
            }}
          >
            <MessageSquare size={15} strokeWidth={1.75} aria-hidden="true" /> Send feedback
          </MenuItem>
        )}
        <MenuItem onClick={() => signOutAction()}>
          <LogOut size={15} strokeWidth={1.75} aria-hidden="true" /> Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
