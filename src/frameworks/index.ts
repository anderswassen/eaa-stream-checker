import { getAllClause9Mappings } from "../mappings/en301549.js";
import { V4_CLAUSE7_TITLES, V4_CLAUSE9_TITLES, V4_VOID_WCAG } from "../mappings/en301549-v4.js";
import type { FrameworkId, FrameworkInfo, FrameworkProfile, VideoClauseDef, WebCriterion } from "./types.js";
import { STANDARD_VIDEO_KEYS, TOOL_CHECKS } from "./video-checks.js";

export type { FrameworkId, FrameworkInfo, FrameworkProfile, VideoClauseDef, WebCriterion } from "./types.js";

export const DEFAULT_FRAMEWORK: FrameworkId = "en301549-v3";
export const FRAMEWORK_IDS: FrameworkId[] = ["en301549-v3", "en301549-v4", "ada-wcag21aa"];

const WCAG21_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/** WCAG criteria catalogue (title, help text, wcag22Only flag), in WCAG order. */
const CATALOGUE = Object.entries(getAllClause9Mappings()).map(([wcag, clause]) => ({ wcag, ...clause }));

const V3_CLAUSE7_TITLES: Record<string, string> = {
  "7.1.1": "Captioning playback",
  "7.1.2": "Captioning synchronization",
  "7.1.3": "Preservation of captioning",
  "7.1.4": "Captioning characteristics",
  "7.1.5": "Spoken subtitles",
  "7.2.1": "Audio description playback",
  "7.2.2": "Audio description synchronization",
  "7.2.3": "Preservation of audio description",
  "7.3": "User controls for captions and audio description",
};

const SPOKEN_SUBTITLES_HELP =
  "The player must be able to play spoken subtitles (subtitles read aloud on a separate audio track) when the content provides them.";
const SPOKEN_SUBTITLES_NOTE =
  "This tool does not test spoken subtitles. Check by hand that the player can play the spoken subtitle audio when the content provides it.";

function euVideoClauses(titles: Record<string, string>): Record<string, VideoClauseDef> {
  const out: Record<string, VideoClauseDef> = { ...TOOL_CHECKS };
  for (const key of STANDARD_VIDEO_KEYS) {
    out[key] = { clauseId: key, title: titles[key], kind: "standard" };
  }
  return out;
}

function euWebCriteria(opts: { wcag22: boolean; omit?: string[]; titles?: Record<string, string> }): WebCriterion[] {
  return CATALOGUE.filter((c) => (opts.wcag22 || !c.wcag22Only) && !(opts.omit ?? []).includes(c.wcag)).map((c) => ({
    wcag: c.wcag,
    clauseId: c.id,
    title: opts.titles?.[c.wcag] ?? c.title,
    helpText: c.helpText,
    ...(c.wcag22Only && { wcag22Only: true }),
  }));
}

const EN_V3: FrameworkProfile = {
  info: {
    id: "en301549-v3",
    label: "EU · EN 301 549 V3.2.1",
    region: "EU",
    standard: "EN 301 549 V3.2.1 (2021-03)",
    wcag: "WCAG 2.1 AA",
    description:
      "Choose this for European Accessibility Act work today. It is the version of the standard in general use.",
  },
  axeTags: WCAG21_TAGS,
  webCriteria: euWebCriteria({ wcag22: false }),
  videoClauses: euVideoClauses(V3_CLAUSE7_TITLES),
  untestedVideoClauses: [
    { clauseId: "7.1.5", title: V3_CLAUSE7_TITLES["7.1.5"], after: "7.1.4", helpText: SPOKEN_SUBTITLES_HELP, note: SPOKEN_SUBTITLES_NOTE },
  ],
};

const EN_V4: FrameworkProfile = {
  info: {
    id: "en301549-v4",
    label: "EU · EN 301 549 V4.1.1",
    region: "EU",
    standard: "EN 301 549 V4.1.1 (2026)",
    wcag: "WCAG 2.2 AA",
    description:
      "Choose this to prepare for the 2026 update of the European standard. It adds the WCAG 2.2 criteria and says subtitles where the older version says captions.",
  },
  axeTags: [...WCAG21_TAGS, "wcag22aa"],
  webCriteria: euWebCriteria({ wcag22: true, omit: V4_VOID_WCAG, titles: V4_CLAUSE9_TITLES }),
  videoClauses: euVideoClauses(V4_CLAUSE7_TITLES),
  untestedVideoClauses: [
    { clauseId: "7.1.5", title: V4_CLAUSE7_TITLES["7.1.5"], after: "7.1.4", helpText: SPOKEN_SUBTITLES_HELP, note: SPOKEN_SUBTITLES_NOTE },
  ],
};

/**
 * ADA profile: everything is identified by WCAG number. The three video checks
 * that have a WCAG equivalent become that criterion; the rest of the video
 * checks are the tool's own and get tool ids.
 */
const wcagTitle = (wcag: string) => CATALOGUE.find((c) => c.wcag === wcag)!.title;
const ADA_VIDEO: Record<string, VideoClauseDef> = {
  ...TOOL_CHECKS,
  "7.1.1": { clauseId: "1.2.2", title: wcagTitle("1.2.2"), kind: "standard", wcag: "1.2.2" },
  "ST-1": { clauseId: "1.2.4", title: wcagTitle("1.2.4"), kind: "standard", wcag: "1.2.4" },
  "7.2.1": { clauseId: "1.2.5", title: wcagTitle("1.2.5"), kind: "standard", wcag: "1.2.5" },
  "7.1.2": { clauseId: "ST-7", title: "Caption synchronization", kind: "tool", relatedCriteria: ["1.2.2"] },
  "7.1.3": { clauseId: "ST-8", title: "Captions preserved in delivery", kind: "tool", relatedCriteria: ["1.2.2"] },
  "7.1.4": { clauseId: "ST-9", title: "Caption display settings", kind: "tool" },
  "7.2.2": { clauseId: "ST-10", title: "Audio description synchronization", kind: "tool", relatedCriteria: ["1.2.5"] },
  "7.2.3": { clauseId: "ST-11", title: "Audio description preserved in delivery", kind: "tool", relatedCriteria: ["1.2.5"] },
  "7.3": { clauseId: "ST-12", title: "Controls for captions and audio description", kind: "tool" },
};

const ADA: FrameworkProfile = {
  info: {
    id: "ada-wcag21aa",
    label: "US · ADA (WCAG 2.1 AA)",
    region: "US",
    standard: "WCAG 2.1 Level AA (ADA Title II rule, 28 CFR part 35)",
    wcag: "WCAG 2.1 AA",
    description:
      "Choose this for services aimed at the United States. The ADA Title II rule names WCAG 2.1 Level AA as the technical standard for web content.",
  },
  axeTags: WCAG21_TAGS,
  webCriteria: CATALOGUE.filter((c) => !c.wcag22Only).map((c) => ({
    wcag: c.wcag,
    clauseId: c.wcag,
    title: c.title,
    helpText: c.helpText,
  })),
  videoClauses: ADA_VIDEO,
  untestedVideoClauses: [],
};

const PROFILES: Record<FrameworkId, FrameworkProfile> = {
  "en301549-v3": EN_V3,
  "en301549-v4": EN_V4,
  "ada-wcag21aa": ADA,
};

export function isFrameworkId(value: unknown): value is FrameworkId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(PROFILES, value);
}

/** Profile for an id. Audits stored before v0.10.0 have no framework: they are EN 301 549 V3.2.1. */
export function getFramework(id: unknown): FrameworkProfile {
  return isFrameworkId(id) ? PROFILES[id] : PROFILES[DEFAULT_FRAMEWORK];
}

export function listFrameworks(): FrameworkInfo[] {
  return FRAMEWORK_IDS.map((id) => PROFILES[id].info);
}
