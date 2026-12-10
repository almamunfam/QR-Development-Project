// src/store.js — persistence, one responsibility.
// DUAL BACKEND:
//   - No DATABASE_URL env var  -> JSON files in DATA_DIR (the original
//     behaviour, unchanged: same files, same shapes, same functions).
//   - DATABASE_URL is set      -> Postgres (Neon), via src/db.js +
//     src/pgStore.js. The app never knows which backend is active:
//     every function below keeps its name, arguments and return shape
//     in both backends, and all of them stay SYNCHRONOUS — the Postgres
//     backend keeps an in-memory cache loaded at boot (see init() and
//     src/pgStore.js) so getters never need to await a query.
//   - Studio daily usage also lives here now (getStudioUsage /
//     saveStudioUsage, shape { "YYYY-MM-DD": { userId: n } }); in JSON
//     mode it is the same data/studio_usage.json file src/studio.js
//     used before, so existing usage data is preserved.
// Call store.init() once at boot (server.js does this before listen);
// in JSON mode init() is a no-op. In Postgres mode a failed init
// (bad DATABASE_URL, unreachable server) throws — the server refuses
// to start rather than silently writing to the wrong place.
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./config');
const db = require('./db');
fs.mkdirSync(DATA_DIR, { recursive: true });
const FILES = {
  users: path.join(DATA_DIR, 'users.json'),
  links: path.join(DATA_DIR, 'links.json'),
  folders: path.join(DATA_DIR, 'folders.json'),
  stats: path.join(DATA_DIR, 'stats.json'),
  activity: path.join(DATA_DIR, 'activity.json'),
  planRequests: path.join(DATA_DIR, 'plan_requests.json'),
  settings: path.join(DATA_DIR, 'settings.json'),
  studioUsage: path.join(DATA_DIR, 'studio_usage.json'),
};
function load(file, fallback) {
  try {
    if (!fs.existsSync(file)) { fs.writeFileSync(file, JSON.stringify(fallback, null, 2)); return JSON.parse(JSON.stringify(fallback)); }
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) { console.error('store load error', file, e.message); return JSON.parse(JSON.stringify(fallback)); }
}
function save(file, data) { fs.writeFileSync(file, JSON.stringify(data, null, 2)); }

// ---- JSON backend (original behaviour, untouched) ----
const jsonStore = {
  getUsers: () => load(FILES.users, []),
  saveUsers: (d) => save(FILES.users, d),
  getLinks: () => load(FILES.links, []),
  saveLinks: (d) => save(FILES.links, d),
  getFolders: () => load(FILES.folders, []),
  saveFolders: (d) => save(FILES.folders, d),
  getStats: () => load(FILES.stats, { daily: {}, monthly: {} }),
  saveStats: (d) => save(FILES.stats, d),
  getActivity: () => load(FILES.activity, []),
  saveActivity: (d) => save(FILES.activity, d),
  getPlanRequests: () => load(FILES.planRequests, []),
  savePlanRequests: (d) => save(FILES.planRequests, d),
  // Site-wide theme settings (src/settings.js). Returns null when the
  // file does not exist yet — settings.js then uses its defaults.
  getSettings: () => (fs.existsSync(FILES.settings) ? load(FILES.settings, null) : null),
  saveSettings: (d) => save(FILES.settings, d),
  getStudioUsage: () => load(FILES.studioUsage, {}),
  saveStudioUsage: (d) => save(FILES.studioUsage, d),
  // per-user helpers (isolation enforced here, callers must pass userId)
  userLinks: (userId, trash) => jsonStore.getLinks().filter(l => l.userId === userId && (trash ? l.trash : !l.trash)),
  userFolders: (userId, trash) => jsonStore.getFolders().filter(f => f.userId === userId && (trash ? f.trash : !f.trash)),
};

// ---- dispatch: Postgres when DATABASE_URL is set, else JSON ----
let pgStore = null;
function backend() {
  if (!db.isPostgres()) return jsonStore;
  if (!pgStore) pgStore = require('./pgStore');
  return pgStore;
}
function isPostgres() { return db.isPostgres(); }

async function init() {
  if (!db.isPostgres()) return; // JSON mode: files are created lazily
  await backend().init();
}

const store = {
  isPostgres,
  init,
  // Resolves when all queued Postgres writes have finished. In JSON
  // mode there is no queue, so it resolves immediately. Used by
  // scripts/import-json-to-pg.js (and tests) — not by the app.
  flushWrites: () => (db.isPostgres() ? backend().flushWrites() : Promise.resolve()),
  getUsers: (...a) => backend().getUsers(...a),
  saveUsers: (...a) => backend().saveUsers(...a),
  getLinks: (...a) => backend().getLinks(...a),
  saveLinks: (...a) => backend().saveLinks(...a),
  getFolders: (...a) => backend().getFolders(...a),
  saveFolders: (...a) => backend().saveFolders(...a),
  getStats: (...a) => backend().getStats(...a),
  saveStats: (...a) => backend().saveStats(...a),
  getActivity: (...a) => backend().getActivity(...a),
  saveActivity: (...a) => backend().saveActivity(...a),
  getPlanRequests: (...a) => backend().getPlanRequests(...a),
  savePlanRequests: (...a) => backend().savePlanRequests(...a),
  getSettings: (...a) => backend().getSettings(...a),
  saveSettings: (...a) => backend().saveSettings(...a),
  getStudioUsage: (...a) => backend().getStudioUsage(...a),
  saveStudioUsage: (...a) => backend().saveStudioUsage(...a),
  userLinks: (...a) => backend().userLinks(...a),
  userFolders: (...a) => backend().userFolders(...a),
};
module.exports = store;
