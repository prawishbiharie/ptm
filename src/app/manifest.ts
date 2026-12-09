import type { MetadataRoute } from "next";

/**
 * Makes PTM installable ("Add to Home Screen" / "Install app"): it then opens in its own window without the
 * browser's address bar. There is no service worker, so nothing is cached for offline use; the app always
 * needs the server.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PTM",
    short_name: "PTM",
    description: "Project & Task Management",
    start_url: "/my-tasks",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#4b57d6",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "My Tasks", url: "/my-tasks" }, { name: "Inbox", url: "/inbox" }],
  };
}
