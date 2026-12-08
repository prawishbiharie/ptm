import "server-only";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

/** Addresses that are not on the public internet: loopback, private, link-local (cloud metadata), and so on. */
const internal = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  internal.addSubnet(net, prefix, "ipv4");
}
for (const [net, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  internal.addSubnet(net, prefix, "ipv6");
}

/** IPv4 addresses that arrive wrapped as IPv6 (`::ffff:10.0.0.1`) are checked as the IPv4 address. */
function isInternal(address: string) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  const ip = mapped ? mapped[1] : address;
  return internal.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");
}

/**
 * Resolves the SMTP host once and returns the address to connect to. The host is typed by a
 * Workspace Admin, so in production it must not point at the server's own network (a request to an
 * internal service or the cloud metadata address). Development allows local addresses, so a local
 * mail catcher on localhost:1025 works. Connecting to the returned address, not the name, closes the
 * gap where a name resolves differently the second time.
 */
export async function resolveSmtpHost(host: string): Promise<{ ok: true; address: string } | { ok: false; error: string }> {
  let addresses: string[];
  try {
    addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  } catch {
    return { ok: false, error: `Could not find the server “${host}”. Check the host name.` };
  }
  if (addresses.length === 0) return { ok: false, error: `Could not find the server “${host}”. Check the host name.` };
  if (process.env.NODE_ENV === "production" && addresses.some(isInternal)) {
    return { ok: false, error: "That host is on a private network. Use your mail provider's public SMTP address." };
  }
  return { ok: true, address: addresses[0] };
}
