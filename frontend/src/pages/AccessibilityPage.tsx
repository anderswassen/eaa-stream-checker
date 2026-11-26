import { SEO } from '../components/SEO';

const FEATURES = [
  'One typeface family, Geist, with a matching monospace for codes and references',
  'Headings in order and landmarks for header, navigation, main content and footer',
  'Built to work with a keyboard, with a visible focus outline',
  'A skip link to the main content',
  'Status is always given in words, never by colour alone',
  'Colours chosen to meet WCAG 2.2 AA contrast in both the light and the dark theme',
  'Primary controls are at least 44 pixels high',
  'No motion apart from a progress bar during a check, and none at all when your system asks for reduced motion',
  'Tables have captions and header cells',
  'Reports and statements are real HTML pages, so the PDF your browser makes from them is tagged and has a title and a language',
];

const LIMITATIONS = [
  'A full screen reader review of the November 2026 redesign has not been done yet.',
  'Screenshots in a report come from the scanned site and are described only in general terms.',
  'Evidence in a report is code from the scanned site. It is shown as written and may be hard to read aloud.',
  'Wide tables scroll sideways on small screens.',
];

export function AccessibilityPage() {
  return (
    <main id="main-content" className="wrap page">
      <SEO
        title="Accessibility of this site"
        description="Accessibility statement for EAA Checker: what has been done, what is not yet checked, and how to report a problem."
        path="/accessibility"
      />

      <div className="page-head">
        <p className="eyebrow">Last updated November 2026</p>
        <h1 className="h1-page">Accessibility of this site</h1>
        <p className="lede">
          A tool that checks accessibility should be accessible itself. This is where it stands.
        </p>
      </div>

      <section className="prose-section" aria-labelledby="a-aim">
        <h2 id="a-aim" className="h2">
          The aim
        </h2>
        <p>
          EAA Checker aims to meet the{' '}
          <a href="https://www.w3.org/TR/WCAG22/">Web Content Accessibility Guidelines (WCAG) 2.2 at level AA</a> and
          the web requirements of EN 301 549.
        </p>
        <p>
          The site is built to these requirements, but a full test has not been completed. It has not been audited by an independent
          party, so no claim of full conformance is made.
        </p>
      </section>

      <section className="prose-section" aria-labelledby="a-done">
        <h2 id="a-done" className="h2">
          What has been done
        </h2>
        <ul>
          {FEATURES.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </section>

      <section className="prose-section" aria-labelledby="a-limits">
        <h2 id="a-limits" className="h2">
          Known limitations
        </h2>
        <ul>
          {LIMITATIONS.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </section>

      <section className="prose-section" aria-labelledby="a-method">
        <h2 id="a-method" className="h2">
          How it was assessed
        </h2>
        <ul>
          <li>Self-evaluation by the developer during the November 2026 redesign</li>
          <li>Keyboard testing of the main pages, not yet of every page</li>
          <li>A complete automated and screen reader review is still to be done</li>
        </ul>
      </section>

      <section className="prose-section" aria-labelledby="a-feedback">
        <h2 id="a-feedback" className="h2">
          Report a problem
        </h2>
        <p>
          If something on this site does not work for you, write to{' '}
          <a href="mailto:info@eaachecker.net">info@eaachecker.net</a>. We aim to answer within 5 working days.
        </p>
      </section>

      <section className="prose-section" aria-labelledby="a-enforce">
        <h2 id="a-enforce" className="h2">
          If you are not satisfied
        </h2>
        <p>
          Under the European Accessibility Act, Directive (EU) 2019/882, each member state has appointed an authority
          that handles complaints. If our answer does not help, you can contact the authority in your country.
        </p>
      </section>
    </main>
  );
}
