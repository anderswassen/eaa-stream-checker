import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getRecentDomains } from '../api/client';
import type { DomainSummary } from '../api/client';
import { DomainTable } from './DomainTable';

/** Owner only: the most recently scanned domains, on the start page. */
export function DomainDashboard({ onRescan }: { onRescan: (url: string) => void }) {
  const [domains, setDomains] = useState<DomainSummary[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    getRecentDomains(12).then(
      (result) => {
        if (!cancelled) setDomains(result.domains);
      },
      () => {
        if (!cancelled) setDomains([]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (!domains || domains.length === 0) return null;

  return (
    <section className="section" aria-labelledby="domains-heading" style={{ gap: 20 }}>
      <div className="rsection-head">
        <h2 id="domains-heading" className="h2 h2-home">
          Your scanned domains
        </h2>
        <Link to="/history" className="link-strong">
          All history
        </Link>
      </div>
      <DomainTable domains={domains} caption="Most recently scanned domains" captionHidden onRescan={onRescan} />
      <p className="small">Only you see this list. It is shown because this browser holds the owner key.</p>
    </section>
  );
}
