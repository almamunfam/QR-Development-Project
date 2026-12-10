// src/routes/bulk.js — Bulk create (paste) + CSV import (file upload).
// Both use the SAME engine src/links.js:createBulk, so rules never diverge:
// max 100 rows, SAME destination with DIFFERENT titles is allowed (one link
// + QR per title), alias is ALWAYS exactly the title's clean slug (or the
// custom alias as-is) with NO -2/-3 suffix, and a row whose exact alias
// already exists is skipped (counted with line number + reason),
// English label -> clean slug, other labels -> random code, custom alias
// used as-is when valid, Available / Waiting for review per URL safety.
const express = require('express');
const router = express.Router();
const multer = require('multer');
const auth = require('../auth');
const { createBulk } = require('../links');
const { can, cannotMsg } = require('../plans');
const { logActivity } = require('../activity');
const { BULK_MAX_ROWS } = require('../config');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 } });

router.get('/sample', auth.requireAuth, (req, res) => {
  // Same destination, different titles: every title gets its own link + QR.
  // Paste this into the Rows box (or upload it) and press Create — all 4 rows are created.
  const csv = 'title,destination,slug\nঅধ্যায় ১,https://example.com/book,\nঅধ্যায় ২,https://example.com/book,\nChapter 3,https://example.com/book,chapter-3\nExample page,https://example.com/page,\n';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="sample.csv"');
  res.send(csv);
});
// Shared summary for paste + upload responses.
function bulkResponse(result) {
  return {
    ok: true,
    created: result.created.length,
    skippedDuplicates: result.skippedDuplicates,
    skipped: result.skipped || [],
    invalid: result.invalid,
    invalidCount: result.invalid.length,
    totalRows: result.totalRows,
    truncated: result.truncated,
    note: result.note || '',
    maxRows: BULK_MAX_ROWS,
    links: result.links,
    summary: `${result.created.length}টি বানানো হয়েছে, ${result.skippedDuplicates}টি ডুপ্লিকেট alias বাদ গেছে, ${result.invalid.length}টি লাইন ভুল ছিল।`,
  };
}
// Paste textbox: {text, folder}
router.post('/', auth.requireAuth, auth.requireEditor, (req, res) => {
  const user = auth.currentUser(req);
  const text = String((req.body || {}).text || '').replace(/^\uFEFF/, '');
  if (!text.trim()) return res.status(400).json({ error: 'কমপক্ষে এক লাইন লিখুন। ফরম্যাট: title,destination,slug' });
  // Role check (server-side): a role without Bulk gets 403 here too,
  // even if the client calls this API directly.
  if (!can(user, 'bulk')) return res.status(403).json({ error: cannotMsg('bulk') });
  const rows = text.split(/\r?\n/); // CRLF and LF both work
  const result = createBulk(user, rows, (req.body || {}).folder || '', req);
  if (result.error) return res.status(result.status || 403).json({ error: result.error });
  if (result.created.length) logActivity(user, 'bulk_create', `Bulk create: ${result.created.length}টি লিংক বানানো হয়েছে`);
  // Nothing usable at all (e.g. only a header row, or only blank lines):
  // say so clearly instead of reporting "0 created" as a success.
  if (result.totalRows === 0) {
    return res.status(400).json({ error: 'কোনো সারি পাওয়া যায়নি! ফরম্যাট: title,destination,slug — হেডার লাইন ছাড়া অন্তত একটা লাইন লিখুন, যেমন: অধ্যায় ১,https://example.com/book,' });
  }
  res.json(bulkResponse(result));
});
// Decode an uploaded CSV buffer. Excel often saves CSVs as UTF-16LE
// (with FF FE BOM) — especially with Bengali titles — and decoding such a
// file as UTF-8 leaves a NUL after every character, so every URL fails
// validation and no rows are created. Sniff the BOM first: FF FE = UTF-16LE,
// FE FF = UTF-16BE, EF BB BF = UTF-8 with BOM, otherwise plain UTF-8.
function decodeCsvBuffer(buf) {
  if (buf[0] === 0xFF && buf[1] === 0xFE) return buf.slice(2).toString('utf16le');
  if (buf[0] === 0xFE && buf[1] === 0xFF) {
    const s = buf.slice(2); const swapped = Buffer.alloc(s.length);
    for (let i = 0; i + 1 < s.length; i += 2) { swapped[i] = s[i + 1]; swapped[i + 1] = s[i]; }
    return swapped.toString('utf16le');
  }
  if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) return buf.slice(3).toString('utf8');
  return buf.toString('utf8');
}
// CSV Upload: multipart file field "file" (+ folder field). Header row optional.
// Also accepts {text} JSON for clients that read the file themselves.
router.post('/upload', auth.requireAuth, auth.requireEditor, upload.single('file'), (req, res) => {
  const user = auth.currentUser(req);
  let text = '';
  if (req.file) text = decodeCsvBuffer(req.file.buffer);
  else if (req.body && req.body.text) text = String(req.body.text);
  else if (req.body && req.body.csvText) text = String(req.body.csvText);
  text = text.replace(/^\uFEFF/, ''); // Excel BOM
  if (!text.trim()) return res.status(400).json({ error: 'একটা .csv ফাইল আপলোড করুন (title,destination,slug)।' });
  if (!can(user, 'bulk')) return res.status(403).json({ error: cannotMsg('bulk') });
  const rows = text.split(/\r?\n/).slice(0, 1000); // createBulk enforces BULK_MAX_ROWS
  const result = createBulk(user, rows, (req.body || {}).folder || '', req);
  if (result.error) return res.status(result.status || 403).json({ error: result.error });
  if (result.created.length) logActivity(user, 'bulk_create', `CSV upload: ${result.created.length}টি লিংক বানানো হয়েছে`);
  if (result.totalRows === 0) {
    return res.status(400).json({ error: 'ফাইলে কোনো সারি পাওয়া যায়নি! ফরম্যাট: title,destination,slug — হেডার লাইন ছাড়া অন্তত একটা লাইন থাকতে হবে।' });
  }
  res.json(bulkResponse(result));
});
module.exports = router;
// Reused by the QR Studio CSV import (same BOM/UTF-16 decoding rules) —
// the studio page parses CSVs client-side with the shared public/csv.js,
// which mirrors this decoder; behaviour here is unchanged.
module.exports.decodeCsvBuffer = decodeCsvBuffer;
