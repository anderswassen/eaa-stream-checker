import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "playwright-core";
import type { AxeResults } from "axe-core";
import type { AuditViolation, IncompleteResult } from "../types/audit.js";
import { mapWcagCriteriaToClauseIds } from "../mappings/en301549.js";
import { wcagCriteriaFromTags } from "./axe-coverage.js";
import { screenshotElement } from "./crawler.js";

const AXE_TIMEOUT_MS = 90_000;
/** Screenshots are stored with the audit, so keep them few and small. */
export const MAX_SCREENSHOTS_PER_PAGE = 10;
const MAX_NODES_PER_VIOLATION = 10;
const MAX_NODE_HTML_CHARS = 1000;

export interface AnalysisResult {
  violations: AuditViolation[];
  incompleteResults: IncompleteResult[];
  passes: number;
  incomplete: number;
  inapplicable: number;
  colorContrastSkipped: boolean;
  screenshotsTaken: number;
}

export interface AnalyzeOptions {
  /** axe-core tags from the framework profile. Never taken from the caller of the API. */
  tags: string[];
  pageUrl?: string;
  disableColorContrast?: boolean;
  /** How many screenshots this page may still add to the audit (0 disables them) */
  screenshotBudget?: number;
}

class AxeTimeoutError extends Error {}

function buildAxe(page: Page, tags: string[], disableColorContrast: boolean): AxeBuilder {
  // No excludes: iframes and aria-hidden regions are part of the page and are
  // analyzed like everything else.
  const axe = new AxeBuilder({ page }).withTags(tags);
  if (disableColorContrast) {
    // color-contrast is the slowest axe rule by far. It is switched off only
    // when a page is too heavy to finish, and the report then says so.
    axe.disableRules(["color-contrast"]);
  }
  return axe;
}

/** Run axe with a time limit. The timer is cleared and a late rejection is swallowed. */
async function runAxe(page: Page, tags: string[], disableColorContrast: boolean): Promise<AxeResults> {
  const run = buildAxe(page, tags, disableColorContrast).analyze();
  run.catch(() => {}); // if we stop waiting, a later failure must not crash the process
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      run,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new AxeTimeoutError(`axe-core analysis timed out after ${AXE_TIMEOUT_MS / 1000}s`)),
          AXE_TIMEOUT_MS
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Run axe-core accessibility analysis on a Playwright page.
 * On timeout, the page is reloaded (which ends the run that is still going in
 * the page, so the two cannot collide) and axe runs once more without
 * color-contrast, the slowest rule on heavy DOMs.
 */
export async function analyzePage(page: Page, options: AnalyzeOptions): Promise<AnalysisResult> {
  let colorContrastSkipped = options.disableColorContrast ?? false;

  let results: AxeResults;
  try {
    results = await runAxe(page, options.tags, colorContrastSkipped);
  } catch (err) {
    if (!(err instanceof AxeTimeoutError) || colorContrastSkipped) throw err;
    console.warn(`[analyzer] ${err.message}; reloading and retrying without color-contrast`);
    colorContrastSkipped = true;
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2000);
    results = await runAxe(page, options.tags, true);
  }

  const violations: AuditViolation[] = [];
  let screenshotsLeft = Math.min(options.screenshotBudget ?? MAX_SCREENSHOTS_PER_PAGE, MAX_SCREENSHOTS_PER_PAGE);
  let screenshotsTaken = 0;

  for (const v of results.violations) {
    const wcagCriteria = wcagCriteriaFromTags(v.tags);
    const en301549Clauses = mapWcagCriteriaToClauseIds(wcagCriteria);

    const nodes = [];
    const maxNodes = Math.min(v.nodes.length, MAX_NODES_PER_VIOLATION);
    for (let i = 0; i < maxNodes; i++) {
      const n = v.nodes[i];
      let screenshot: string | undefined;
      // One or two examples per rule are enough to locate the problem.
      // Only top-level targets: a selector inside a frame or shadow root is an array.
      const target = n.target[0];
      if (i < 2 && screenshotsLeft > 0 && n.target.length === 1 && typeof target === "string") {
        screenshot = await screenshotElement(page, target);
        if (screenshot) {
          screenshotsLeft--;
          screenshotsTaken++;
        }
      }
      nodes.push({
        html: n.html.length > MAX_NODE_HTML_CHARS ? `${n.html.slice(0, MAX_NODE_HTML_CHARS)}…` : n.html,
        target: n.target.map(String),
        failureSummary: n.failureSummary ?? "",
        screenshot,
        pageUrl: options.pageUrl,
      });
    }

    violations.push({
      id: v.id,
      impact: (v.impact ?? "minor") as AuditViolation["impact"],
      description: v.description,
      helpUrl: v.helpUrl,
      wcagCriteria,
      en301549Clauses,
      nodes,
    });
  }

  const incompleteResults: IncompleteResult[] = results.incomplete.map((r) => ({
    id: r.id,
    description: r.help || r.description,
    wcagCriteria: wcagCriteriaFromTags(r.tags),
    nodeCount: r.nodes.length,
  }));

  return {
    violations,
    incompleteResults,
    passes: results.passes.length,
    incomplete: results.incomplete.length,
    inapplicable: results.inapplicable.length,
    colorContrastSkipped,
    screenshotsTaken,
  };
}
