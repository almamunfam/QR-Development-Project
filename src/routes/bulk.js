// src/routes/bulk.js — Bulk create (paste) + CSV import (file upload).
// Both use the SAME engine src/links.js:createBulk, so rules never diverge:
// max 100 rows, duplicate label+destination skipped, duplicate alias skipped,
// English label -> clean slug, other labels -> random code, custom alias
// used as-is when valid, Available / Waiting for review per URL safety.
const express = require('express');
const router = express.Router();
const multer = require('multer');
const auth = require('../auth');
const { createBulk } = require('../links');
const { BULK_MAX_ROWS } = require('../config');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

router.get('/sample', auth.requireAuth, (req, res) => {
  const csv = 'title,destination,slug\nExample page,https://example.com/page,\nঅধ্যায় ১,https://example.com/ch1,ch-1\n';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="sample.csv"');
  res.send(csv);
});
// Paste textbox: {text, folder}
router.post('/', auth.requireAuth, (req, res) => {
  const user = auth.currentUser(req);
  const text = String((req.body || {}).text || '');
  if (!text.trim()) return res.status(400).json({ error: 'কমপক্ষে এক লাইন লিখুন। ফরম্যাট: title,destination,slug' });
  const rows = text.split(/\r?\n/);
  const result = createBulk(user, rows, (req.body || {}).folder || '', req);
  if (result.error) return res.status(result.status || 403).json({ error: result.error });
  res.json({ ok: true, created: result.created.length, skippedDuplicates: result.skippedDuplicates, invalid: result.invalid, links: result.links });
});
// CSV Upload: multipart file field "file" (+ folder field). Header row optional.
// Also accepts {text} JSON for clients that read the file themselves.
router.post('/upload', auth.requireAuth, upload.single('file'), (req, res) => {
  const user = auth.currentUser(req);
  let text = '';
  if (req.file) text = req.file.buffer.toString('utf8');
  else if (req.body && req.body.text) text = String(req.body.text);
  else if (req.body && req.body.csvText) text = String(req.body.csvText);
  if (!text.trim()) return res.status(400).json({ error: 'একটা .csv ফাইল আপলোড করুন (title,destination,slug)।' });
  const rows = text.split(/\r?\n/).slice(0, 1000); // createBulk enforces BULK_MAX_ROWS
  const result = createBulk(user, rows, (req.body || {}).folder || '', req);
  if (result.error) return res.status(result.status || 403).json({ error: result.error });
  res.json({
    ok: true,
    created: result.created.length,
    skippedDuplicates: result.skippedDuplicates,
    invalid: result.invalid,
    invalidCount: result.invalid.length,
    maxRows: BULK_MAX_ROWS,
    links: result.links,
    summary: `${result.created.length}টি বানানো হয়েছে, ${result.skippedDuplicates}টি ডুপ্লিকেট বাদ গেছে, ${result.invalid.length}টি লাইন ভুল ছিল।`,
  });
});
module.exports = router;
