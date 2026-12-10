// src/pgStore.js — Postgres implementation of the store API.
// Used ONLY when DATABASE_URL is set (see src/store.js). The app calls
// store.js, which dispatches here; no other module knows this exists.
//
// DESIGN — why a cache + write queue: every caller in the app (auth.js,
// links.js, all routes) uses store.getX()/saveX() SYNCHRONOUSLY.
// Postgres is async, so the PG backend keeps an in-memory cache, loaded
// once at boot (store.init), and every getter returns a deep copy of
// it — exactly like the JSON backend, which re-reads its file on every
// get. Every save updates the cache SYNCHRONOUSLY (so the very next
// read sees the change, same as the JSON backend) and enqueues the
// Postgres write on a serialized queue, so writes always execute in
// the order the saves were called.
//
// WRITE STRATEGY — diff against what is PERSISTED, not against the
// cache: a second snapshot (`persisted`) tracks what the database is
// believed to hold. Each queued write diffs the current cache against
// `persisted`, applies the difference, and only then advances
// `persisted`. If a write fails it is logged and retried once; the
// next write of the same collection retries any still-missing change
// automatically, because the diff is recomputed from `persisted`.
//   users / folders / plan_requests: full replace in a transaction
//     (DELETE + bulk INSERT). Low frequency, admin-driven.
//   links: diff by id — INSERT new rows, DELETE removed rows, and for
//     changed rows UPDATE only the changed fields. The scans counter is
//     applied as an ATOMIC DELTA (scans = scans + (new - old)) so two
//     concurrent /r/ redirects cannot lose a count the way a
//     read-modify-write would.
//   redirect_stats + studio_usage: same atomic-delta upsert per
//     (period, user) / (day, user) key, so daily/monthly increments and
//     Studio daily counts never lose an increment under concurrency.
//   activity: INSERT rows with new ids, DELETE ids that disappeared
//     (that is how the 1000-entry trim is persisted). Append-only in
//     practice — the whole log is never rewritten.
//   settings: single row id=1, UPDATE else INSERT.
//
// Timestamps: JSON stores ISO strings; Postgres stores TIMESTAMPTZ.
// Converted on write (ISO -> Date) and read (Date -> ISO) so callers
// always see the same ISO strings as the JSON backend. A missing or
// invalid timestamp reads back as null, never as an exception.
const db = require('./db');

function deepCopy(v) { return JSON.parse(JSON.stringify(v)); }
function toTs(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}
function fromTs(v) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
function bool(v) { return !!v; }

// ---- row <-> record mappers (field lists are the complete record
// shapes as written by auth.js / links.js / routes/* — no other
// fields exist on these records anywhere in the app) ----
function rowToUser(r) {
  return {
    id: r.id, name: r.name || '', email: r.email,
    passwordHash: r.password_hash, plan: r.plan || 'free',
    memberRole: r.member_role || r.plan || 'free', role: r.role || 'user',
    accessRole: r.access_role || 'editor', status: r.status || 'active',
    createdAt: fromTs(r.created_at), lastActiveAt: fromTs(r.last_active_at),
  };
}
function userToRow(u) {
  return [u.id, u.name || '', String(u.email || '').trim().toLowerCase(),
    u.passwordHash, u.plan || 'free', u.memberRole || u.plan || 'free',
    u.role || 'user', u.accessRole || 'editor', u.status || 'active',
    toTs(u.createdAt), toTs(u.lastActiveAt)];
}
const USER_COLS = ['id', 'name', 'email', 'password_hash', 'plan', 'member_role', 'role', 'access_role', 'status', 'created_at', 'last_active_at'];

function rowToLink(r) {
  const l = {
    id: r.id, userId: r.user_id, label: r.label || '',
    destination: r.destination || '', alias: r.alias,
    folder: r.folder || '', scans: r.scans || 0,
    trash: bool(r.trash), availability: r.availability || 'Available',
    createdAt: fromTs(r.created_at), updatedAt: fromTs(r.updated_at),
  };
  // design is JSONB: pg returns it as an object, pg-mem may return a
  // string — accept both. A missing/corrupt value is simply dropped;
  // downloads then fall back to the defaults.
  if (r.design !== undefined && r.design !== null) {
    try {
      const d = typeof r.design === 'string' ? JSON.parse(r.design) : r.design;
      if (d && typeof d === 'object') l.design = d;
    } catch { /* ignore — no saved design */ }
  }
  const del = fromTs(r.deleted_at);
  if (del) l.deletedAt = del;
  return l;
}
function linkToRow(l) {
  return [l.id, l.userId, l.label || '', l.destination || '', l.alias,
    l.folder || '', l.scans || 0, bool(l.trash),
    l.availability || 'Available',
    l.design ? JSON.stringify(l.design) : null,
    toTs(l.createdAt), toTs(l.updatedAt),
    toTs(l.deletedAt)];
}
const LINK_COLS = ['id', 'user_id', 'label', 'destination', 'alias', 'folder', 'scans', 'trash', 'availability', 'design', 'created_at', 'updated_at', 'deleted_at'];

function rowToFolder(r) {
  const f = {
    id: r.id, userId: r.user_id, name: r.name || '',
    trash: bool(r.trash), createdAt: fromTs(r.created_at),
  };
  const del = fromTs(r.deleted_at);
  if (del) f.deletedAt = del;
  return f;
}
function folderToRow(f) {
  return [f.id, f.userId, f.name || '', bool(f.trash), toTs(f.createdAt), toTs(f.deletedAt)];
}
const FOLDER_COLS = ['id', 'user_id', 'name', 'trash', 'created_at', 'deleted_at'];

function rowToActivity(r) {
  return {
    id: r.id, userId: r.user_id || null, email: r.email || '',
    action: r.action || '', details: r.details || '',
    createdAt: fromTs(r.created_at),
  };
}
function activityToRow(a) {
  return [a.id, a.userId || null, a.email || '', a.action || '',
    a.details || '', toTs(a.createdAt)];
}
const ACTIVITY_COLS = ['id', 'user_id', 'email', 'action', 'details', 'created_at'];

function rowToPlanRequest(r) {
  return {
    id: r.id, userId: r.user_id, email: r.email || '',
    fromPlan: r.from_plan || 'free', toPlan: r.to_plan || 'free',
    status: r.status || 'pending', createdAt: fromTs(r.created_at),
    decidedAt: fromTs(r.decided_at), decidedBy: r.decided_by || null,
  };
}
function planRequestToRow(p) {
  return [p.id, p.userId, p.email || '', p.fromPlan || 'free',
    p.toPlan || 'free', p.status || 'pending', toTs(p.createdAt),
    toTs(p.decidedAt), p.decidedBy || null];
}
const PLANREQ_COLS = ['id', 'user_id', 'email', 'from_plan', 'to_plan', 'status', 'created_at', 'decided_at', 'decided_by'];

// ---- cache + persisted snapshot ----
function emptyState() {
  return {
    users: [], links: [], folders: [],
    stats: { daily: {}, monthly: {} },
    activity: [], planRequests: [], settings: null, studioUsage: {},
  };
}
const cache = emptyState();
const persisted = emptyState();
let loaded = false;

function flattenStats(stats) {
  const out = new Map(); // "daily|2026-12-10|userId" -> count
  for (const type of ['daily', 'monthly']) {
    const periods = (stats && stats[type]) || {};
    for (const period of Object.keys(periods)) {
      const users = periods[period] || {};
      for (const userId of Object.keys(users)) {
        out.set(`${type}|${period}|${userId}`, users[userId] || 0);
      }
    }
  }
  return out;
}
function unflattenStats(map) {
  const stats = { daily: {}, monthly: {} };
  for (const [key, count] of map) {
    const [type, period, userId] = key.split('|');
    stats[type][period] = stats[type][period] || {};
    stats[type][period][userId] = count;
  }
  return stats;
}
function flattenUsage(usage) {
  const out = new Map(); // "2026-12-10|userId" -> count
  for (const day of Object.keys(usage || {})) {
    for (const userId of Object.keys(usage[day] || {})) {
      out.set(`${day}|${userId}`, usage[day][userId] || 0);
    }
  }
  return out;
}
function unflattenUsage(map) {
  const usage = {};
  for (const [key, count] of map) {
    const [day, userId] = key.split('|');
    usage[day] = usage[day] || {};
    usage[day][userId] = count;
  }
  return usage;
}

async function loadCache() {
  const [users, links, folders, statsRows, activity, planRequests, settingsRows, usageRows] = await Promise.all([
    db.query('SELECT * FROM users ORDER BY created_at ASC NULLS LAST, id ASC'),
    db.query('SELECT * FROM links ORDER BY created_at ASC NULLS LAST, id ASC'),
    db.query('SELECT * FROM folders ORDER BY created_at ASC NULLS LAST, id ASC'),
    db.query('SELECT * FROM redirect_stats'),
    db.query('SELECT * FROM activity ORDER BY seq ASC'),
    db.query('SELECT * FROM plan_requests ORDER BY created_at DESC NULLS LAST, id ASC'),
    db.query('SELECT data FROM settings WHERE id = 1'),
    db.query('SELECT * FROM studio_usage'),
  ]);
  const state = emptyState();
  state.users = users.rows.map(rowToUser);
  state.links = links.rows.map(rowToLink);
  state.folders = folders.rows.map(rowToFolder);
  const statsMap = new Map();
  for (const r of statsRows.rows) statsMap.set(`${r.period_type}|${r.period}|${r.user_id}`, r.count);
  state.stats = unflattenStats(statsMap);
  state.activity = activity.rows.map(rowToActivity);
  state.planRequests = planRequests.rows.map(rowToPlanRequest);
  state.settings = settingsRows.rows.length
    ? (typeof settingsRows.rows[0].data === 'string' ? JSON.parse(settingsRows.rows[0].data) : settingsRows.rows[0].data)
    : null;
  const usageMap = new Map();
  for (const r of usageRows.rows) usageMap.set(`${r.day}|${r.user_id}`, r.count);
  state.studioUsage = unflattenUsage(usageMap);
  Object.assign(cache, deepCopy(state));
  Object.assign(persisted, deepCopy(state));
  loaded = true;
}

async function init() {
  if (loaded) return;
  await db.ensureSchema();
  await loadCache();
}
function resetForTests() {
  loaded = false;
  Object.assign(cache, emptyState());
  Object.assign(persisted, emptyState());
}

// ---- serialized write queue ----
// Tasks run strictly in call order. A failed task is logged and
// retried once after 1s; the persisted snapshot only advances on
// success, so a later write of the same collection recomputes the
// diff and retries whatever is still missing.
let writeQueue = Promise.resolve();
function enqueue(task) {
  const run = writeQueue.then(task);
  writeQueue = run.catch(() => {});
  run.catch((e) => {
    console.error('store persist error (will retry once):', e.message);
    setTimeout(() => { writeQueue = writeQueue.then(task).catch((e2) => {
      console.error('store persist retry failed:', e2.message);
    }); }, 1000);
  });
  return run;
}
// Test helper: resolves when all queued writes have finished.
function flushWrites() { return writeQueue; }

async function inTransaction(fn) {
  return db.withClient(async (client) => {
    await client.query('BEGIN');
    try {
      const out = await fn(client);
      await client.query('COMMIT');
      return out;
    } catch (e) {
      try { await client.query('ROLLBACK'); } catch { /* already aborted */ }
      throw e;
    }
  });
}
async function replaceTable(client, table, cols, rows) {
  await client.query(`DELETE FROM ${table}`);
  if (!rows.length) return;
  const placeholders = [];
  const values = [];
  rows.forEach((row, i) => {
    placeholders.push('(' + row.map((_, j) => `$${i * row.length + j + 1}`).join(',') + ')');
    values.push(...row);
  });
  await client.query(`INSERT INTO ${table} (${cols.join(',')}) VALUES ${placeholders.join(',')}`, values);
}

// ---- persist tasks (diff cache vs persisted, then advance persisted) ----
async function persistUsers() {
  const data = cache.users;
  await inTransaction(async (c) => { await replaceTable(c, 'users', USER_COLS, data.map(userToRow)); });
  persisted.users = deepCopy(data);
}
async function persistFolders() {
  const data = cache.folders;
  await inTransaction(async (c) => { await replaceTable(c, 'folders', FOLDER_COLS, data.map(folderToRow)); });
  persisted.folders = deepCopy(data);
}
async function persistPlanRequests() {
  const data = cache.planRequests;
  await inTransaction(async (c) => { await replaceTable(c, 'plan_requests', PLANREQ_COLS, data.map(planRequestToRow)); });
  persisted.planRequests = deepCopy(data);
}

async function persistLinks() {
  const data = cache.links;
  const oldById = new Map(persisted.links.map(l => [l.id, l]));
  const newById = new Map(data.map(l => [l.id, l]));
  await inTransaction(async (c) => {
    for (const l of data) {
      if (!oldById.has(l.id)) {
        // The design value is a JSON string: cast it to jsonb (same as
        // the settings row does) so Postgres stores it as JSONB, not text.
        const placeholders = LINK_COLS.map((col, i) => col === 'design' ? `$${i + 1}::jsonb` : `$${i + 1}`).join(',');
        await c.query(`INSERT INTO links (${LINK_COLS.join(',')}) VALUES (${placeholders})`, linkToRow(l));
      }
    }
    for (const id of oldById.keys()) {
      if (!newById.has(id)) await c.query('DELETE FROM links WHERE id = $1', [id]);
    }
    for (const l of data) {
      const old = oldById.get(l.id);
      if (!old) continue;
      const sets = [];
      const vals = [];
      const push = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
      if ((l.label || '') !== (old.label || '')) push('label', l.label || '');
      if ((l.destination || '') !== (old.destination || '')) push('destination', l.destination || '');
      if (l.alias !== old.alias) push('alias', l.alias);
      if ((l.folder || '') !== (old.folder || '')) push('folder', l.folder || '');
      if (bool(l.trash) !== bool(old.trash)) push('trash', bool(l.trash));
      if ((l.availability || 'Available') !== (old.availability || 'Available')) push('availability', l.availability || 'Available');
      // The saved QR design (inline Create-view design). Compared as JSON
      // text so key order never matters; NULL when the link has none.
      if (JSON.stringify(l.design || null) !== JSON.stringify(old.design || null)) {
        vals.push(l.design ? JSON.stringify(l.design) : null);
        sets.push(`design = $${vals.length}::jsonb`);
      }
      if (fromTs(l.createdAt) !== fromTs(old.createdAt)) push('created_at', toTs(l.createdAt));
      if (fromTs(l.updatedAt) !== fromTs(old.updatedAt)) push('updated_at', toTs(l.updatedAt));
      if (fromTs(l.deletedAt) !== fromTs(old.deletedAt)) push('deleted_at', toTs(l.deletedAt));
      const scanDelta = (l.scans || 0) - (old.scans || 0);
      if (scanDelta !== 0) {
        // Atomic: the delta is added to whatever the DB has NOW, so a
        // concurrent redirect that already bumped the counter is not lost.
        vals.push(scanDelta);
        sets.push(`scans = scans + $${vals.length}`);
      }
      if (sets.length) {
        vals.push(l.id);
        await c.query(`UPDATE links SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals);
      }
    }
  });
  persisted.links = deepCopy(data);
}

async function persistStats() {
  const data = cache.stats;
  const oldMap = flattenStats(persisted.stats);
  const newMap = flattenStats(data);
  await inTransaction(async (c) => {
    for (const [key, count] of newMap) {
      const oldCount = oldMap.get(key) || 0;
      if (count === oldCount) continue;
      const [type, period, userId] = key.split('|');
      const delta = count - oldCount;
      const res = await c.query(
        'UPDATE redirect_stats SET count = count + $1 WHERE period_type = $2 AND period = $3 AND user_id = $4',
        [delta, type, period, userId]);
      if (res.rowCount === 0) {
        await c.query(
          'INSERT INTO redirect_stats (period_type, period, user_id, count) VALUES ($1, $2, $3, $4)',
          [type, period, userId, count]);
      }
    }
    for (const key of oldMap.keys()) {
      if (!newMap.has(key)) {
        const [type, period, userId] = key.split('|');
        await c.query('DELETE FROM redirect_stats WHERE period_type = $1 AND period = $2 AND user_id = $3', [type, period, userId]);
      }
    }
  });
  persisted.stats = deepCopy(data);
}

async function persistActivity() {
  const data = cache.activity;
  const oldIds = new Set(persisted.activity.map(a => a.id));
  const newIds = new Set(data.map(a => a.id));
  await inTransaction(async (c) => {
    for (const a of data) {
      if (!oldIds.has(a.id)) {
        await c.query(`INSERT INTO activity (${ACTIVITY_COLS.join(',')}) VALUES (${ACTIVITY_COLS.map((_, i) => `$${i + 1}`).join(',')})`, activityToRow(a));
      }
    }
    for (const id of oldIds) {
      if (!newIds.has(id)) await c.query('DELETE FROM activity WHERE id = $1', [id]);
    }
  });
  persisted.activity = deepCopy(data);
}

async function persistSettings() {
  const data = cache.settings;
  if (data === null) {
    await db.query('DELETE FROM settings WHERE id = 1');
  } else {
    await inTransaction(async (c) => {
      const res = await c.query('UPDATE settings SET data = $1::jsonb WHERE id = 1', [JSON.stringify(data)]);
      if (res.rowCount === 0) await c.query('INSERT INTO settings (id, data) VALUES (1, $1::jsonb)', [JSON.stringify(data)]);
    });
  }
  persisted.settings = data === null ? null : deepCopy(data);
}

async function persistStudioUsage() {
  const data = cache.studioUsage;
  const oldMap = flattenUsage(persisted.studioUsage);
  const newMap = flattenUsage(data);
  await inTransaction(async (c) => {
    for (const [key, count] of newMap) {
      const oldCount = oldMap.get(key) || 0;
      if (count === oldCount) continue;
      const [day, userId] = key.split('|');
      const delta = count - oldCount;
      const res = await c.query(
        'UPDATE studio_usage SET count = count + $1 WHERE day = $2 AND user_id = $3',
        [delta, day, userId]);
      if (res.rowCount === 0) {
        await c.query('INSERT INTO studio_usage (day, user_id, count) VALUES ($1, $2, $3)', [day, userId, count]);
      }
    }
    for (const key of oldMap.keys()) {
      if (!newMap.has(key)) {
        const [day, userId] = key.split('|');
        await c.query('DELETE FROM studio_usage WHERE day = $1 AND user_id = $2', [day, userId]);
      }
    }
  });
  persisted.studioUsage = deepCopy(data);
}

// ---- getters (synchronous, deep copies of the cache) ----
const getters = {
  getUsers: () => deepCopy(cache.users),
  getLinks: () => deepCopy(cache.links),
  getFolders: () => deepCopy(cache.folders),
  getStats: () => deepCopy(cache.stats),
  getActivity: () => deepCopy(cache.activity),
  getPlanRequests: () => deepCopy(cache.planRequests),
  getSettings: () => (cache.settings === null ? null : deepCopy(cache.settings)),
  getStudioUsage: () => deepCopy(cache.studioUsage),
  userLinks: (userId, trash) => deepCopy(cache.links).filter(l => l.userId === userId && (trash ? l.trash : !l.trash)),
  userFolders: (userId, trash) => deepCopy(cache.folders).filter(f => f.userId === userId && (trash ? f.trash : !f.trash)),
};

// ---- saves (synchronous like the JSON backend: update the cache
// now, persist on the serialized queue) ----
function saveUsers(rows) { cache.users = deepCopy(rows || []); enqueue(persistUsers); }
function saveFolders(rows) { cache.folders = deepCopy(rows || []); enqueue(persistFolders); }
function savePlanRequests(rows) { cache.planRequests = deepCopy(rows || []); enqueue(persistPlanRequests); }
function saveLinks(rows) { cache.links = deepCopy(rows || []); enqueue(persistLinks); }
function saveStats(stats) { cache.stats = deepCopy(stats || { daily: {}, monthly: {} }); enqueue(persistStats); }
function saveActivity(rows) { cache.activity = deepCopy(rows || []); enqueue(persistActivity); }
function saveSettings(settings) { cache.settings = (settings === null || settings === undefined) ? null : deepCopy(settings); enqueue(persistSettings); }
function saveStudioUsage(usage) { cache.studioUsage = deepCopy(usage || {}); enqueue(persistStudioUsage); }

module.exports = {
  init, resetForTests, flushWrites, ...getters,
  saveUsers, saveLinks, saveFolders, saveStats, saveActivity,
  savePlanRequests, saveSettings, saveStudioUsage,
};
