"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { smtpSecurityOptions, type EmailSettingsView, type SmtpSecurityValue } from "@/lib/email-settings";
import { saveEmailSettingsAction, sendTestEmailAction } from "./actions";
import { safe } from "@/lib/safe-action";

const defaultPort = (security: string) => smtpSecurityOptions.find((o) => o.value === security)?.port ?? 587;

/**
 * Email (SMTP) settings: where the Workspace's invitations and @mention and assignment emails are sent from.
 * Account emails (password resets, verification) never use these: they go through the installation's own server.
 * Owners and Admins only (the page does not render it for anyone else). The saved password is never
 * sent here: a blank password field keeps it.
 */
export function EmailSettingsForm({ saved, myEmail }: { saved: EmailSettingsView | null; myEmail: string }) {
  const [host, setHost] = useState(saved?.host ?? "");
  const [security, setSecurity] = useState<SmtpSecurityValue>(saved?.security ?? "starttls");
  const [port, setPort] = useState(String(saved?.port ?? 587));
  const [username, setUsername] = useState(saved?.username ?? "");
  const [password, setPassword] = useState("");
  const [fromEmail, setFromEmail] = useState(saved?.fromEmail ?? "");
  const [fromName, setFromName] = useState(saved?.fromName ?? "");
  const [enabled, setEnabled] = useState(saved?.enabled ?? true);
  const [hasPassword, setHasPassword] = useState(saved?.hasPassword ?? false);
  const [isSaved, setIsSaved] = useState(saved !== null);
  const [error, setError] = useState<string | undefined>();
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [testing, startTest] = useTransition();

  const touch = () => {
    setStatus(null);
    setError(undefined);
  };

  function chooseSecurity(next: SmtpSecurityValue) {
    // Follow the usual port while it still has the usual value for the old choice.
    if (Number(port) === defaultPort(security)) setPort(String(defaultPort(next)));
    setSecurity(next);
    touch();
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    touch();
    startTransition(async () => {
      const result = await safe(saveEmailSettingsAction)({ host, port: Number(port), security, username, password, fromEmail, fromName, enabled });
      if (result.ok) {
        setIsSaved(true);
        setHasPassword(username.trim() !== "" && (password !== "" || hasPassword));
        setPassword("");
        setStatus({ kind: "ok", text: "Saved." });
      } else {
        setError(result.error);
      }
    });
  }

  function test() {
    touch();
    startTest(async () => {
      const result = await safe(sendTestEmailAction)();
      setStatus(result.ok ? { kind: "ok", text: `Test email sent to ${myEmail}. Check the inbox.` } : { kind: "error", text: result.error });
    });
  }

  return (
    <section aria-labelledby="email-settings" className="mt-8 max-w-xl border-t border-line pt-5">
      <h2 id="email-settings" className="m-0 text-[13px] font-medium text-fg">
        Email
      </h2>
      <p className="mb-4 mt-1 text-xs text-fg-3">
        PTM sends this Workspace&apos;s invitations and @mention and assignment emails through your own SMTP server. Save the settings, then send yourself a test email.
      </p>
      <form onSubmit={save} className="flex flex-col gap-4">
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <TextField label="SMTP host" value={host} placeholder="smtp.example.com" autoComplete="off" onChange={(e) => (setHost(e.target.value), touch())} />
          <TextField label="Port" value={port} inputMode="numeric" autoComplete="off" onChange={(e) => (setPort(e.target.value.replace(/\D/g, "")), touch())} />
        </div>

        <div role="radiogroup" aria-label="Security" className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-fg">Security</span>
          <div className="flex flex-wrap gap-2">
            {smtpSecurityOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={security === option.value}
                onClick={() => chooseSecurity(option.value)}
                className={cn(
                  "touch-target h-8 rounded-control border px-3 text-[13px] outline-none focus-visible:ring-[3px] focus-visible:ring-accent-tint",
                  security === option.value ? "border-accent bg-accent-tint text-fg" : "border-line text-fg-2 hover:border-line-strong",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-fg-3">{smtpSecurityOptions.find((o) => o.value === security)?.hint}</p>
        </div>

        <div className="grid grid-cols-2 gap-3 @max-[600px]:grid-cols-1">
          <TextField label="Username" value={username} autoComplete="off" hint="Leave empty if the server needs no login." onChange={(e) => (setUsername(e.target.value), touch())} />
          <TextField
            label="Password"
            type="password"
            value={password}
            autoComplete="new-password"
            placeholder={hasPassword ? "Saved. Leave blank to keep" : ""}
            disabled={username.trim() === ""}
            onChange={(e) => (setPassword(e.target.value), touch())}
          />
        </div>

        <div className="grid grid-cols-2 gap-3 @max-[600px]:grid-cols-1">
          <TextField label="From address" type="email" value={fromEmail} placeholder="no-reply@example.com" autoComplete="off" onChange={(e) => (setFromEmail(e.target.value), touch())} />
          <TextField label="From name (optional)" value={fromName} placeholder="PTM" autoComplete="off" onChange={(e) => (setFromName(e.target.value), touch())} />
        </div>

        <label className="flex items-center gap-2 text-[13px] text-fg max-md:py-3">
          <input type="checkbox" checked={enabled} onChange={(e) => (setEnabled(e.target.checked), touch())} className="size-4 accent-[var(--color-accent)]" />
          Send email from this Workspace
        </label>

        {error && (
          <p role="alert" className="text-xs text-danger-text">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending || !host.trim() || !port || !fromEmail.trim()}>
            Save
          </Button>
          <Button type="button" variant="ghost" onClick={test} disabled={testing || pending || !isSaved}>
            {testing ? "Sending…" : "Send a test email"}
          </Button>
          <p role="status" className={cn("text-xs", status?.kind === "error" ? "text-danger-text" : "text-success-text")}>
            {status?.text ?? ""}
          </p>
        </div>
        {isSaved && <p className="-mt-2 text-xs text-fg-3">The test goes to {myEmail}, using the saved settings.</p>}
      </form>
    </section>
  );
}
