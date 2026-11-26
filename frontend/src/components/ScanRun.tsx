import { useEffect, useReducer, useState } from 'react';
import type { FrameworkId } from '../types/report';
import { getScanStatus, scanStreamUrl, startScan } from '../api/client';
import type { ScanProgressEvent } from '../api/client';
import { hostOf, plural } from '../lib/report';

export interface ScanJob {
  /** Unique per submitted check, so one job never starts two scans */
  nonce: number;
  url: string;
  deepScan: boolean;
  framework: FrameworkId;
  frameworkLabel: string;
}

const POLL_MS = 2000;
const MAX_POLL_FAILURES = 5;

// One POST per job, even when React mounts the component twice in development.
const started = new Map<number, Promise<{ id: string }>>();

function startOnce(job: ScanJob): Promise<{ id: string }> {
  let p = started.get(job.nonce);
  if (!p) {
    p = startScan({ url: job.url, deepScan: job.deepScan, maxPages: 5, framework: job.framework });
    started.set(job.nonce, p);
  }
  return p;
}

function failureMessage(serverMessage: string | undefined): string {
  if (!serverMessage) return 'The check failed. Look over the address and try again.';
  if (serverMessage.includes("Executable doesn't exist")) {
    return 'The browser on the server is not set up correctly. Please contact support.';
  }
  return `The check failed: ${serverMessage.slice(0, 200)}`;
}

// ── What the server has told us so far. Nothing here is invented. ──

interface PageSeen {
  url: string;
  title: string;
  violations: number | null;
}

interface Progress {
  scanId: string | null;
  /** Index into PHASES of the furthest phase the server has announced, -1 before the first event */
  reached: number;
  web: { passed: number | null; failed: number | null; incomplete: number | null } | null;
  player: { type: string | null; captions: boolean; audioDescription: boolean } | null;
  pages: PageSeen[];
  pageTotal: number | null;
  events: number;
  streamLost: boolean;
}

const PHASES = ['connecting', 'analyzing', 'streaming', 'crawling', 'mapping'];

const INITIAL: Progress = {
  scanId: null,
  reached: -1,
  web: null,
  player: null,
  pages: [],
  pageTotal: null,
  events: 0,
  streamLost: false,
};

type Action =
  | { type: 'started'; id: string }
  | { type: 'event'; event: ScanProgressEvent }
  | { type: 'stream_lost' };

function reducer(state: Progress, action: Action): Progress {
  if (action.type === 'started') return { ...state, scanId: action.id };
  if (action.type === 'stream_lost') return { ...state, streamLost: true };

  const ev = action.event;
  const next: Progress = { ...state, events: state.events + 1 };
  switch (ev.type) {
    case 'phase': {
      const i = PHASES.indexOf(ev.phase ?? '');
      if (i > next.reached) next.reached = i;
      break;
    }
    case 'web_complete':
      next.web = {
        passed: ev.passed ?? null,
        failed: ev.failed ?? null,
        incomplete: ev.incomplete ?? null,
      };
      break;
    case 'streaming_complete':
      next.player = {
        type: ev.playerType ?? null,
        captions: ev.hasCaptions === true,
        audioDescription: ev.hasAudioDescription === true,
      };
      break;
    case 'page_scanned':
      if (ev.pageUrl) {
        next.pages = [
          ...state.pages,
          { url: ev.pageUrl, title: ev.pageTitle ?? '', violations: ev.pageViolations ?? null },
        ];
      }
      if (typeof ev.pageTotal === 'number') next.pageTotal = ev.pageTotal;
      break;
    default:
      break;
  }
  return next;
}

type StepState = 'done' | 'active' | 'waiting';

interface Step {
  name: string;
  /** Used in the status line: "Step 2 of 4: <doing>." */
  doing: string;
  done: boolean;
  facts: string[];
}

const STEP_STATE_LABEL: Record<StepState, string> = {
  done: 'Done',
  active: 'In progress',
  waiting: 'Waiting',
};

function buildSteps(p: Progress, deepScan: boolean): Step[] {
  const webFacts: string[] = [];
  if (p.web) {
    const parts: string[] = [];
    if (p.web.passed !== null) parts.push(`${p.web.passed} passed`);
    if (p.web.failed !== null) parts.push(`${p.web.failed} failed`);
    if (p.web.incomplete !== null) parts.push(`${p.web.incomplete} could not be decided`);
    if (parts.length > 0) webFacts.push(`Automated rules on this page: ${parts.join(', ')}.`);
  }

  const playerFacts: string[] = [];
  if (p.player) {
    if (p.player.type) {
      playerFacts.push(`Player detected: ${p.player.type}.`);
      playerFacts.push(p.player.captions ? 'Captions found.' : 'No captions found.');
      playerFacts.push(p.player.audioDescription ? 'Audio description found.' : 'No audio description found.');
    } else if (p.player.captions || p.player.audioDescription) {
      playerFacts.push('No known player type detected.');
      playerFacts.push(p.player.captions ? 'Captions found.' : 'No captions found.');
      playerFacts.push(p.player.audioDescription ? 'Audio description found.' : 'No audio description found.');
    } else {
      playerFacts.push('No video player was detected on this page.');
    }
  }

  const steps: Step[] = [
    {
      name: 'Load the page in a browser',
      doing: 'loading the page in a browser',
      done: p.reached >= 1 || p.web !== null,
      facts: [],
    },
    {
      name: 'Run the web page checks',
      doing: 'running the web page checks',
      done: p.web !== null,
      facts: webFacts,
    },
    {
      name: 'Look for a video player, captions and audio description',
      doing: 'looking for a video player, captions and audio description',
      done: p.player !== null,
      facts: playerFacts,
    },
  ];

  if (deepScan) {
    const pageFacts: string[] = [];
    if (p.pages.length > 0) {
      // The first page of the total is the start page, which the steps above cover.
      const scanned = p.pages.length + 1;
      pageFacts.push(
        p.pageTotal !== null ? `Pages scanned: ${scanned} of ${p.pageTotal}.` : `Pages scanned: ${scanned}.`,
      );
      const last = p.pages[p.pages.length - 1];
      const violations =
        last.violations === null
          ? ''
          : `, ${last.violations} rule ${plural(last.violations, 'violation', 'violations')}`;
      pageFacts.push(`Latest: ${last.title || last.url}${violations}.`);
    }
    steps.push({
      name: 'Scan more pages of the site',
      doing: 'scanning more pages of the site',
      done: p.reached >= 4,
      facts: pageFacts,
    });
  }

  steps.push({
    name: 'Put the report together',
    doing: 'putting the report together',
    done: false,
    facts: [],
  });

  return steps;
}

function useElapsedSeconds(): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return seconds;
}

interface ScanRunProps {
  job: ScanJob;
  onDone: (scanId: string) => void;
  onFail: (message: string) => void;
}

/**
 * Starts the scan and shows its progress. Progress comes from the server-sent
 * events; polling runs alongside as a fallback. Whichever reports the end first
 * settles the scan, once, and stops the other.
 */
export function ScanRun({ job, onDone, onFail }: ScanRunProps) {
  const [progress, dispatch] = useReducer(reducer, INITIAL);
  const elapsed = useElapsedSeconds();

  useEffect(() => {
    let over = false;
    let source: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const stop = () => {
      over = true;
      source?.close();
      source = null;
      clearTimeout(timer);
    };

    const settle = (report: () => void) => {
      if (over) return;
      stop();
      report();
    };

    startOnce(job).then(
      ({ id }) => {
        if (over) return;
        dispatch({ type: 'started', id });

        if (typeof EventSource !== 'undefined') {
          source = new EventSource(scanStreamUrl(id));
          source.onmessage = (message) => {
            let event: ScanProgressEvent;
            try {
              event = JSON.parse(message.data) as ScanProgressEvent;
            } catch {
              return;
            }
            if (event.type === 'complete') {
              settle(() => onDone(id));
            } else if (event.type === 'error') {
              settle(() => onFail(failureMessage(event.message)));
            } else {
              dispatch({ type: 'event', event });
            }
          };
          source.onerror = () => {
            // The server does not replay events, so do not reconnect. Polling carries on.
            source?.close();
            source = null;
            if (!over) dispatch({ type: 'stream_lost' });
          };
        } else {
          dispatch({ type: 'stream_lost' });
        }

        const deadline = Date.now() + (job.deepScan ? 180_000 : 90_000);
        let failures = 0;
        const poll = async () => {
          if (over) return;
          try {
            const result = await getScanStatus(id);
            failures = 0;
            if (result.status === 'completed') {
              settle(() => onDone(id));
              return;
            }
            if (result.status === 'failed') {
              settle(() => onFail(failureMessage(result.error)));
              return;
            }
          } catch {
            failures += 1;
            if (failures >= MAX_POLL_FAILURES) {
              settle(() => onFail('Contact with the server was lost. Please try again.'));
              return;
            }
          }
          if (over) return;
          if (Date.now() > deadline) {
            settle(() =>
              onFail('The check took too long. The site may be very large, or the server is busy. Please try again.'),
            );
            return;
          }
          timer = setTimeout(poll, POLL_MS);
        };
        timer = setTimeout(poll, POLL_MS);
      },
      (err: unknown) => {
        settle(() => onFail(err instanceof Error ? err.message : 'The check could not be started.'));
      },
    );

    return stop;
  }, [job, onDone, onFail]);

  const steps = buildSteps(progress, job.deepScan);
  const haveEvents = progress.events > 0;
  // A running scan is always at its first unfinished step, even before the first event arrives.
  const activeIndex = steps.findIndex((s) => !s.done);
  const doneCount = steps.filter((s) => s.done).length;

  let status: string;
  if (!progress.scanId) status = 'Starting the check.';
  else if (activeIndex >= 0) status = `Step ${activeIndex + 1} of ${steps.length}: ${steps[activeIndex].doing}.`;
  else status = 'The check is running.';

  return (
    <section className="scan-run" aria-labelledby="scan-heading">
      <p className="eyebrow">Checking against {job.frameworkLabel}</p>
      <h1 id="scan-heading" className="h1-page">
        {hostOf(job.url)}
      </h1>

      <p className="scan-status" role="status" aria-live="polite">
        {status}
      </p>

      <div className="progress-track" aria-hidden="true">
        {haveEvents ? (
          <div className="progress-fill" style={{ width: `${Math.max(4, (doneCount / steps.length) * 100)}%` }} />
        ) : (
          <div className="progress-fill progress-indeterminate" />
        )}
      </div>

      <ol className="steps">
        {steps.map((step, i) => {
          const state: StepState = step.done ? 'done' : i === activeIndex ? 'active' : 'waiting';
          return (
            <li key={step.name} className={`step step-${state}`}>
              <span className="step-mark" aria-hidden="true">
                {state === 'done' && (
                  <svg width="12" height="12" viewBox="0 0 12 12">
                    <path d="M2 6.5l2.8 2.8L10 3.5" fill="none" strokeWidth="2" />
                  </svg>
                )}
              </span>
              <span className="step-name">{step.name}</span>
              <span className="step-state">{STEP_STATE_LABEL[state]}</span>
              {step.facts.length > 0 && (
                <ul className="step-facts">
                  {step.facts.map((fact) => (
                    <li key={fact}>{fact}</li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>

      <p className="small">
        {elapsed} seconds so far. {job.deepScan ? 'A deep scan of up to 5 pages can take a few minutes.' : 'Most checks finish within a minute.'}
        {progress.scanId && !haveEvents && progress.streamLost
          ? ' Step by step progress is not available right now. The check is still running.'
          : ''}
      </p>
      <p className="small">The report opens by itself when the check is done.</p>
    </section>
  );
}
