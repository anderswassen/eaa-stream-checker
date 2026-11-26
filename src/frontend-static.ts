import { resolve } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import type { FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";

/**
 * Serves the built frontend (single-container deployment) and returns a
 * function that renders index.html for a client-side route, with per-route
 * meta tags for search engines. Returns null when there is no built frontend.
 */
interface RouteMeta {
  title: string;
  description: string;
  canonical: string;
}

const routeMeta: Record<string, RouteMeta> = {
  "/": {
    title: "EAA Checker: accessibility screening for streaming services",
    description: "Free automated accessibility screening for streaming services. Checks a page against EN 301 549 (European Accessibility Act) or WCAG 2.1 AA (ADA): web content, captions, audio description and player controls. Shows what failed, what needs a manual check and what could not be tested.",
    canonical: "https://www.eaachecker.net/",
  },
  "/guides": {
    title: "EAA Compliance Guides for Streaming Services | EAA Checker",
    description: "In-depth guides on European Accessibility Act compliance for streaming platforms. Learn about EN 301 549 requirements, HLS accessibility, caption compliance, audio description, and EAA fines.",
    canonical: "https://www.eaachecker.net/guides",
  },
  "/guide/eaa-streaming-compliance": {
    title: "EAA Compliance for Streaming Services: Complete 2026 Guide | EAA Checker",
    description: "Complete guide to European Accessibility Act compliance for streaming platforms. Learn what the EAA requires for video services, EN 301 549 Clause 7 obligations, enforcement timelines, and how to audit your streaming platform.",
    canonical: "https://www.eaachecker.net/guide/eaa-streaming-compliance",
  },
  "/guide/en-301-549-streaming": {
    title: "EN 301 549 Streaming Requirements: Clause 7 & 9 Explained | EAA Checker",
    description: "Technical deep-dive into EN 301 549 requirements for streaming services. Clause 7 video accessibility, Clause 9 web content, HLS/DASH manifest requirements, and automated compliance testing.",
    canonical: "https://www.eaachecker.net/guide/en-301-549-streaming",
  },
  "/guide/hls-accessibility": {
    title: "HLS Accessibility Compliance: Captions, Audio Description & EN 301 549 | EAA Checker",
    description: "How to make HLS streams accessible and EAA compliant. Configure subtitle tracks, audio description, manifest signalling, and adaptive bitrate accessibility for EN 301 549 compliance.",
    canonical: "https://www.eaachecker.net/guide/hls-accessibility",
  },
  "/guide/eaa-fines": {
    title: "EAA Fines & Penalties by Country: European Accessibility Act Enforcement 2026 | EAA Checker",
    description: "European Accessibility Act fines and penalties by EU member state. Learn what non-compliance costs for streaming services, enforcement timelines, and how to avoid penalties with compliance auditing.",
    canonical: "https://www.eaachecker.net/guide/eaa-fines",
  },
  "/guide/subtitles-captions-eaa": {
    title: "EAA Subtitle & Caption Requirements: EN 301 549 Compliance Guide | EAA Checker",
    description: "Complete guide to subtitle and caption requirements under the European Accessibility Act. EN 301 549 Clause 7.1 obligations, WebVTT/TTML standards, synchronisation, customisation, and automated testing.",
    canonical: "https://www.eaachecker.net/guide/subtitles-captions-eaa",
  },
  "/guide/audio-description-eaa": {
    title: "Audio Description Requirements: EAA & EN 301 549 Compliance Guide | EAA Checker",
    description: "Guide to audio description requirements under the European Accessibility Act. EN 301 549 Clause 7.2 obligations, HLS/DASH implementation, testing tools, and compliance verification for streaming services.",
    canonical: "https://www.eaachecker.net/guide/audio-description-eaa",
  },
  "/help": {
    title: "Help & EN 301 549 Regulatory Context | EAA Checker",
    description: "How EAA Checker works, what EN 301 549 requires for streaming services, Clause 7 video checks, WCAG 2.1 & 2.2 AA audit details, and key European Accessibility Act regulatory dates.",
    canonical: "https://www.eaachecker.net/help",
  },
  "/privacy": {
    title: "Privacy & Data Policy | EAA Checker",
    description: "EAA Checker privacy policy. Learn how we handle your data, what we store, and how scans work. No cookies, no tracking, no third-party data sharing.",
    canonical: "https://www.eaachecker.net/privacy",
  },
  "/accessibility": {
    title: "Accessibility Statement | EAA Checker",
    description: "EAA Checker accessibility statement. Learn about the accessibility features, known limitations, and how to report issues with this tool.",
    canonical: "https://www.eaachecker.net/accessibility",
  },
};

function injectMeta(html: string, meta: RouteMeta): string {
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${meta.title}</title>`)
    .replace(/<meta name="description" content="[^"]*"/, `<meta name="description" content="${meta.description}"`)
    .replace(/<link rel="canonical" href="[^"]*"/, `<link rel="canonical" href="${meta.canonical}"`)
    .replace(/<meta property="og:title" content="[^"]*"/, `<meta property="og:title" content="${meta.title}"`)
    .replace(/<meta property="og:description" content="[^"]*"/, `<meta property="og:description" content="${meta.description}"`)
    .replace(/<meta property="og:url" content="[^"]*"/, `<meta property="og:url" content="${meta.canonical}"`);
}

export async function registerFrontend(
  app: FastifyInstance,
  frontendDist: string = resolve(process.cwd(), "public")
): Promise<((path: string) => string) | null> {
  const indexPath = resolve(frontendDist, "index.html");
  if (!existsSync(indexPath)) return null;

  await app.register(fastifyStatic, {
    root: frontendDist,
    prefix: "/",
    wildcard: false,
  });
  const indexHtml = readFileSync(indexPath, "utf-8");
  app.log.info(`Serving frontend from ${frontendDist}`);

  return (path: string) => {
    const meta = routeMeta[path];
    return meta ? injectMeta(indexHtml, meta) : indexHtml;
  };
}
