import { EventEmitter } from "events";

export interface ScanProgressEvent {
  type: "phase" | "web_complete" | "streaming_complete" | "page_scanned" | "complete" | "error";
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
  /** Pass rate, from the same function as the report. Absent when nothing could be tested. */
  score?: number;
  id?: string;
}

/** How long an emitter stays around after its scan ended, for listeners that are just connecting. */
const GRACE_MS = 15_000;
/** Backstop for an emitter whose scan never reports an end. Longer than any scan may run. */
const ORPHAN_MS = 30 * 60_000;

interface Entry {
  emitter: EventEmitter;
  timer: NodeJS.Timeout;
}

const emitters = new Map<string, Entry>();

function remove(id: string, entry: Entry): void {
  if (emitters.get(id) !== entry) return;
  clearTimeout(entry.timer);
  entry.emitter.removeAllListeners();
  emitters.delete(id);
}

export function createScanEmitter(id: string): EventEmitter {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(20);
  const entry: Entry = { emitter, timer: setTimeout(() => remove(id, entry), ORPHAN_MS) };
  entry.timer.unref?.();
  emitters.set(id, entry);
  return emitter;
}

export function getScanEmitter(id: string): EventEmitter | undefined {
  return emitters.get(id)?.emitter;
}

export function emitScanProgress(id: string, event: ScanProgressEvent): void {
  emitters.get(id)?.emitter.emit("progress", event);
}

/**
 * Call when a scan has completed or failed (after emitting the final event).
 * The emitter is deleted after a short grace period instead of on a fixed
 * timer that could fire in the middle of a long scan.
 */
export function endScanEmitter(id: string, graceMs: number = GRACE_MS): void {
  const entry = emitters.get(id);
  if (!entry) return;
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => remove(id, entry), graceMs);
  entry.timer.unref?.();
}

export function activeEmitterCount(): number {
  return emitters.size;
}
