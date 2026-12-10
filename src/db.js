// src/db.js — Postgres connection + boot schema (used only when
// process.env.DATABASE_URL is set; see src/store.js).
// Neon (and other hosted Postgres) needs SSL. The pooled Neon host ends
// with .neon.tech — for those hosts use SSL with rejectUnauthorized:false
// (Neon terminates TLS with a cert the default store does not trust;
// the connection string itself is the authentication). Any other host
// uses SSL only when the connection string asks for it (?sslmode=...).
// No credential is ever logged or printed here.
let Pool = null;
try { ({ Pool } = require('pg')); } catch { Pool = null; }

let pool = null; // injected by tests via setPool(); otherwise lazy singleton

function connectionString() {
  return process.env.DATABASE_URL || '';
}
function isPostgres() {
  return !!connectionString();
}
function isNeonHost(cs) {
  try {
    const u = new URL(cs || 'postgres://localhost/x');
    return /\.neon\.tech$/i.test(u.hostname);
  } catch { return false; }
}
// For tests only: inject a pg-compatible pool (e.g. pg-mem) so the app
// can boot in Postgres mode without a real server.
function setPool(p) { pool = p; }
function getPool() {
  if (pool) return pool;
  if (!Pool) throw new Error('pg package is not installed — run npm install.');
  const cs = connectionString();
  const cfg = { connectionString: cs, max: 5 };
  if (isNeonHost(cs)) cfg.ssl = { rejectUnauthorized: false };
  pool = new Pool(cfg);
  return pool;
}
async function query(text, params) {
  const p = getPool();
  return p.query(text, params || []);
}
// Run a function with a single pooled client (for transactions).
async function withClient(fn) {
  const p = getPool();
  const client = await p.connect();
  try { return await fn(client); }
  finally { client.release(); }
}

// Boot-time schema. CREATE TABLE IF NOT EXISTS, so booting twice (or
// against a database that already has the tables) is safe. Column
// types mirror the JSON records exactly: every timestamp the JSON
// stored as an ISO string is a TIMESTAMPTZ here, and is converted back
// to an ISO string on read (see src/pgStore.js). Settings data is
// JSONB so any theme object survives unchanged. Activity keeps a
// BIGSERIAL seq so insertion order is stable even when two entries
// share the same millisecond.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free',
  member_role TEXT NOT NULL DEFAULT 'free',
  role TEXT NOT NULL DEFAULT 'user',
  access_role TEXT NOT NULL DEFAULT 'editor',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ,
  last_active_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS links (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  destination TEXT NOT NULL DEFAULT '',
  alias TEXT NOT NULL UNIQUE,
  folder TEXT NOT NULL DEFAULT '',
  scans INTEGER NOT NULL DEFAULT 0,
  trash BOOLEAN NOT NULL DEFAULT FALSE,
  availability TEXT NOT NULL DEFAULT 'Available',
  design JSONB,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);
-- The live Neon database was created before the design column existed:
-- add it without touching any existing row (NULL = no saved design, the
-- download falls back to the defaults, exactly like a bulk-created link).
ALTER TABLE links ADD COLUMN IF NOT EXISTS design JSONB;
CREATE INDEX IF NOT EXISTS links_user_idx ON links (user_id);
CREATE TABLE IF NOT EXISTS folders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  trash BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS folders_user_idx ON folders (user_id);
CREATE TABLE IF NOT EXISTS redirect_stats (
  period_type TEXT NOT NULL,
  period TEXT NOT NULL,
  user_id TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (period_type, period, user_id)
);
CREATE TABLE IF NOT EXISTS activity (
  id TEXT PRIMARY KEY,
  seq BIGSERIAL UNIQUE,
  user_id TEXT,
  email TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS plan_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  from_plan TEXT NOT NULL DEFAULT 'free',
  to_plan TEXT NOT NULL DEFAULT 'free',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ,
  decided_at TIMESTAMPTZ,
  decided_by TEXT
);
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY,
  data JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS studio_usage (
  day TEXT NOT NULL,
  user_id TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, user_id)
);
`;
async function ensureSchema() {
  // One statement at a time: neither pg nor pg-mem is relied on to
  // run a multi-statement string. (No statement contains a ';' inside
  // a string literal, so splitting on ';' is safe here.)
  for (const stmt of SCHEMA.split(';')) {
    const s = stmt.trim();
    if (s) await query(s);
  }
}
async function close() {
  if (pool) { const p = pool; pool = null; try { await p.end(); } catch { /* already closed */ } }
}
module.exports = { isPostgres, isNeonHost, setPool, getPool, query, withClient, ensureSchema, close, SCHEMA };
