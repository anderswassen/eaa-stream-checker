import axe from "axe-core";

/**
 * Which WCAG success criteria can the installed axe-core test at all?
 *
 * A clause is only allowed to say "pass" when at least one automated rule
 * exists for it. This module reads the rule metadata of the axe-core version
 * that is actually installed, so the answer follows the dependency instead of
 * a hand-written list.
 */

export interface AxeRuleMeta {
  ruleId: string;
  tags: string[];
}

/** Tags axe-core leaves out of a tag-selected run unless asked for by name. */
const EXCLUDED_BY_DEFAULT = ["experimental", "deprecated"];

/**
 * Extract WCAG success criteria from axe-core tags: "wcag111" is 1.1.1,
 * "wcag1410" is 1.4.10. Level tags such as "wcag2aa" do not match.
 */
export function wcagCriteriaFromTags(tags: string[]): string[] {
  const criteria: string[] = [];
  for (const tag of tags) {
    const match = /^wcag(\d)(\d)(\d+)$/.exec(tag);
    if (match) criteria.push(`${match[1]}.${match[2]}.${match[3]}`);
  }
  return criteria;
}

/**
 * Pure derivation: given rule metadata and the tags a scan runs with, return
 * criterion -> ids of the rules that test it. A rule runs when it carries one
 * of the active tags and is not experimental or deprecated (the same selection
 * axe-core makes for `runOnly` with tags).
 */
export function deriveCoverage(rules: AxeRuleMeta[], activeTags: string[]): Map<string, string[]> {
  const coverage = new Map<string, string[]>();
  for (const rule of rules) {
    if (!rule.tags.some((t) => activeTags.includes(t))) continue;
    if (rule.tags.some((t) => EXCLUDED_BY_DEFAULT.includes(t) && !activeTags.includes(t))) continue;
    for (const criterion of wcagCriteriaFromTags(rule.tags)) {
      const list = coverage.get(criterion) ?? [];
      list.push(rule.ruleId);
      coverage.set(criterion, list);
    }
  }
  return coverage;
}

const cache = new Map<string, Map<string, string[]>>();

/** Coverage of the installed axe-core for a tag set. Computed once per tag set. */
export function getAxeCoverage(activeTags: string[]): Map<string, string[]> {
  const key = [...activeTags].sort().join(",");
  let coverage = cache.get(key);
  if (!coverage) {
    // getRules() with no argument returns every rule, including deprecated ones.
    coverage = deriveCoverage(axe.getRules() as AxeRuleMeta[], activeTags);
    cache.set(key, coverage);
  }
  return coverage;
}

export function installedAxeVersion(): string {
  return axe.version;
}
