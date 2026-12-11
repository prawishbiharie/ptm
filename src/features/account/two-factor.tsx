"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/input";
import { safe } from "@/lib/safe-action";
import { confirmTwoFactorAction, disableTwoFactorAction, regenerateBackupCodesAction, startTwoFactorAction } from "./actions";

type Step =
  | { name: "idle" }
  | { name: "password"; then: "start" | "disable" | "codes" }
  | { name: "scan"; qrSvg: string; secret: string; backupCodes: string[] }
  | { name: "codes"; backupCodes: string[]; justEnabled: boolean };

/**
 * Two-factor authentication with an authenticator app (account settings). Turning it on: password, scan the QR code (or type the
 * key), confirm with the first code, then save the recovery codes, which are shown once. Turning it off, or making new recovery
 * codes, asks for the password again.
 */
export function TwoFactor({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>({ name: "idle" });
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  function reset() {
    setStep({ name: "idle" });
    setPassword("");
    setCode("");
    setError(null);
    setSaved(false);
  }

  function submitPassword(event: React.FormEvent) {
    event.preventDefault();
    if (step.name !== "password") return;
    const action = step.then;
    setError(null);
    startTransition(async () => {
      if (action === "start") {
        const result = await safe(startTwoFactorAction)(password);
        if (!result.ok) return setError(result.error);
        setPassword("");
        setStep({ name: "scan", qrSvg: result.qrSvg, secret: result.secret, backupCodes: result.backupCodes });
      } else if (action === "codes") {
        const result = await safe(regenerateBackupCodesAction)(password, code);
        if (!result.ok) return setError(result.error);
        setPassword("");
        setCode("");
        setStep({ name: "codes", backupCodes: result.backupCodes, justEnabled: false });
      } else {
        const result = await safe(disableTwoFactorAction)(password, code);
        if (!result.ok) return setError(result.error);
        reset();
        router.refresh();
      }
    });
  }

  function submitCode(event: React.FormEvent) {
    event.preventDefault();
    if (step.name !== "scan") return;
    const backupCodes = step.backupCodes;
    setError(null);
    startTransition(async () => {
      const result = await safe(confirmTwoFactorAction)(code);
      if (!result.ok) return setError(result.error);
      setCode("");
      setStep({ name: "codes", backupCodes, justEnabled: true });
      router.refresh();
    });
  }

  if (step.name === "password") {
    const label = step.then === "start" ? "Continue" : step.then === "codes" ? "Make new recovery codes" : "Turn off";
    return (
      <form onSubmit={submitPassword} className="flex max-w-md flex-col gap-4">
        <p className="m-0 text-[13px] text-fg-2">
          {step.then === "disable" ? "Enter your password to turn off two-factor authentication." : "Enter your password to continue."}
        </p>
        <TextField label="Password" type="password" autoComplete="current-password" autoFocus value={password} maxLength={128} error={error && /password/i.test(error) ? error : undefined} onChange={(event) => { setPassword(event.target.value); setError(null); }} />
        {step.then !== "start" && (
          <TextField
            label="Code from your app, or a recovery code"
            autoComplete="one-time-code"
            spellCheck={false}
            maxLength={24}
            value={code}
            hint="Keeps someone who finds your signed-in browser from changing this."
            error={error && !/password/i.test(error) ? error : undefined}
            onChange={(event) => { setCode(event.target.value); setError(null); }}
          />
        )}
        <div className="flex items-center gap-3">
          <Button type="submit" variant={step.then === "disable" ? "danger" : "secondary"} disabled={pending || !password || (step.then !== "start" && !code.trim())}>
            {label}
          </Button>
          <Button type="button" variant="ghost" onClick={reset}>
            Cancel
          </Button>
        </div>
      </form>
    );
  }

  if (step.name === "scan") {
    return (
      <form onSubmit={submitCode} className="flex max-w-md flex-col gap-4">
        <p className="m-0 text-[13px] text-fg-2">
          1. Scan this QR code with an authenticator app (Google Authenticator, 1Password, Authy, Microsoft Authenticator and others).
        </p>
        {/* The SVG is made by our own server from the secret; it contains no scripts. */}
        <div role="img" aria-label="QR code for your authenticator app" className="size-44 rounded-lg border border-line bg-white p-1 [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: step.qrSvg }} />
        <p className="m-0 text-[13px] text-fg-3">
          Cannot scan it? Enter this key in your app instead:{" "}
          <code className="select-all break-all rounded bg-hover px-1.5 py-0.5 font-mono text-xs text-fg">{step.secret}</code>
        </p>
        <p className="m-0 text-[13px] text-fg-2">2. Enter the 6-digit code your app now shows.</p>
        <TextField label="Code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus value={code} error={error ?? undefined} onChange={(event) => { setCode(event.target.value); setError(null); }} />
        <div className="flex items-center gap-3">
          <Button type="submit" variant="secondary" disabled={pending || code.replace(/\s/g, "").length < 6}>
            Turn on
          </Button>
          <Button type="button" variant="ghost" onClick={reset}>
            Cancel
          </Button>
        </div>
      </form>
    );
  }

  if (step.name === "codes") {
    const text = step.backupCodes.join("\n");
    return (
      <div className="flex max-w-md flex-col gap-4">
        {step.justEnabled && (
          <p role="status" className="m-0 rounded-lg bg-success-tint px-3 py-2 text-[13px] text-success-text">
            Two-factor authentication is on. From now on, signing in asks for a code.
          </p>
        )}
        <p className="m-0 text-[13px] text-fg-2">
          Save these recovery codes somewhere safe, such as a password manager. Each works once, if you lose your phone. They are shown only now.
        </p>
        <ul className="m-0 grid list-none grid-cols-2 gap-x-6 gap-y-1 rounded-lg border border-line bg-s2 p-3 font-mono text-[13px] text-fg">
          {step.backupCodes.map((backupCode) => (
            <li key={backupCode} className="select-all">
              {backupCode}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="secondary" onClick={() => navigator.clipboard?.writeText(text).catch(() => {})}>
            Copy codes
          </Button>
          <label className="flex items-center gap-2 text-[13px] text-fg-2">
            <input type="checkbox" checked={saved} onChange={(event) => setSaved(event.target.checked)} className="size-4 accent-[var(--accent)]" />
            I have saved them
          </label>
        </div>
        <div>
          <Button type="button" variant="secondary" disabled={!saved} onClick={reset}>
            Done
          </Button>
        </div>
      </div>
    );
  }

  return enabled ? (
    <div className="flex max-w-md flex-col gap-3">
      <p className="m-0 text-[13px] text-fg-2">
        <span className="font-medium text-success-text">On.</span> Signing in asks for a code from your authenticator app, after your password.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="secondary" onClick={() => setStep({ name: "password", then: "codes" })}>
          New recovery codes
        </Button>
        <Button type="button" variant="secondary" onClick={() => setStep({ name: "password", then: "disable" })}>
          Turn off
        </Button>
      </div>
    </div>
  ) : (
    <div className="flex max-w-md flex-col gap-3">
      <p className="m-0 text-[13px] text-fg-2">Add a second step to signing in: a 6-digit code from an authenticator app on your phone. It keeps your account safe even if your password leaks.</p>
      <div>
        <Button type="button" variant="secondary" onClick={() => setStep({ name: "password", then: "start" })}>
          Set up
        </Button>
      </div>
    </div>
  );
}
