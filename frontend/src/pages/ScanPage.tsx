import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { FrameworkId, FrameworkInfo } from '../types/report';
import { FALLBACK_FRAMEWORKS, getFrameworks } from '../api/client';
import { useAdmin } from '../contexts/admin';
import { DomainDashboard } from '../components/DomainDashboard';
import { ScanRun, type ScanJob } from '../components/ScanRun';
import { SEO } from '../components/SEO';
import { UsageCounter } from '../components/UsageCounter';

const DEFAULT_FRAMEWORK: FrameworkId = 'en301549-v3';

function normalizeUrl(value: string): string {
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.includes('.');
  } catch {
    return false;
  }
}

let nextNonce = 1;

/** A re-scan from the history page arrives as /?scan=<address> */
function jobFromQuery(scanParam: string | null): ScanJob | null {
  if (!scanParam) return null;
  const url = normalizeUrl(scanParam);
  if (!isValidUrl(url)) return null;
  const fw = FALLBACK_FRAMEWORKS[0];
  return { nonce: nextNonce++, url, deepScan: false, framework: fw.id, frameworkLabel: fw.label };
}

// The example in the hero: one letter per check. p passed, f failed, r needs a person, n does not apply, x not tested.
const EXAMPLE_CELLS = (
  'fnfnxprprrprffppnrr' +
  'pxrxxxpxxprrrpxxxxpx' +
  'pxxpxpxpxfxxxxpxx' +
  'pnxxxxxpxn' +
  'fxx'
).split('');

const EXAMPLE_ALT =
  'Example report, not live data. stream.example.com checked against EN 301 549 in 8.9 seconds: 6 checks failed, ' +
  '17 passed, 10 need a person, 31 were not tested and 5 do not apply. One square for each of the 69 checks. ' +
  'First findings: No captions were found, clause 7.1.1, critical. Links without a readable name, WCAG 2.4.4. ' +
  'Audio description in time with the picture, needs a person.';

/** A static picture of a report, so the first screen shows what the tool gives back. */
function ExampleReport() {
  return (
    <div className="product" role="img" aria-label={EXAMPLE_ALT}>
      <div className="product-top">
        <span className="product-tag">Example report</span>
        <div className="product-head">
          <span className="host">stream.example.com</span>
          <span>EN 301 549 · 8.9 s</span>
        </div>
      </div>
      <div className="product-verdict">
        <span className="product-number">6</span>
        <div className="product-words">
          <span className="line">checks failed</span>
          <span className="sub">17 passed, 10 need a person, 31 not tested</span>
        </div>
      </div>
      <div className="product-cells">
        {EXAMPLE_CELLS.map((code, i) => (
          <span key={i} className={code} />
        ))}
      </div>
      <div className="product-rows">
        <div className="product-row">
          <span className="dot" />
          <span className="name">No captions were found</span>
          <span className="ref">7.1.1 · critical</span>
        </div>
        <div className="product-row">
          <span className="dot" />
          <span className="name">Links without a readable name</span>
          <span className="ref">WCAG 2.4.4</span>
        </div>
        <div className="product-row">
          <span className="dot dot-review" />
          <span className="name">Audio description in time with the picture</span>
          <span className="ref">needs a person</span>
        </div>
      </div>
    </div>
  );
}


export function ScanPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const scanParam = searchParams.get('scan');
  const navigate = useNavigate();
  const admin = useAdmin();
  const inputRef = useRef<HTMLInputElement>(null);

  const [job, setJob] = useState<ScanJob | null>(() => jobFromQuery(scanParam));
  const [url, setUrl] = useState(scanParam ?? '');
  const [error, setError] = useState('');
  const [deepScan, setDeepScan] = useState(false);
  const [frameworks, setFrameworks] = useState<FrameworkInfo[]>(FALLBACK_FRAMEWORKS);
  const [frameworkId, setFrameworkId] = useState<FrameworkId>(DEFAULT_FRAMEWORK);

  useEffect(() => {
    let cancelled = false;
    getFrameworks().then(
      (list) => {
        if (!cancelled) setFrameworks(list);
      },
      () => {
        // The built-in list stays
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (scanParam !== null) setSearchParams({}, { replace: true });
  }, [scanParam, setSearchParams]);

  const selected = frameworks.find((f) => f.id === frameworkId) ?? frameworks[0];

  const handleDone = useCallback(
    (scanId: string) => {
      navigate(`/report/${scanId}`);
    },
    [navigate],
  );

  const handleFail = useCallback((message: string) => {
    setJob(null);
    setError(message);
  }, []);

  // After a failed check the form comes back: put focus on the address field.
  const failed = job === null && error !== '';
  useEffect(() => {
    if (failed) inputRef.current?.focus();
  }, [failed]);

  function start(target: string) {
    setError('');
    setJob({
      nonce: nextNonce++,
      url: target,
      deepScan,
      framework: selected.id,
      frameworkLabel: selected.label,
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!url.trim()) {
      setError('Enter the address of the site to check.');
      inputRef.current?.focus();
      return;
    }
    const normalized = normalizeUrl(url);
    if (!isValidUrl(normalized)) {
      setError('That does not look like a web address. Try something like https://your-streaming-site.com');
      inputRef.current?.focus();
      return;
    }
    start(normalized);
  }

  if (job) {
    return (
      <main id="main-content" className="wrap" style={{ flex: 1 }}>
        <SEO title="Checking" description="A check is running." path="/" />
        <ScanRun job={job} onDone={handleDone} onFail={handleFail} />
      </main>
    );
  }

  return (
    <main id="main-content" className="wrap home">
      <SEO
        title="EAA Checker"
        description="EAA Checker screens a streaming site against the European Accessibility Act. A real browser loads the page, finds the video player and checks captions, audio description, player controls and the web page against EN 301 549 and WCAG."
        path="/"
      />

      <section className="hero" aria-labelledby="home-heading">
        <div className="hero-copy">
          <p className="pill">EU Accessibility Act and US ADA</p>
          <h1 id="home-heading" className="h1-home">
            Does your streaming site meet the accessibility law?
          </h1>
          <p className="lede">
            Paste an address. A real browser loads the page, finds the video player and tells you what fails, what a
            person has to check and what could not be tested.
          </p>

          <form onSubmit={handleSubmit} noValidate className="scan-form">
            <label htmlFor="site" className="visually-hidden">
              Site address
            </label>
            <div className="shell">
              <input
                ref={inputRef}
                id="site"
                type="url"
                inputMode="url"
                autoComplete="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className="shell-input"
                placeholder="https://your-streaming-site.com"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (error) setError('');
                }}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'site-error' : undefined}
              />
              <button type="submit" className="btn btn-primary">
                Run the check
              </button>
            </div>
            {error && (
              <p id="site-error" role="alert" className="field-error">
                {error}
              </p>
            )}
            <div className="scan-form-options">
              <label htmlFor="fw">
                Framework
                <select
                  id="fw"
                  className="select"
                  value={selected.id}
                  onChange={(e) => setFrameworkId(e.target.value as FrameworkId)}
                  aria-describedby="fw-note"
                >
                  {frameworks.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </label>
              <label htmlFor="deep">
                <input
                  id="deep"
                  type="checkbox"
                  className="check"
                  checked={deepScan}
                  onChange={(e) => setDeepScan(e.target.checked)}
                />
                Deep scan, up to 5 pages
              </label>
            </div>
            <p id="fw-note" className="small">
              {selected.standard}, web content checked against {selected.wcag}. {selected.description}
            </p>
          </form>
          <p className="small">Free. An automated screening, not a legal certificate.</p>
        </div>

        <ExampleReport />
      </section>

      <UsageCounter />

      {admin === 'owner' && <DomainDashboard onRescan={start} />}

      <section id="checks" className="section" aria-labelledby="checks-heading">
        <div className="section-head">
          <h2 id="checks-heading" className="h2 h2-home">
            What it checks, and what it leaves to you
          </h2>
          <p>Automated tests find only part of the problems. The report says plainly which part.</p>
        </div>
        <div className="card-grid">
          <div className="card">
            <p className="label-mono label-caps">19 checks</p>
            <h3 className="h3">Video and player</h3>
            <ul className="plain-list">
              <li>Caption tracks exist and can be switched on</li>
              <li>Audio description is offered</li>
              <li>Player buttons work with keyboard and screen reader</li>
              <li>Captions survive every quality level</li>
            </ul>
            <p className="note">
              9 clauses of EN 301 549 and 10 checks of the tool&apos;s own, in the EU frameworks.
            </p>
          </div>
          <div className="card">
            <p className="label-mono label-caps">50 checks</p>
            <h3 className="h3">The web page</h3>
            <ul className="plain-list">
              <li>Text has enough contrast</li>
              <li>Everything can be reached without a mouse</li>
              <li>Images and buttons have a text description</li>
              <li>Headings and forms are built so assistive tools can read them</li>
            </ul>
            <p className="note">The WCAG 2.1 success criteria at level A and AA. With WCAG 2.2 there are 55.</p>
          </div>
          <div className="card limit-panel">
            <p className="label-mono label-caps">Left to a person</p>
            <h3 className="h3">What it cannot tell you</h3>
            <ul className="plain-list">
              <li>Whether the captions are accurate</li>
              <li>How mobile and smart TV apps behave</li>
              <li>Anything that needs a person to judge</li>
            </ul>
            <p className="note">Those items are listed in the report as work for a person.</p>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="downloads-heading">
        <div className="section-head">
          <h2 id="downloads-heading" className="h2 h2-home">
            What you can download
          </h2>
        </div>
        <div className="card-grid card-grid-4">
          <div className="card">
            <span className="label-mono">PDF</span>
            <span className="h3">Screening report</span>
            <span className="what">Every check with its result and a suggested fix.</span>
          </div>
          <div className="card">
            <span className="label-mono">ACR</span>
            <span className="h3">Conformance report</span>
            <span className="what">The VPAT format that procurement teams ask for.</span>
          </div>
          <div className="card">
            <span className="label-mono">HTML</span>
            <span className="h3">Accessibility statement</span>
            <span className="what">A draft to complete and publish on your own site.</span>
          </div>
          <div className="card">
            <span className="label-mono">JSON</span>
            <span className="h3">Raw results</span>
            <span className="what">For your own systems and ticket tools.</span>
          </div>
        </div>
      </section>
    </main>
  );
}
