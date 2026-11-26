import type { VideoClauseDef } from "./types.js";

/**
 * Canonical keys of the video checks the streaming analysis produces, in
 * report order. Keys "7.x" are real EN 301 549 clauses; "PL-*" and "ST-*" are
 * the tool's own checks and never carry a standard number.
 */
export const STANDARD_VIDEO_KEYS = ["7.1.1", "7.1.2", "7.1.3", "7.1.4", "7.2.1", "7.2.2", "7.2.3", "7.3"] as const;
export const TOOL_VIDEO_KEYS = ["PL-1", "PL-2", "PL-3", "PL-4", "ST-1", "ST-2", "ST-3", "ST-4", "ST-5", "ST-6"] as const;
export const VIDEO_CHECK_KEYS: readonly string[] = [...STANDARD_VIDEO_KEYS, ...TOOL_VIDEO_KEYS];

export const TOOL_CHECKS: Record<(typeof TOOL_VIDEO_KEYS)[number], VideoClauseDef> = {
  "PL-1": { clauseId: "PL-1", title: "Player controls: accessible names", kind: "tool", relatedCriteria: ["4.1.2"] },
  "PL-2": { clauseId: "PL-2", title: "Player controls: focus indicators", kind: "tool", relatedCriteria: ["2.4.7"] },
  "PL-3": { clauseId: "PL-3", title: "Player controls: contrast", kind: "tool", relatedCriteria: ["1.4.11"] },
  "PL-4": { clauseId: "PL-4", title: "Player controls: target size", kind: "tool", relatedCriteria: ["2.5.8"] },
  "ST-1": { clauseId: "ST-1", title: "Live captions", kind: "tool", relatedCriteria: ["1.2.4"] },
  "ST-2": { clauseId: "ST-2", title: "Sign language interpretation", kind: "tool" },
  "ST-3": { clauseId: "ST-3", title: "DRM and accessibility features", kind: "tool" },
  "ST-4": { clauseId: "ST-4", title: "Embedded player frames", kind: "tool", relatedCriteria: ["4.1.2"] },
  "ST-5": { clauseId: "ST-5", title: "Captions and audio description across quality levels", kind: "tool" },
  "ST-6": { clauseId: "ST-6", title: "Known issues in the detected player", kind: "tool" },
};

/**
 * Before v0.10.0 the tool's own checks were given invented clause numbers.
 * Stored audits from then are translated with this table when they are read.
 * Note that the old "7.1.5" was the tool's live caption check, not the real
 * clause 7.1.5 (Spoken subtitles).
 */
export const LEGACY_VIDEO_IDS: Record<string, string> = {
  "7.4.1": "PL-1",
  "7.4.2": "PL-2",
  "7.4.3": "PL-3",
  "7.4.4": "PL-4",
  "7.1.5": "ST-1",
  "7.1.6": "ST-2",
  "7.5.1": "ST-3",
  "7.5.2": "ST-4",
  "7.5.3": "ST-5",
  "7.6.1": "ST-6",
};

export function fromLegacyVideoId(id: string): string {
  return LEGACY_VIDEO_IDS[id] ?? id;
}
