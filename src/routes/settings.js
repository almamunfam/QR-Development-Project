// src/routes/settings.js — Website Theme / site-wide settings API.
// Public READ (no login needed): GET returns the current theme so every
// visitor sees the site in the admin's chosen theme, including the login
// page. WRITE is admin-only: PUT updates the theme (validated in
// src/settings.js), POST /reset restores the default dark-teal theme.
// This router is mounted twice in server.js — at /api/settings (public
// read + admin write) and at /api/admin/settings (admin write) — so both
// paths work. Every change is written to the activity log.
const express = require('express');
const router = express.Router();
const { requireAdmin } = require('../admin');
const auth = require('../auth');
const { logActivity } = require('../activity');
const { getSettings, saveSettings, resetSettings, FONT_OPTIONS } = require('../settings');

// GET /api/settings — public, no auth. Returns the current theme plus
// the font options the admin UI offers.
router.get('/', (req, res) => {
  res.json({ ok: true, settings: getSettings(), fonts: FONT_OPTIONS });
});

// PUT /api/settings and PUT /api/admin/settings — admin only.
// Body is a (possibly partial) settings object; unknown fields are
// ignored and invalid values are rejected with a Bengali 400.
router.put('/', requireAdmin, (req, res) => {
  const result = saveSettings(req.body || {});
  if (!result.ok) return res.status(400).json({ error: result.errors[0], errors: result.errors });
  logActivity(auth.currentUser(req), 'settings_change', 'অ্যাডমিন ওয়েবসাইটের থিম বদলেছে (রং / ফন্ট / বাটন)।');
  res.json({ ok: true, settings: result.settings });
});

// POST /api/admin/settings/reset — admin only. Back to the default theme.
router.post('/reset', requireAdmin, (req, res) => {
  const settings = resetSettings();
  logActivity(auth.currentUser(req), 'settings_change', 'অ্যাডমিন ওয়েবসাইটের থিম ডিফল্টে ফিরিয়ে দিয়েছে।');
  res.json({ ok: true, settings });
});

module.exports = router;
