// scripts/import-json-to-pg.js — move data from the JSON files in
// DATA_DIR into Postgres (DATABASE_URL must be set). This is how data
// moves when changing hosts: export/copy the JSON files, then run this
// against the new database.
//
//   DATABASE_URL=postgres://... node scripts/import-json-to-pg.js
//
// IDEMPOTENT: rows whose id already exists in Postgres are SKIPPED
// (never overwritten, never duplicated) — running it twice changes
// nothing the second time. Stats / Studio usage counts are merged by
// taking the larger of the two values per key. Settings are imported
// only when Postgres has none yet.
//
// The script prints COUNTS ONLY. It never prints DATABASE_URL or any
// secret. The JSON files are only read, never modified or deleted.
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('../src/config');

function readJson(name, fallback) {
  const file = path.join(DATA_DIR, name);
  try {
    if (!fs.existsSync(file)) return fallback;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    console.error(`পড়া যায়নি ${name}:`, e.message);
    return fallback;
  }
}
// Merge two arrays by id, keeping existing rows and adding only new ids.
// Returns { merged, added }.
function mergeById(existing, incoming) {
  const have = new Set(existing.map(r => r && r.id).filter(Boolean));
  const added = [];
  for (const row of incoming || []) {
    if (!row || !row.id || have.has(row.id)) continue;
    have.add(row.id);
    added.push(row);
  }
  return { merged: existing.concat(added), added: added.length };
}
function mergeStats(existing, incoming) {
  const out = JSON.parse(JSON.stringify(existing || { daily: {}, monthly: {} }));
  for (const type of ['daily', 'monthly']) {
    for (const period of Object.keys((incoming && incoming[type]) || {})) {
      out[type][period] = out[type][period] || {};
      for (const userId of Object.keys(incoming[type][period] || {})) {
        out[type][period][userId] = Math.max(
          out[type][period][userId] || 0,
          incoming[type][period][userId] || 0);
      }
    }
  }
  return out;
}
function mergeUsage(existing, incoming) {
  const out = JSON.parse(JSON.stringify(existing || {}));
  for (const day of Object.keys(incoming || {})) {
    out[day] = out[day] || {};
    for (const userId of Object.keys(incoming[day] || {})) {
      out[day][userId] = Math.max(out[day][userId] || 0, incoming[day][userId] || 0);
    }
  }
  return out;
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL সেট করা নেই। Postgres ছাড়া ইমপোর্ট করা যাবে না।');
    process.exit(1);
  }
  const store = require('../src/store');
  await store.init();

  const report = {};
  // users
  let r = mergeById(store.getUsers(), readJson('users.json', []));
  if (r.added) store.saveUsers(r.merged);
  report.users = `+${r.added}`;
  // links
  r = mergeById(store.getLinks(), readJson('links.json', []));
  if (r.added) store.saveLinks(r.merged);
  report.links = `+${r.added}`;
  // folders
  r = mergeById(store.getFolders(), readJson('folders.json', []));
  if (r.added) store.saveFolders(r.merged);
  report.folders = `+${r.added}`;
  // activity (merge by id, keep newest 1000 by createdAt)
  const mergedActivity = mergeById(store.getActivity(), readJson('activity.json', []));
  let activity = mergedActivity.merged.slice()
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  while (activity.length > 1000) activity.shift();
  if (mergedActivity.added) store.saveActivity(activity);
  report.activity = `+${mergedActivity.added}`;
  // plan requests
  r = mergeById(store.getPlanRequests(), readJson('plan_requests.json', []));
  if (r.added) store.savePlanRequests(r.merged);
  report.planRequests = `+${r.added}`;
  // stats (merge counts by max)
  const mergedStats = mergeStats(store.getStats(), readJson('stats.json', { daily: {}, monthly: {} }));
  store.saveStats(mergedStats);
  report.stats = 'merged';
  // settings (only when Postgres has none)
  const pgSettings = store.getSettings();
  const jsonSettings = readJson('settings.json', null);
  if (pgSettings === null && jsonSettings && typeof jsonSettings === 'object') {
    store.saveSettings(jsonSettings);
    report.settings = 'imported';
  } else {
    report.settings = pgSettings === null ? 'none' : 'kept';
  }
  // studio usage (merge counts by max)
  const mergedUsage = mergeUsage(store.getStudioUsage(), readJson('studio_usage.json', {}));
  store.saveStudioUsage(mergedUsage);
  report.studioUsage = 'merged';

  await store.flushWrites();
  console.log('ইমপোর্ট শেষ:', JSON.stringify(report));
  return report;
}
if (require.main === module) {
  main().catch(e => { console.error('ইমপোর্ট ব্যর্থ:', e.message); process.exit(1); });
}
module.exports = { main };
