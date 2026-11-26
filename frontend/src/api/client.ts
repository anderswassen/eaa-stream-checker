import type {
  FrameworkId,
  FrameworkInfo,
  ReportTrend,
  ScanReport,
} from '../types/report';

export const API_BASE: string = import.meta.env.VITE_API_BASE ?? '';

// --- Owner key (no login; see AdminProvider) ---

export const ADMIN_KEY_STORAGE = 'eaa_admin_key';

export function readAdminKey(): string | null {
  try {
    return localStorage.getItem(ADMIN_KEY_STORAGE);
  } catch {
    return null;
  }
}

export function writeAdminKey(key: string | null): void {
  try {
    if (key) localStorage.setItem(ADMIN_KEY_STORAGE, key);
    else localStorage.removeItem(ADMIN_KEY_STORAGE);
  } catch {
    // Storage is unavailable: the owner views simply stay hidden.
  }
}

function adminHeaders(): Record<string, string> {
  const key = readAdminKey();
  return key ? { 'x-admin-token': key } : {};
}

/** true = key accepted, false = key rejected, null = server could not be reached */
export async function checkAdmin(): Promise<boolean | null> {
  try {
    const res = await fetch(`${API_BASE}/api/admin/check`, { headers: adminHeaders() });
    return res.ok;
  } catch {
    return null;
  }
}

// --- Frameworks ---

/** Used when GET /api/frameworks cannot be reached. Mirrors the three profiles of the API. */
export const FALLBACK_FRAMEWORKS: FrameworkInfo[] = [
  {
    id: 'en301549-v3',
    label: 'EU · EN 301 549 V3.2.1',
    region: 'EU',
    standard: 'EN 301 549 V3.2.1 (2021-03)',
    wcag: 'WCAG 2.1 AA',
    description:
      'The version cited for the European Accessibility Act today. Choose this for services sold in the EU.',
  },
  {
    id: 'en301549-v4',
    label: 'EU · EN 301 549 V4.1.1',
    region: 'EU',
    standard: 'EN 301 549 V4.1.1 (2026)',
    wcag: 'WCAG 2.2 AA',
    description:
      'Published in September 2026 and not yet the formally cited version. Choose this to prepare for what comes next.',
  },
  {
    id: 'ada-wcag21aa',
    label: 'US · ADA (WCAG 2.1 AA)',
    region: 'US',
    standard: 'WCAG 2.1 Level AA (ADA Title II rule, 28 CFR part 35)',
    wcag: 'WCAG 2.1 AA',
    description: 'WCAG 2.1 Level AA, the technical standard of the ADA Title II web rule in the United States.',
  },
];

const FRAMEWORK_IDS: readonly string[] = FALLBACK_FRAMEWORKS.map((f) => f.id);

export async function getFrameworks(): Promise<FrameworkInfo[]> {
  const res = await fetch(`${API_BASE}/api/frameworks`);
  if (!res.ok) throw new Error('Frameworks fetch failed');
  const list = (await res.json()) as FrameworkInfo[];
  // Only the three profiles of the contract are offered.
  const known = Array.isArray(list) ? list.filter((f) => FRAMEWORK_IDS.includes(f.id)) : [];
  if (known.length === 0) throw new Error('No known frameworks');
  return known;
}

// --- Scan ---

export interface StartScanOptions {
  url: string;
  deepScan?: boolean;
  maxPages?: number;
  framework?: FrameworkId;
}

async function errorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as { error?: unknown; message?: unknown };
    if (typeof body.error === 'string' && body.error) return body.error;
    if (typeof body.message === 'string' && body.message) return body.message;
  } catch {
    // Not JSON
  }
  return fallback;
}

export async function startScan(options: StartScanOptions): Promise<{ id: string }> {
  const res = await fetch(`${API_BASE}/api/scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  });
  if (!res.ok) {
    throw new Error(await errorMessage(res, `The check could not be started (HTTP ${res.status}).`));
  }
  return res.json();
}

export async function getScanStatus(
  id: string,
): Promise<{ status: ScanReport['status']; error?: string }> {
  const res = await fetch(`${API_BASE}/api/scan/${id}`);
  if (!res.ok) throw new Error(`Status check failed (HTTP ${res.status})`);
  return res.json();
}

export function scanStreamUrl(id: string): string {
  return `${API_BASE}/api/scan/${id}/stream`;
}

/** Shape of the server-sent events, as defined in src/scan-events.ts on the server. */
export interface ScanProgressEvent {
  type: 'phase' | 'web_complete' | 'streaming_complete' | 'page_scanned' | 'complete' | 'error' | (string & {});
  phase?: string;
  message?: string;
  passed?: number;
  failed?: number;
  incomplete?: number;
  playerType?: string | null;
  hasCaptions?: boolean;
  hasAudioDescription?: boolean;
  pageUrl?: string;
  pageTitle?: string;
  pageViolations?: number;
  pageCurrent?: number;
  pageTotal?: number;
  score?: number;
  id?: string;
}

// --- Report ---

export async function getReport(id: string): Promise<ScanReport> {
  const res = await fetch(`${API_BASE}/api/report/${id}`);
  if (!res.ok) throw new Error(`Report fetch failed (HTTP ${res.status})`);
  return res.json();
}

export async function getTrend(id: string): Promise<ReportTrend> {
  const res = await fetch(`${API_BASE}/api/report/${id}/trend`);
  if (!res.ok) throw new Error('Trend fetch failed');
  return res.json();
}

export type ClauseChangeKind = 'regression' | 'fixed' | 'new_issue';

export interface ClauseChange {
  clauseId: string;
  previousStatus: string | null;
  currentStatus: string;
  change: ClauseChangeKind;
}

export interface ComparisonResponse {
  hasPrevious: boolean;
  previousScanDate?: string;
  changes: ClauseChange[];
}

export async function getComparison(id: string): Promise<ComparisonResponse> {
  const res = await fetch(`${API_BASE}/api/report/${id}/comparison`);
  if (!res.ok) throw new Error('Comparison fetch failed');
  return res.json();
}

// --- Owner-only history (gated by x-admin-token) ---

export interface HistoryScan {
  id: string;
  scannedAt: string;
  score: number | null;
  passed: number;
  failed: number;
  needsReview: number;
  totalChecks: number;
  durationMs: number | null;
  url?: string;
}

export interface HistoryResponse {
  url?: string;
  domain?: string;
  scanCount: number;
  scans: HistoryScan[];
}

export interface VersionResponse {
  version: string;
  sha: string;
  persistence: 'postgresql' | 'memory';
  databaseConfigured: boolean;
}

export async function getVersion(): Promise<VersionResponse> {
  const res = await fetch(`${API_BASE}/version`);
  if (!res.ok) throw new Error('Version check failed');
  return res.json();
}

export async function getHistory(params: {
  url?: string;
  domain?: string;
  limit?: number;
}): Promise<HistoryResponse> {
  const qs = new URLSearchParams();
  if (params.url) qs.set('url', params.url);
  if (params.domain) qs.set('domain', params.domain);
  if (params.limit) qs.set('limit', String(params.limit));
  const res = await fetch(`${API_BASE}/api/history?${qs}`, { headers: adminHeaders() });
  if (!res.ok) throw new Error('History fetch failed');
  return res.json();
}

export interface DomainSummary {
  domain: string;
  latestUrl: string;
  latestScore: number | null;
  previousScore: number | null;
  scanCount: number;
  lastScanAt: string;
  recentScores: number[];
}

export async function getRecentDomains(limit = 20): Promise<{ domains: DomainSummary[] }> {
  const res = await fetch(`${API_BASE}/api/domains?limit=${limit}`, { headers: adminHeaders() });
  if (!res.ok) throw new Error('Failed to fetch domains');
  return res.json();
}

// --- Usage counter (public totals, no addresses) ---

export interface UsageStats {
  scans: number;
  checks: number | null;
  sites: number;
  since: string | null;
}

export async function getStats(): Promise<UsageStats> {
  const res = await fetch(`${API_BASE}/api/stats`);
  if (!res.ok) throw new Error('Stats fetch failed');
  return res.json();
}
