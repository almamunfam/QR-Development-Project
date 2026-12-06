// src/store.js — JSON file store. One responsibility: persistence.
// Files: data/users.json, data/links.json, data/folders.json, data/stats.json,
// data/activity.json (append-only activity log — see src/activity.js)
// stats.json: { daily: { 'YYYY-MM-DD': { userId: n } }, monthly: { 'YYYY-MM': { userId: n } } }
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./config');
fs.mkdirSync(DATA_DIR, { recursive: true });
const FILES = {
  users: path.join(DATA_DIR, 'users.json'),
  links: path.join(DATA_DIR, 'links.json'),
  folders: path.join(DATA_DIR, 'folders.json'),
  stats: path.join(DATA_DIR, 'stats.json'),
  activity: path.join(DATA_DIR, 'activity.json'),
  planRequests: path.join(DATA_DIR, 'plan_requests.json'),
  settings: path.join(DATA_DIR, 'settings.json'),
};
function load(file, fallback) {
  try {
    if (!fs.existsSync(file)) { fs.writeFileSync(file, JSON.stringify(fallback, null, 2)); return JSON.parse(JSON.stringify(fallback)); }
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) { console.error('store load error', file, e.message); return JSON.parse(JSON.stringify(fallback)); }
}
function save(file, data) { fs.writeFileSync(file, JSON.stringify(data, null, 2)); }
const store = {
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
  // per-user helpers (isolation enforced here, callers must pass userId)
  userLinks: (userId, trash) => store.getLinks().filter(l => l.userId === userId && (trash ? l.trash : !l.trash)),
  userFolders: (userId, trash) => store.getFolders().filter(f => f.userId === userId && (trash ? f.trash : !f.trash)),
};
module.exports = store;
