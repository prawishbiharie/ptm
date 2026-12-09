"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { timeAgo } from "@/lib/time-ago";
import type { Device } from "@/server/account/account";
import { signOutDeviceAction, signOutOtherDevicesAction } from "./actions";
import { safe } from "@/lib/safe-action";

/** Where the person is signed in, with a way to end any other session. */
export function Devices({ devices }: { devices: Device[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const others = devices.filter((d) => !d.isCurrent);

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) setError(result.error ?? "Something went wrong.");
    });
  }

  return (
    <div className="max-w-xl">
      <ul className="m-0 list-none p-0">
        {devices.map((device) => (
          <li key={device.handle} className="flex items-center gap-3 border-b border-line px-1 py-2.5 text-sm last:border-b-0">
            <span className="min-w-0 truncate text-fg">{device.name}</span>
            {device.isCurrent && <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-fg-2">This device</span>}
            <time dateTime={device.lastActive} suppressHydrationWarning className="ml-auto flex-none text-[13px] text-fg-3">
              {device.isCurrent ? "Active now" : `Active ${timeAgo(device.lastActive)}`}
            </time>
            {!device.isCurrent && (
              <Button variant="ghost" disabled={pending} onClick={() => run(() => safe(signOutDeviceAction)(device.handle))}>
                Sign out
              </Button>
            )}
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <Button variant="secondary" className="mt-3" disabled={pending} onClick={() => run(signOutOtherDevicesAction)}>
          Sign out of all other devices
        </Button>
      )}
      <p role="status" className="mt-2 min-h-4 text-xs text-danger-text">
        {error}
      </p>
    </div>
  );
}
