import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * SSRF protection for user-supplied scan URLs and for every request the
 * scanned page makes.
 *
 * The scanner loads arbitrary URLs in a headless browser, so without guards a
 * caller could point it at cloud metadata endpoints (169.254.169.254), internal
 * services (localhost, private ranges) or the local filesystem (file://).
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

const BLOCKED_V4: Array<[number, number]> = (
  [
    ["0.0.0.0", 8], // "this" network
    ["10.0.0.0", 8], // private
    ["100.64.0.0", 10], // carrier-grade NAT
    ["127.0.0.0", 8], // loopback
    ["169.254.0.0", 16], // link-local (incl. cloud metadata 169.254.169.254)
    ["172.16.0.0", 12], // private
    ["192.0.0.0", 24], // IETF protocol assignments
    ["192.0.2.0", 24], // TEST-NET-1
    ["192.88.99.0", 24], // 6to4 relay anycast
    ["192.168.0.0", 16], // private
    ["198.18.0.0", 15], // benchmarking
    ["198.51.100.0", 24], // TEST-NET-2
    ["203.0.113.0", 24], // TEST-NET-3
    ["224.0.0.0", 4], // multicast
    ["240.0.0.0", 4], // reserved / broadcast
  ] as Array<[string, number]>
).map(([base, bits]) => [ipv4ToLong(base), bits]);

/** True if an IPv4 address falls inside a blocked range. */
export function isBlockedIPv4(ip: string): boolean {
  const long = ipv4ToLong(ip);
  for (const [base, bits] of BLOCKED_V4) {
    const mask = (0xffffffff << (32 - bits)) >>> 0;
    if ((long & mask) === (base & mask)) return true;
  }
  return false;
}

/** Expand an IPv6 literal into eight 16-bit groups. Returns null if malformed. */
function parseIPv6(input: string): number[] | null {
  let addr = input.toLowerCase().split("%")[0];
  // Trailing dotted IPv4 (::ffff:1.2.3.4, 64:ff9b::1.2.3.4)
  const lastColon = addr.lastIndexOf(":");
  const tail = addr.slice(lastColon + 1);
  if (tail.includes(".")) {
    if (isIP(tail) !== 4) return null;
    const long = ipv4ToLong(tail);
    addr = `${addr.slice(0, lastColon + 1)}${(long >>> 16).toString(16)}:${(long & 0xffff).toString(16)}`;
  }
  const halves = addr.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? missing !== 0 : missing < 0) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...rest].map((g) =>
    parseInt(g, 16)
  );
  if (groups.length !== 8 || groups.some((g) => Number.isNaN(g) || g < 0 || g > 0xffff)) return null;
  return groups;
}

function embeddedV4(hi: number, lo: number): string {
  return `${hi >>> 8}.${hi & 0xff}.${lo >>> 8}.${lo & 0xff}`;
}

/**
 * True if an IPv6 address is loopback, unspecified, unique-local, link-local,
 * multicast, documentation, or a transition address (IPv4-mapped/compatible,
 * NAT64, 6to4, Teredo) which can reach IPv4 space indirectly.
 */
export function isBlockedIPv6(ip: string): boolean {
  const g = parseIPv6(ip);
  if (!g) return true; // unparseable: reject
  const allZeroTo = (n: number) => g.slice(0, n).every((x) => x === 0);

  if (allZeroTo(7) && (g[7] === 0 || g[7] === 1)) return true; // :: and ::1
  if ((g[0] & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((g[0] & 0xffc0) === 0xfec0) return true; // deprecated site-local fec0::/10
  if ((g[0] & 0xfe00) === 0xfc00) return true; // unique-local fc00::/7
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast ff00::/8
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation 2001:db8::/32
  if (allZeroTo(5) && g[5] === 0xffff) return isBlockedIPv4(embeddedV4(g[6], g[7])); // IPv4-mapped
  if (allZeroTo(6)) return true; // IPv4-compatible ::a.b.c.d (deprecated)
  if (g[0] === 0x64 && g[1] === 0xff9b) return true; // NAT64 64:ff9b::/96 and 64:ff9b:1::/48
  if (g[0] === 0x2002) return true; // 6to4 2002::/16
  if (g[0] === 0x2001 && g[1] === 0) return true; // Teredo 2001::/32
  return false;
}

export function isBlockedIP(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return isBlockedIPv4(ip);
  if (family === 6) return isBlockedIPv6(ip);
  return true; // unknown format: reject
}

export interface ResolvedHost {
  address: string;
  family: 4 | 6;
}

/**
 * Resolve a hostname (or IP literal) and return an address that is safe to
 * connect to. Throws {@link SsrfError} if ANY address it maps to is blocked.
 */
export async function resolveAllowedHost(rawHost: string): Promise<ResolvedHost> {
  const host = rawHost.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host) throw new SsrfError("URL has no host");

  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) {
    throw new SsrfError("Target host is not allowed");
  }

  let addresses: Array<{ address: string; family: number }>;
  const literal = isIP(host);
  if (literal) {
    addresses = [{ address: host, family: literal }];
  } else {
    try {
      addresses = await lookup(host, { all: true });
    } catch {
      throw new SsrfError(`Could not resolve host "${host}"`);
    }
    if (addresses.length === 0) throw new SsrfError(`Host "${host}" did not resolve`);
  }

  for (const { address } of addresses) {
    if (isBlockedIP(address)) {
      throw new SsrfError("Target host resolves to a private or reserved address");
    }
  }
  return { address: addresses[0].address, family: addresses[0].family === 6 ? 6 : 4 };
}

/**
 * Validate a URL for scanning. Rejects non-http(s) schemes, embedded
 * credentials, and any hostname that resolves to a private, loopback,
 * link-local or otherwise reserved address.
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
    throw new SsrfError(`Unsupported protocol "${url.protocol}". Only http and https are allowed`);
  }
  if (!url.hostname) throw new SsrfError("URL has no host");
  if (url.username || url.password) throw new SsrfError("URLs with embedded credentials are not allowed");

  await resolveAllowedHost(url.hostname);
  return url;
}

/**
 * Per-scan checker for the requests a page makes. Caches the verdict per
 * origin for the lifetime of one browser context so a page with hundreds of
 * requests does not trigger hundreds of DNS lookups.
 */
export function createRequestGuard(): (rawUrl: string) => Promise<boolean> {
  const verdicts = new Map<string, Promise<boolean>>();
  return (rawUrl: string) => {
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      return Promise.resolve(false);
    }
    // In-memory schemes never leave the browser.
    if (url.protocol === "data:" || url.protocol === "blob:" || url.protocol === "about:") {
      return Promise.resolve(true);
    }
    const protocol = url.protocol === "ws:" ? "http:" : url.protocol === "wss:" ? "https:" : url.protocol;
    if (!ALLOWED_PROTOCOLS.has(protocol)) return Promise.resolve(false);

    const key = url.hostname;
    let verdict = verdicts.get(key);
    if (!verdict) {
      verdict = resolveAllowedHost(url.hostname).then(
        () => true,
        () => false
      );
      verdicts.set(key, verdict);
    }
    return verdict;
  };
}
