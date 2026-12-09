import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import Script from "next/script";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "PTM",
  description: "Project & Task Management",
  // On an iPhone, "Add to Home Screen" opens the app without Safari's bars when this is set.
  appleWebApp: { capable: true, title: "PTM", statusBarStyle: "default" },
};

// Lets the page draw under a phone's notch and home bar; the shell pads itself with the safe-area insets.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // The color of the browser's or installed app's title bar, matching the page surface in each theme.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1a1a19" },
  ],
};

// Runs before first paint so the saved theme and sidebar state never flash: theme from localStorage
// (absent means follow the system), sidebar open or closed (default closed on narrow screens).
const preferencesScript = `(function(){try{var d=document.documentElement;var t=localStorage.getItem("ptm-theme");if(t==="light"||t==="dark")d.dataset.theme=t;var s=localStorage.getItem("ptm-sidebar");d.dataset.sidebar=s==="open"||s==="closed"?s:window.innerWidth<1100?"closed":"open";}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <Script id="ptm-preferences" strategy="beforeInteractive">
          {preferencesScript}
        </Script>
        {children}
      </body>
    </html>
  );
}
