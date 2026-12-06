"use client";

export type ThemePreference = "system" | "light" | "dark";

/** Saves the theme and applies it now. "system" removes the override so the OS setting decides. */
export function setTheme(theme: ThemePreference) {
  if (theme === "system") {
    localStorage.removeItem("ptm-theme");
    delete document.documentElement.dataset.theme;
  } else {
    localStorage.setItem("ptm-theme", theme);
    document.documentElement.dataset.theme = theme;
  }
}

export function getTheme(): ThemePreference {
  const saved = localStorage.getItem("ptm-theme");
  return saved === "light" || saved === "dark" ? saved : "system";
}

export function toggleSidebar() {
  const root = document.documentElement;
  const next = root.dataset.sidebar === "closed" ? "open" : "closed";
  root.dataset.sidebar = next;
  localStorage.setItem("ptm-sidebar", next);
}
