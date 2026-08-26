import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * SSRF protection for user-supplied scan URLs.
 *
 * The scanner loads arbitrary URLs in a headless browser, so without guards a
 * caller could point it at cloud metadata endpoints (169.254.169.254), internal
 * services (localhost, private ranges) or the local filesystem (file://).
 * This module rejects those before the URL ever reaches Playwright.
 */
export class SsrfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsrfError";
  }
}

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

/** Convert a dotted IPv4 string to a 32-bit unsigned integer. */
function ipv4ToLong(ip: string): number {
  return ip.split(".").reduce((acc, part) => (acc << 8) + parseInt(part, 10), 0) >>> 0;
}

/** True if an IPv4 address falls inside a blocked range. */
function isBlockedIPv4(ip: string): boolean {
  const long = ipv4ToLong(ip);
  const ranges: Array<[string, number]> = [
    ["0.0.0.0", 8], // "this" network
    ["10.0.0.0", 8], // private
    ["100.64.0.0", 10], // carrier-grade NAT
    ["127.0.0.0", 8], // loopback
    ["169.254.0.0", 16], // link-local (incl. cloud metadata 169.254.169.254)
    ["172.16.0.0", 12], // private
    ["192.0.0.0", 24], // IETF protocol assignments
    ["192.0.2.0", 24], // TEST-NET-1
    ["192.168.0.0", 16], // private
    ["198.18.0.0", 15], // benchmarking
    ["198.51.100.0", 24], // TEST-NET-2
    ["203.0.113.0", 24], // TEST-NET-3
    ["224.0.0.0", 4], // multicast
    ["240.0.0.0", 4], // reserved / broadcast
  ];
  for (const [base, bits] of ranges) {
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    if ((long & mask) === (ipv4ToLong(base) & mask)) return true;
  }
  return false;
}

/** True if an IPv6 address is loopback, unique-local, link-local or an embedded blocked IPv4. */
function isBlockedIPv6(ip: string): boolean {
  const addr = ip.toLowerCase().split("%")[0]; // strip zone id
  if (addr === "::1" || addr === "::") return true; // loopback / unspecified
  if (addr.startsWith("fe80") || addr.startsWith("fe9") || addr.startsWith("fea") || addr.startsWith("feb"))
    return true; // link-local fe80::/10
  if (addr.startsWith("fc") || addr.startsWith("fd")) return true; // unique-local fc00::/7
  if (addr.startsWith("ff")) return true; // multicast
  // IPv4-mapped / IPv4-compatible (::ffff:a.b.c.d or ::a.b.c.d)
  const mapped = addr.match(/(?:::ffff:|::)(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isBlockedIPv4(mapped[1]);
  return false;
}

function isBlockedIP(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return isBlockedIPv4(ip);
  if (family === 6) return isBlockedIPv6(ip);
  return true; // unknown format — reject
}

/**
 * Validate a user-supplied URL for scanning. Rejects non-http(s) schemes and
 * any hostname that resolves to a private/loopback/link-local/reserved address.
 * Returns the parsed URL on success; throws {@link SsrfError} otherwise.
 */
export async function assertUrlAllowed(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SsrfError("Invalid URL");
  }

  if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
    throw new SsrfError(`Unsupported protocol "${url.protocol}" — only http and https are allowed`);
  }

  const host = url.hostname;
  if (!host) throw new SsrfError("URL has no host");

  // Block obvious hostnames without a DNS round-trip.
  const lowerHost = host.toLowerCase();
  if (lowerHost === "localhost" || lowerHost.endsWith(".localhost")) {
    throw new SsrfError("Target host is not allowed");
  }

  // Literal IP: check directly. Hostname: resolve every address it maps to.
  let addresses: string[];
  if (isIP(host)) {
    addresses = [host.replace(/^\[|\]$/g, "")];
  } else {
    try {
      const resolved = await lookup(host, { all: true });
      addresses = resolved.map((r) => r.address);
    } catch {
      throw new SsrfError(`Could not resolve host "${host}"`);
    }
    if (addresses.length === 0) throw new SsrfError(`Host "${host}" did not resolve`);
  }

  for (const address of addresses) {
    if (isBlockedIP(address)) {
      throw new SsrfError("Target host resolves to a private or reserved address");
    }
  }

  return url;
}
