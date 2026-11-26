import { SEO } from '../components/SEO';

export function PrivacyPage() {
  return (
    <main id="main-content" className="wrap page">
      <SEO
        title="Privacy"
        description="How EAA Checker handles data: what is stored, what is not, no cookies, no tracking and no third-party services."
        path="/privacy"
      />

      <div className="page-head">
        <p className="eyebrow">Privacy</p>
        <h1 className="h1-page">Privacy and data</h1>
        <p className="lede">What the tool stores, what it does not, and where your data goes. The short answer: nowhere else.</p>
      </div>

      <section className="prose-section" aria-labelledby="p-what">
        <h2 id="p-what" className="h2">
          What the tool does
        </h2>
        <p>
          EAA Checker loads the address you give it in a browser on our server and analyses the page and its video
          player. It also fetches caption files found on the page to check their timing. The analysis runs on our
          server. Addresses and results are not sent to any third party.
        </p>
      </section>

      <section className="prose-section" aria-labelledby="p-store">
        <h2 id="p-store" className="h2">
          What is stored
        </h2>
        <ul>
          <li>
            <strong>Scan results.</strong> The address, the results and the time of the scan are stored on the server
            so that the report can be opened again and compared with later scans.
          </li>
          <li>
            <strong>Your theme choice.</strong> Light or dark, kept in your browser&apos;s local storage.
          </li>
          <li>
            <strong>Your checklist answers.</strong> Ticks and notes in a report&apos;s checklist are kept in your
            browser&apos;s local storage. They are not sent to the server.
          </li>
        </ul>
        <p>
          There are no user accounts. The tool stores <strong>no personal information</strong> and no login details.
        </p>
      </section>

      <section className="prose-section" aria-labelledby="p-cookies">
        <h2 id="p-cookies" className="h2">
          Cookies and tracking
        </h2>
        <p>None. The tool sets no cookies and uses no analytics, tracking pixels or advertising.</p>
      </section>

      <section className="prose-section" aria-labelledby="p-third">
        <h2 id="p-third" className="h2">
          Third-party services
        </h2>
        <p>
          None. The typefaces are served from this site, so opening a page makes no request to a font service or any
          other outside party.
        </p>
      </section>

      <section className="prose-section" aria-labelledby="p-keep">
        <h2 id="p-keep" className="h2">
          How long results are kept
        </h2>
        <p>
          Scan results are kept without a set end date, to allow comparison over time. Anyone who has the address of a
          report can open it. To have a scan removed, write to{' '}
          <a href="mailto:info@eaachecker.net">info@eaachecker.net</a>.
        </p>
      </section>

      <section className="prose-section" aria-labelledby="p-contact">
        <h2 id="p-contact" className="h2">
          Questions
        </h2>
        <p>
          Write to <a href="mailto:info@eaachecker.net">info@eaachecker.net</a>.
        </p>
      </section>
    </main>
  );
}
