import { spawn } from "node:child_process";
import { chromium, type Browser, type Page, type BrowserContext } from "playwright-core";
import { existsSync } from "node:fs";
import { assertUrlAllowed, createRequestGuard } from "../utils/ssrf.js";
import { startEgressProxy, type EgressProxy } from "../utils/egress-proxy.js";
import { BROWSER_INIT_SCRIPT } from "./streaming/dom-utils.js";

let browser: Browser | null = null;
/** Shared by every caller that arrives while a launch is in progress. */
let launching: Promise<Browser> | null = null;
let egressProxy: EgressProxy | null = null;

/** Fixed navigation timeout. Never taken from the caller, never 0 (0 would mean "no limit"). */
export const NAVIGATION_TIMEOUT_MS = 45_000;
const MAX_SCREENSHOT_WIDTH = 1280;
const MAX_SCREENSHOT_HEIGHT = 720;
const MAX_SCREENSHOT_BYTES = 150_000;

const LAUNCH_ARGS = [
  "--no-sandbox",
  "--disable-setuid-sandbox",
  "--disable-dev-shm-usage",
  "--disable-gpu",
  "--disable-software-rasterizer",
  "--no-zygote",
];

/** A scan that cannot produce a result, with a message that is safe to show to the user. */
export class ScanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScanError";
  }
}

// Find Chromium binary: env var, system install (Alpine/Debian), or Playwright default
function findChromium(): string | undefined {
  const envPath = process.env.CHROMIUM_PATH;
  if (envPath && existsSync(envPath)) return envPath;
  if (envPath) console.warn(`[crawler] CHROMIUM_PATH set to "${envPath}" but file does not exist`);

  const candidates = [
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
    "/usr/lib/chromium/chromium",
    "/usr/lib/chromium-browser/chromium-browser",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/snap/bin/chromium",
    "/opt/chromium/chrome",
  ];
  return candidates.find((path) => existsSync(path));
}

/**
 * Last-resort browser install, started once at server start-up (never during a
 * request) and without blocking the event loop. Scans that arrive while it
 * runs wait for it. Mirrors the install steps of the postinstall script.
 */
let installing: Promise<void> | null = null;

function defaultChromiumExists(): boolean {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
}

function runShell(command: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("sh", ["-c", command], { stdio: "ignore" });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`exit code ${code}`));
    });
  });
}

export function ensureChromiumAtStartup(): void {
  if (installing || findChromium() || defaultChromiumExists()) return;
  console.warn("[crawler] No Chromium found at start-up, trying to install it in the background");
  const command = existsSync("/etc/alpine-release")
    ? 'V=$(cut -d. -f1,2 /etc/alpine-release); apk add --no-cache --repository=https://dl-cdn.alpinelinux.org/alpine/v$V/community chromium nss freetype harfbuzz ca-certificates ttf-freefont || apk add --no-cache chromium nss freetype harfbuzz ca-certificates ttf-freefont'
    : "npx playwright-core install chromium";
  installing = runShell(command, 240_000)
    .then(() => console.log("[crawler] Background Chromium install finished"))
    .catch((err) => console.warn(`[crawler] Background Chromium install failed: ${err instanceof Error ? err.message : err}`))
    .finally(() => {
      installing = null;
    });
}

async function launchBrowser(): Promise<Browser> {
  if (installing) await installing;
  const executablePath = findChromium();

  // All browser traffic goes through a local proxy that refuses private and
  // reserved addresses on every hop (see utils/egress-proxy.ts).
  // EGRESS_PROXY=off turns it off; request-level checks still apply.
  if (!egressProxy && process.env.EGRESS_PROXY !== "off") {
    egressProxy = await startEgressProxy();
  }

  try {
    const instance = await chromium.launch({
      ...(executablePath ? { executablePath } : {}),
      headless: true,
      args: LAUNCH_ARGS,
      ...(egressProxy ? { proxy: { server: egressProxy.url } } : {}),
    });
    console.log(`[crawler] Browser launched${executablePath ? ` (${executablePath})` : ""}`);
    instance.on("disconnected", () => {
      if (browser === instance) browser = null;
    });
    return instance;
  } catch (err) {
    // No install attempts at request time: installing a browser can take
    // minutes and would block every other request. Fail with instructions.
    console.error("[crawler] Chromium launch failed:", err);
    throw new ScanError(
      "The scanner's browser could not be started. Chromium is missing or broken on the server: install it with `npx playwright-core install chromium` or set CHROMIUM_PATH."
    );
  }
}

async function getBrowser(): Promise<Browser> {
  if (browser && browser.isConnected()) return browser;
  if (!launching) {
    launching = launchBrowser()
      .then((instance) => {
        browser = instance;
        return instance;
      })
      .finally(() => {
        launching = null;
      });
  }
  return launching;
}

export interface CrawlResult {
  page: Page;
  context: BrowserContext;
  url: string;
  title: string;
}

/** Close a context without ever throwing (it may already be gone). */
export async function closeContext(context: BrowserContext | undefined | null): Promise<void> {
  if (!context) return;
  try {
    await context.close();
  } catch {
    // already closed, or the browser went away
  }
}

/**
 * Crawl a URL using Playwright headless Chromium.
 * Returns the Page (still open) for further analysis. The caller must close
 * the context. If anything here fails, the context is closed before throwing.
 *
 * `onContext` is told about the context as soon as it exists, so a caller
 * with a deadline can close it from outside.
 */
export async function crawlPage(url: string, onContext?: (context: BrowserContext) => void): Promise<CrawlResult> {
  // Defense in depth: validate the seed URL even if the caller already did.
  await assertUrlAllowed(url);

  const instance = await getBrowser();

  const context = await instance.newContext({
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    viewport: { width: 1920, height: 1080 },
    locale: "en-US",
    // Service workers would make requests the route handler never sees.
    serviceWorkers: "block",
    acceptDownloads: false,
  });
  onContext?.(context);

  try {
    // Inject shadow-DOM-piercing query helpers + the tsx/esbuild __name shim
    // before any page script runs, so streaming detectors work in shadow DOM
    // and during `npm run dev`.
    await context.addInitScript(BROWSER_INIT_SCRIPT);

    // SSRF: check EVERY request the page makes (documents, frames, scripts,
    // images, fetch/XHR, media, caption files), not only navigations, and
    // abort anything that targets a private or reserved host.
    const isAllowed = createRequestGuard();
    await context.route("**/*", async (route) => {
      try {
        if (await isAllowed(route.request().url())) await route.continue();
        else await route.abort("blockedbyclient");
      } catch {
        // the page or context closed while we were deciding
      }
    });
    // WebSockets also pass through the egress proxy. Without it, check them here.
    if (!egressProxy) await context.routeWebSocket(/.*/, async (ws) => {
      try {
        if (await isAllowed(ws.url())) ws.connectToServer();
        else await ws.close({ code: 1008, reason: "blocked" });
      } catch {
        // context closed
      }
    });

    const page = await context.newPage();
    page.setDefaultTimeout(NAVIGATION_TIMEOUT_MS);
    page.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);

    // Use "domcontentloaded" instead of "networkidle" because streaming sites
    // keep connections open for video streams and never reach network idle.
    let response;
    try {
      response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: NAVIGATION_TIMEOUT_MS });
    } catch (err) {
      throw new ScanError(describeNavigationError(err));
    }

    // An error page is not the site: do not scan it and call it a result.
    const status = response?.status() ?? 0;
    if (status >= 400) {
      throw new ScanError(
        `The page could not be scanned: the server answered with HTTP ${status}${statusHint(status)}.`
      );
    }

    // Redirects are followed by the browser. Make sure we did not end up
    // somewhere we would not have agreed to go.
    await assertUrlAllowed(page.url());

    // Give JS-heavy players time to initialize
    await page.waitForTimeout(2000);

    const title = await page.title();
    return { page, context, url, title };
  } catch (err) {
    await closeContext(context);
    throw err;
  }
}

function statusHint(status: number): string {
  if (status === 401 || status === 403) return " (access denied, the site may block automated visitors or need a login)";
  if (status === 404 || status === 410) return " (page not found)";
  if (status === 429) return " (too many requests)";
  if (status >= 500) return " (server error)";
  return "";
}

function describeNavigationError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (/ERR_BLOCKED_BY_CLIENT|ERR_TUNNEL_CONNECTION_FAILED|ERR_PROXY/i.test(message)) {
    return "The page could not be loaded: the address, or an address it redirects to, is not allowed or could not be reached.";
  }
  if (/ERR_NAME_NOT_RESOLVED/i.test(message)) return "The page could not be loaded: the host name does not exist.";
  if (/Timeout/i.test(message)) {
    return `The page did not load within ${NAVIGATION_TIMEOUT_MS / 1000} seconds.`;
  }
  if (/ERR_CERT|SSL/i.test(message)) return "The page could not be loaded: the site's security certificate is not valid.";
  if (/ERR_CONNECTION|ERR_ADDRESS|ERR_EMPTY_RESPONSE|ERR_ABORTED/i.test(message)) {
    return "The page could not be loaded: the server did not answer.";
  }
  return `The page could not be loaded: ${message.split("\n")[0].slice(0, 200)}`;
}

/**
 * Extract internal links from the current page (same origin only).
 */
export async function extractInternalLinks(
  page: Page,
  baseUrl: string,
  maxLinks: number = 10
): Promise<string[]> {
  const origin = new URL(baseUrl).origin;
  const links: string[] = await page.evaluate(
    ({ origin, max }) => {
      const anchors = Array.from(document.querySelectorAll("a[href]"));
      const seen = new Set<string>();
      const result: string[] = [];
      for (const a of anchors) {
        if (result.length >= max) break;
        try {
          const url = new URL((a as HTMLAnchorElement).href);
          // Same origin, no hash-only links, no javascript:
          if (
            url.origin === origin &&
            url.protocol.startsWith("http") &&
            !seen.has(url.pathname)
          ) {
            seen.add(url.pathname);
            result.push(url.href);
          }
        } catch {
          // skip invalid URLs
        }
      }
      return result;
    },
    { origin, max: maxLinks }
  );
  return links;
}

/**
 * Capture a screenshot of a specific element by CSS selector.
 * Returns a base64 data URI or undefined if the element can't be captured.
 * The image is clipped to a fixed maximum area and dropped if it is still too
 * large, because screenshots are kept with the audit in memory and in the
 * database.
 */
export async function screenshotElement(
  page: Page,
  selector: string
): Promise<string | undefined> {
  try {
    const element = await page.$(selector);
    if (!element) return undefined;
    await element.scrollIntoViewIfNeeded({ timeout: 2000 });
    const box = await element.boundingBox();
    if (!box || box.width < 1 || box.height < 1) return undefined;
    const viewport = page.viewportSize() ?? { width: 1920, height: 1080 };
    const x = Math.max(0, box.x);
    const y = Math.max(0, box.y);
    const width = Math.min(box.width - (x - box.x), MAX_SCREENSHOT_WIDTH, viewport.width - x);
    const height = Math.min(box.height - (y - box.y), MAX_SCREENSHOT_HEIGHT, viewport.height - y);
    if (width < 1 || height < 1) return undefined;
    const buffer = await page.screenshot({
      type: "jpeg",
      quality: 60,
      clip: { x, y, width, height },
      timeout: 5000,
    });
    if (buffer.length > MAX_SCREENSHOT_BYTES) return undefined;
    return `data:image/jpeg;base64,${buffer.toString("base64")}`;
  } catch {
    return undefined;
  }
}

/**
 * Close the browser instance (for graceful shutdown).
 */
export async function closeBrowser(): Promise<void> {
  const instance = browser ?? (launching ? await launching.catch(() => null) : null);
  browser = null;
  if (instance) await instance.close().catch(() => {});
  if (egressProxy) {
    await egressProxy.close().catch(() => {});
    egressProxy = null;
  }
}
