import { useEffect, useRef, useState } from 'react';
import { getStats, type UsageStats } from '../api/client';

const REFRESH_MS = 60_000;
const COUNT_MS = 900;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Counts from the value last shown up to the new one. Jumps straight there with reduced motion. */
function useCountUp(target: number): number {
  const [shown, setShown] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    if (prefersReducedMotion() || target === from.current) {
      from.current = target;
      setShown(target);
      return;
    }
    const start = from.current;
    const began = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / COUNT_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      const value = Math.round(start + (target - start) * eased);
      setShown(value);
      if (t < 1) frame = requestAnimationFrame(tick);
      else from.current = target;
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      from.current = target;
    };
  }, [target]);

  return shown;
}

const number = new Intl.NumberFormat('en-GB');

function Figure({ value, label }: { value: number; label: string }) {
  const shown = useCountUp(value);
  return (
    <p className="usage-figure">
      {/* The moving digits are decoration: assistive tools get the final number once. */}
      <span className="n" aria-hidden="true">
        {number.format(shown)}
      </span>
      <span className="visually-hidden">{number.format(value)}</span>
      <span className="t">{label}</span>
    </p>
  );
}

/**
 * Real usage totals from the server, refreshed every minute so the figures
 * rise as checks are run. Shows nothing when there is nothing to count.
 */
export function UsageCounter() {
  const [stats, setStats] = useState<UsageStats | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => {
      getStats()
        .then((s) => {
          if (alive) setStats(s);
        })
        .catch(() => {
          // The counter is optional: keep whatever is shown.
        });
    };
    load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load();
    }, REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  if (!stats || stats.scans < 1) return null;

  const since = stats.since
    ? new Date(stats.since).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
    : null;

  return (
    <section className="usage" aria-labelledby="usage-heading">
      <h2 id="usage-heading" className="visually-hidden">
        Run so far{since ? `, since ${since}` : ''}
      </h2>
      {stats.checks !== null && stats.checks > 0 && <Figure value={stats.checks} label="checks run" />}
      <Figure
        value={stats.scans}
        label={`${stats.scans === 1 ? 'scan' : 'scans'}${since ? ` since ${since}` : ''}`}
      />
      <Figure value={stats.sites} label={stats.sites === 1 ? 'site' : 'sites'} />
      <p className="usage-figure">
        <span className="n">3</span>
        <span className="t">frameworks: two EU, one US</span>
      </p>
    </section>
  );
}
