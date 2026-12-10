// src/routes/studio.js — QR Studio API: static QR generation only.
// Login required on every route. Free = 10 generations/day (the limit
// lives in src/plans.js), Premium/VIP = unlimited. SVG follows the
// existing plan rule (Free = PNG only). No short link, no link record,
// no scans: this router never touches src/links.js — it only calls
// src/qr.js (via src/studio.js renderAll) and src/studio.js (usage store).
//
// A generation returns ALL formats at once ({png, jpg, svg}) so a later
// download is pure client-side and never counts again — the old wart
// where an SVG download counted an extra generation is gone. Previews
// (preview:true) never count. ZIP downloads never count either: the QRs
// in a ZIP were already counted when they were generated.
const express = require('express');
const router = express.Router();
const archiver = require('archiver');
const auth = require('../auth');
const { can, cannotMsg, studioDailyLimit } = require('../plans');
const qr = require('../qr');
const studio = require('../studio');
const { BULK_MAX_ROWS } = require('../config');
const { parseDesign, titleFileName, downloadDisposition } = require('./qr');
const { logActivity } = require('../activity');

function usageFor(user) {
  const limit = studioDailyLimit(user);
  const used = studio.usedToday(user.id);
  return { used, limit, remaining: limit === null ? null : Math.max(0, limit - used) };
}
// "আজকের ১০টি ফ্রি QR শেষ হয়েছে।" — the number comes from plans.js,
// never hard-coded here (the message text keeps the familiar 10).
function limitError(user) {
  const limit = studioDailyLimit(user);
  const n = limit === null ? '' : ` ${limit}টি`;
  return `আজকের${n} ফ্রি QR শেষ হয়েছে। Premium-এ আপগ্রেড করলে আনলিমিটেড পাবেন।`;
}

router.get('/usage', auth.requireAuth, (req, res) => {
  res.json(usageFor(auth.currentUser(req)));
});

// POST /generate {type:'url'|'text', content, title?, design?, preview?}
// Returns {png, jpg, svg|null, filename, used, limit, remaining}.
// filename is the PNG filename (exact title as typed); JPG/SVG names are
// the same base with the extension swapped. Counts once on success
// (preview:true counts nothing).
router.post('/generate', auth.requireAuth, async (req, res) => {
  const user = auth.currentUser(req);
  const body = req.body || {};
  const type = String(body.type || 'url').toLowerCase();
  if (type !== 'url' && type !== 'text') return res.status(400).json({ error: 'টাইপ URL বা Text হতে হবে।' });
  const encoded = studio.encodeContent(type, body.content);
  if (encoded.error) return res.status(400).json({ error: encoded.error });
  const parsed = parseDesign(body.design || {});
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const preview = body.preview === true;
  const limit = studioDailyLimit(user);
  const used = studio.usedToday(user.id);
  // Live preview never counts towards the daily limit — only a real
  // generation (preview:false) counts once, on success.
  if (!preview && limit !== null && used >= limit) {
    return res.status(403).json({ error: limitError(user), used, limit, remaining: 0 });
  }
  try {
    const rendered = await studio.renderAll(encoded.content, parsed.design, can(user, 'svg'));
    const newUsed = preview ? used : studio.increment(user.id);
    const filename = titleFileName(body.title, 'png');
    res.json({ ...rendered, filename, used: newUsed, limit, remaining: limit === null ? null : Math.max(0, limit - newUsed) });
  } catch { res.status(500).json({ error: 'QR বানানো যায়নি।' }); }
});

// POST /bulk {items:[{type, content, title?}], design?}
// Max 100 items/request (same cap as Dynamic bulk). Every successfully
// generated QR counts towards the daily limit; once the limit is hit the
// remaining valid rows are reported as limitSkipped (not generated) and
// invalid rows are reported per-row with their reason. Nothing is stored.
router.post('/bulk', auth.requireAuth, async (req, res) => {
  const user = auth.currentUser(req);
  const body = req.body || {};
  const items = body.items;
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'কমপক্ষে একটা সারি দিন।' });
  if (items.length > BULK_MAX_ROWS) return res.status(400).json({ error: `একবারে সর্বোচ্চ ${BULK_MAX_ROWS}টি সারি দেওয়া যায়।` });
  const parsed = parseDesign(body.design || {});
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const svgAllowed = can(user, 'svg');
  const limit = studioDailyLimit(user);
  const results = [];
  const errors = [];
  let limitSkipped = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i] || {};
    const type = String(it.type || 'url').toLowerCase();
    if (type !== 'url' && type !== 'text') { errors.push({ index: i, error: 'টাইপ URL বা Text হতে হবে।' }); continue; }
    const encoded = studio.encodeContent(type, it.content);
    if (encoded.error) { errors.push({ index: i, error: encoded.error }); continue; }
    const used = studio.usedToday(user.id);
    if (limit !== null && used >= limit) { limitSkipped++; continue; }
    try {
      const rendered = await studio.renderAll(encoded.content, parsed.design, svgAllowed);
      studio.increment(user.id);
      results.push({ index: i, type, title: String(it.title || '').trim(), filename: titleFileName(it.title, 'png'), ...rendered });
    } catch { errors.push({ index: i, error: 'QR বানানো যায়নি।' }); }
  }
  const used = studio.usedToday(user.id);
  res.json({
    results, errors, limitSkipped, created: results.length,
    used, limit, remaining: limit === null ? null : Math.max(0, limit - used),
  });
});

// POST /zip {items:[{type, content, title?}], format:'png'|'jpg'|'svg', design?}
// Builds a ZIP of the given QRs in the chosen format/design. ZIP
// generation NEVER counts towards the daily limit — the QRs were already
// counted when they were generated. SVG ZIP for Free -> 403 (PNG-only
// plan rule). Filenames use the exact-title rule (titleFileName).
router.post('/zip', auth.requireAuth, async (req, res) => {
  const user = auth.currentUser(req);
  const body = req.body || {};
  const format = String(body.format || 'png').toLowerCase();
  if (format !== 'png' && format !== 'jpg' && format !== 'svg') return res.status(400).json({ error: 'ফরম্যাট PNG, JPG বা SVG হতে হবে।' });
  if (format === 'svg' && !can(user, 'svg')) return res.status(403).json({ error: cannotMsg('svg') });
  const items = body.items;
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'ZIP-এর জন্য কমপক্ষে একটা QR দিন।' });
  if (items.length > BULK_MAX_ROWS) return res.status(400).json({ error: `একবারে সর্বোচ্চ ${BULK_MAX_ROWS}টি QR ZIP করা যায়।` });
  const parsed = parseDesign(body.design || {});
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  // Validate + encode every row first; invalid rows are skipped.
  const valid = [];
  for (const it of items) {
    const type = String((it || {}).type || 'url').toLowerCase();
    if (type !== 'url' && type !== 'text') continue;
    const encoded = studio.encodeContent(type, (it || {}).content);
    if (encoded.error) continue;
    valid.push({ content: encoded.content, title: String((it || {}).title || '').trim() });
  }
  if (!valid.length) return res.status(400).json({ error: 'কোনো সঠিক QR পাওয়া যায়নি।' });
  try {
    logActivity(user, 'studio_qr_zip', `QR Studio ZIP ${format.toUpperCase()} ডাউনলোড: ${valid.length}টি QR`);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', downloadDisposition(`studio-qr-${format}.zip`));
    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.pipe(res);
    const used = new Set();
    for (const v of valid) {
      const name = titleFileName(v.title, format, used);
      if (format === 'svg') archive.append(await qr.svgString(v.content, parsed.design), { name });
      else {
        const pngBuf = await qr.pngBuffer(v.content, parsed.design);
        if (format === 'jpg') archive.append(studio.pngToJpeg(pngBuf), { name });
        else archive.append(pngBuf, { name });
      }
    }
    await archive.finalize();
  } catch { res.status(500).json({ error: 'ZIP বানানো যায়নি।' }); }
});
module.exports = router;
