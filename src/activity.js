// src/activity.js — append-only activity log (data/activity.json).
// One responsibility: record what happened, who did it, when.
// The admin can READ this log but can NEVER edit or delete entries —
// there is no delete/update function here, and no admin route exposes one.
// Entries: { id, userId, email, action, details, createdAt }
// Actions: signup, login, link_create, link_edit, link_delete, link_restore,
// link_permanent_delete, bulk_create, qr_download, qr_zip_download,
// folder_create, folder_rename, folder_delete, folder_restore, plan_change,
// scan, admin_plan_change, admin_block, admin_unblock,
// plan_request, plan_request_approved, plan_request_rejected
// Scan events record only a count (alias + owner) — no IP logging.
const crypto = require('crypto');
const store = require('./store');

const MAX_ENTRIES = 1000; // keep the file bounded; oldest entries drop off

function logActivity(user, action, details) {
  try {
    const entries = store.getActivity();
    entries.push({
      id: crypto.randomUUID(),
      userId: user && user.id ? user.id : null,
      email: user && user.email ? user.email : '',
      action: String(action || ''),
      details: String(details || ''),
      createdAt: new Date().toISOString(),
    });
    // Append-only: trim only the oldest entries when the cap is hit.
    while (entries.length > MAX_ENTRIES) entries.shift();
    store.saveActivity(entries);
  } catch (e) { console.error('activity log error', e.message); }
}

function listActivity({ userId, action, limit } = {}) {
  let entries = store.getActivity();
  if (userId) entries = entries.filter(e => e.userId === userId);
  if (action) entries = entries.filter(e => e.action === action);
  entries = entries.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const n = Math.max(1, Math.min(500, parseInt(limit || 100, 10) || 100));
  return entries.slice(0, n);
}

module.exports = { logActivity, listActivity };
