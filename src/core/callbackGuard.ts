import { lookup } from "dns/promises";
import { BlockList, isIP } from "net";

const blocked = new BlockList();
for (const [network, prefix] of [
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
  blocked.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blocked.addSubnet(network, prefix, "ipv6");
}

export class BlockedCallbackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlockedCallbackError";
  }
}

/** IPv4-mapped IPv6 in dotted (::ffff:127.0.0.1) or hex (::ffff:7f00:1, as URL parsing emits). */
function unmapIPv4(address: string): string | null {
  const dotted = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (dotted) return dotted[1];
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(address);
  if (!hex) return null;
  const [high, low] = [parseInt(hex[1], 16), parseInt(hex[2], 16)];
  return [high >> 8, high & 255, low >> 8, low & 255].join(".");
}

export function isPrivateAddress(address: string): boolean {
  const mapped = unmapIPv4(address);
  if (mapped) return blocked.check(mapped, "ipv4");
  const family = isIP(address);
  if (family === 0) return true;
  return blocked.check(address, family === 4 ? "ipv4" : "ipv6");
}

/**
 * Rejects callbacks whose host resolves to any loopback, private, link-local or otherwise
 * non-public address. fetch() resolves the name again afterwards, so a host that changes its
 * DNS answer in between can still slip through; checking before every run narrows that window.
 */
export async function assertPublicCallback(callback: string): Promise<void> {
  const host = new URL(callback).hostname.replace(/^\[|\]$/g, "");
  let addresses: string[];
  try {
    addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  } catch {
    throw new BlockedCallbackError(`Callback host ${host} could not be resolved`);
  }
  const offending = addresses.find(isPrivateAddress);
  if (offending) {
    throw new BlockedCallbackError(
      `Callback host ${host} resolves to non-public address ${offending}`
    );
  }
}
