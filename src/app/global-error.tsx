"use client";

/**
 * The last resort: the root layout itself failed, so nothing else (styles, fonts, the app) can be relied on.
 * It has to bring its own html and body, and uses plain inline styles for that reason.
 */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#1c1c1e", color: "#ececec" }}>
        <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ maxWidth: 360 }}>
            <h1 style={{ fontSize: 20, fontWeight: 500, margin: 0 }}>Something went wrong</h1>
            <p style={{ fontSize: 13, opacity: 0.75, marginTop: 8 }}>PTM could not load. Reload the page; if it keeps happening, tell us the reference below.</p>
            {error.digest && <p style={{ fontSize: 12, opacity: 0.6 }}>Reference: {error.digest}</p>}
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{ color: "#a5a8ff", fontSize: 14, background: "none", border: 0, padding: 0, cursor: "pointer" }}
            >
              Reload
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
