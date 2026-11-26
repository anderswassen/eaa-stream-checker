import type { Pool } from "pg";

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS scan_results (
  id            UUID PRIMARY KEY,
  url           TEXT NOT NULL,
  domain        TEXT NOT NULL,
  scanned_at    TIMESTAMPTZ NOT NULL,
  status        TEXT NOT NULL,
  score         INTEGER,
  passed        INTEGER NOT NULL DEFAULT 0,
  failed        INTEGER NOT NULL DEFAULT 0,
  needs_review  INTEGER NOT NULL DEFAULT 0,
  total_checks  INTEGER NOT NULL DEFAULT 0,
  duration_ms   INTEGER,
  deep_scan     BOOLEAN NOT NULL DEFAULT FALSE,
  result_json   JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scan_url ON scan_results (url, scanned_at DESC);
CREATE INDEX IF NOT EXISTS idx_scan_domain ON scan_results (domain, scanned_at DESC);
`;

/**
 * Later changes. Every statement must be safe to run again on every start and
 * safe on a table that already holds production rows.
 *
 * v0.10.0: the framework a scan was run against. Nullable with no default, so
 * PostgreSQL only updates the catalogue (no table rewrite, no long lock).
 * NULL means "scanned before v0.10.0", which is read as en301549-v3.
 */
const MIGRATIONS_SQL = [
  `ALTER TABLE scan_results ADD COLUMN IF NOT EXISTS framework TEXT`,
];

export async function runMigrations(pool: Pool): Promise<void> {
  await pool.query(SCHEMA_SQL);
  for (const statement of MIGRATIONS_SQL) {
    await pool.query(statement);
  }
}
