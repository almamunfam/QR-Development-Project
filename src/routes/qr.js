// src/routes/qr.js — QR downloads + QR ZIP exports.
// SVG is gated by src/plans.js (Free = PNG only -> 403).
const express = require('express');
const router = express.Router();
const archiver = require('archiver');
const store = require('../store');
const auth = require('../auth');
const { planOf, can, cannotMsg } = require('../plans');
const { logActivity } = require('../activity');
const { shortUrl } = require('../links');
const { isValidUrl } = require('../validate');
const qr = require('../qr');

function myLink(req, id) {
  return store.getLinks().find(l => l.id === id && l.userId === req.session.userId) || null;
}
// QR file names use the link's TITLE exactly as typed — case-sensitive,
// spaces kept, NO hyphenation, NO lowercasing (e.g. "Home Science t-1.png").
// Only characters illegal in Windows file names are replaced (\ / : * ? " < > |
// and control chars -> '-'), and a trailing dot/space is trimmed (Windows
// quirk). The slug/alias is never used for a file name.
// If two links in one ZIP share the same title, only then a minimal
// disambiguator (" (2)", " (3)" ...) is appended — and only there.
function titleFileName(label, ext, used) {
  let base = String(label || '').trim().replace(/[\\/:*?"<>|\u0000-\u001F]/g, '-').replace(/[. ]+$/, '');
  if (!base) base = 'qr';
  let name = `${base}.${ext}`;
  if (used) {
    let n = 2;
    while (used.has(name)) { name = `${base} (${n}).${ext}`; n++; }
    used.add(name);
  }
  return name;
}
// QR design options (from the QR design popup, POST body or query string).
// Defaults keep the old output identical when nothing is given.
// size 64-2048 px (custom sizes like 160 work), colours must be #rrggbb
// hex, border 0-50 PIXELS (the popup's `margin` field is the border in
// px, e.g. 1 or 4 — src/qr.js turns it into an exact px frame; the old
// margin-in-modules meaning is gone from this API), ecc one of L/M/Q/H.
// When no border is given, borderPx stays null and src/qr.js uses its
// legacy margin of 2 modules, so the old default output is unchanged.
// Returns {design} or {error} (Bengali 400 message).
function parseDesign(src) {
  const s = src || {};
  const design = { size: 512, dark: '#000000', light: '#FFFFFF', borderPx: null, ecc: 'M' };
  if (s.size !== undefined && s.size !== '') {
    const n = Number(s.size);
    if (!Number.isInteger(n) || n < 64 || n > 2048) return { error: 'QR সাইজ ৬৪ থেকে ২০৪৮ পিক্সেলের মধ্যে হতে হবে। যেমন 160 লিখলে QR হবে 160x160।' };
    design.size = n;
  }
  const hex = /^#[0-9a-fA-F]{6}$/;
  if (s.dark !== undefined && s.dark !== '') {
    if (!hex.test(String(s.dark))) return { error: 'QR রং সঠিক hex হতে হবে, যেমন #ff0000।' };
    design.dark = String(s.dark);
  }
  if (s.light !== undefined && s.light !== '') {
    if (!hex.test(String(s.light))) return { error: 'ব্যাকগ্রাউন্ড রং সঠিক hex হতে হবে, যেমন #ffffff।' };
    design.light = String(s.light);
  }
  const borderRaw = (s.borderPx !== undefined && s.borderPx !== '') ? s.borderPx : s.margin;
  if (borderRaw !== undefined && borderRaw !== '') {
    const n = Number(borderRaw);
    if (!Number.isInteger(n) || n < 0 || n > 50) return { error: 'বর্ডার ০ থেকে ৫০ পিক্সেলের মধ্যে হতে হবে।' };
    design.borderPx = n;
  }
  if (design.borderPx !== null && 2 * design.borderPx >= design.size) {
    return { error: 'বর্ডার সাইজ QR সাইজের অর্ধেকের চেয়ে ছোট হতে হবে।' };
  }
  if (s.ecc !== undefined && s.ecc !== '') {
    const e = String(s.ecc).toUpperCase();
    if (!['L', 'M', 'Q', 'H'].includes(e)) return { error: 'Error correction L, M, Q বা H হতে হবে।' };
    design.ecc = e;
  }
  return { design };
}
// Default QR design for a link with no saved design — i.e. created
// before the Create view had an inline design section: 1024 px, black
// on white, 4 px border, error correction M.
const DEFAULT_LINK_DESIGN = { size: 1024, dark: '#000000', light: '#FFFFFF', borderPx: 4, ecc: 'M' };
const DESIGN_PARAM_FIELDS = ['size', 'dark', 'light', 'margin', 'borderPx', 'ecc'];
function hasDesignParams(src) {
  const s = src || {};
  return DESIGN_PARAM_FIELDS.some(k => s[k] !== undefined && s[k] !== '');
}
// Effective design for a single-link PNG/SVG download (and the QR modal):
// 1. explicit design params in the request win — the QR design popup's
//    live preview and the My links thumbnails (?size=160) send these;
// 2. otherwise the design saved with the link when it was created
//    (inline design section on the Create view);
// 3. otherwise DEFAULT_LINK_DESIGN (old links with no saved design).
// Returns {design} or {error} (Bengali 400 message). ZIP downloads do
// NOT use this — they always carry an explicit design from the popup.
function resolveLinkDesign(req, link) {
  if (hasDesignParams(req.query)) return parseDesign(req.query);
  if (link && link.design) {
    const parsed = parseDesign(link.design);
    if (!parsed.error) return parsed;
    // A stored design that no longer validates: fall through to the
    // defaults rather than failing a download for an existing link.
  }
  return { design: { ...DEFAULT_LINK_DESIGN } };
}
// Content-Disposition that keeps the exact title (incl. Bengali / spaces):
// plain filename as an ASCII-safe fallback + RFC 5987 filename* (UTF-8).
function downloadDisposition(name) {
  const fallback = name.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
// GET /api/links/preview.png?url=<destination>&size=...&dark=...&light=...&margin=...&ecc=...
// Live design preview for the Create view. Renders the DESTINATION url
// (no short link exists yet) with the chosen design. Creates nothing,
// consumes no quota and logs no activity — a pure render. The final QR
// encodes the short link, so its module pattern may differ slightly;
// size, colours and border are exact.
router.get('/links/preview.png', auth.requireAuth, async (req, res) => {
  const url = String(req.query.url || '').trim();
  if (!url || !isValidUrl(url)) return res.status(400).json({ error: 'সঠিক Destination URL দিন (http:// বা https:// দিয়ে শুরু)।' });
  const parsed = parseDesign(req.query);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    const buf = await qr.pngBuffer(url, parsed.design);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.send(buf);
  } catch { res.status(500).json({ error: 'QR বানানো যায়নি।' }); }
});
router.get('/links/:id/qr.png', auth.requireAuth, async (req, res) => {
  const user = auth.currentUser(req);
  const link = myLink(req, req.params.id);
  if (!link) return res.status(404).json({ error: 'লিংক পাওয়া যায়নি।' });
  // No design popup for single downloads: the design saved with the
  // link at creation time is used (or the defaults for old links).
  // Explicit design query params still win (popup preview, thumbnails).
  const parsed = resolveLinkDesign(req, link);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    const buf = await qr.pngBuffer(shortUrl(req, link.alias), parsed.design);
    logActivity(user, 'qr_download', `QR PNG ডাউনলোড: ${link.label}`);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', downloadDisposition(titleFileName(link.label, 'png')));
    res.send(buf);
  } catch { res.status(500).json({ error: 'QR বানানো যায়নি।' }); }
});
router.get('/links/:id/qr.svg', auth.requireAuth, async (req, res) => {
  const user = auth.currentUser(req);
  if (!can(user, 'svg')) return res.status(403).json({ error: cannotMsg('svg') });
  const link = myLink(req, req.params.id);
  if (!link) return res.status(404).json({ error: 'লিংক পাওয়া যায়নি।' });
  // Same saved-design resolution as PNG — no popup for single downloads.
  const parsed = resolveLinkDesign(req, link);
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  try {
    logActivity(user, 'qr_download', `QR SVG ডাউনলোড: ${link.label}`);
    const svg = await qr.svgString(shortUrl(req, link.alias), parsed.design);
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Content-Disposition', downloadDisposition(titleFileName(link.label, 'svg')));
    res.send(svg);
  } catch { res.status(500).json({ error: 'QR বানানো যায়নি।' }); }
});
// POST /api/qr-zip {ids:[], format:'png'|'svg'} — selected links ZIP
router.post('/qr-zip', auth.requireAuth, async (req, res) => {
  const user = auth.currentUser(req);
  const format = String((req.body || {}).format || 'png').toLowerCase();
  if (format === 'svg' && !can(user, 'svg')) return res.status(403).json({ error: cannotMsg('svg') });
  const ids = (req.body || {}).ids || [];
  const links = store.getLinks().filter(l => ids.includes(l.id) && l.userId === req.session.userId && !l.trash);
  if (!links.length) return res.status(400).json({ error: 'কোনো লিংক সিলেক্ট করা হয়নি।' });
  // Design options apply to PNG ZIPs (from the QR design popup); SVG ZIPs
  // ignore size but keep colour/margin/ecc. Invalid design -> 400.
  const parsed = parseDesign(req.body || {});
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const design = parsed.design;
  logActivity(user, 'qr_zip_download', `QR ZIP ${format.toUpperCase()} ডাউনলোড: ${links.length}টি লিংক`);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="qr-${format}.zip"`);
  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.pipe(res);
  const used = new Set();
  for (const l of links) {
    const url = shortUrl(req, l.alias);
    if (format === 'svg') archive.append(await qr.svgString(url, design), { name: titleFileName(l.label, 'svg', used) });
    else archive.append(await qr.pngBuffer(url, design), { name: titleFileName(l.label, 'png', used) });
  }
  await archive.finalize();
});
// POST /api/qr-zip/all {format:'png'|'svg', ...design} — ZIP of ALL the
// user's non-trash links (the My links bulk bar "Download All ZIP" buttons).
// Same archiver + titleFileName + SVG plan gate as POST /qr-zip, and the
// same QR design popup options (size/colour/border/ecc). No ids needed.
router.post('/qr-zip/all', auth.requireAuth, async (req, res) => {
  const user = auth.currentUser(req);
  const format = String((req.body || {}).format || 'png').toLowerCase();
  if (format !== 'svg' && format !== 'png') return res.status(400).json({ error: 'ফরম্যাট PNG বা SVG হতে হবে।' });
  if (format === 'svg' && !can(user, 'svg')) return res.status(403).json({ error: cannotMsg('svg') });
  const links = store.getLinks().filter(l => l.userId === req.session.userId && !l.trash);
  if (!links.length) return res.status(400).json({ error: 'কোনো লিংক নেই।' });
  const parsed = parseDesign(req.body || {});
  if (parsed.error) return res.status(400).json({ error: parsed.error });
  const design = parsed.design;
  logActivity(user, 'qr_zip_download', `সব লিংকের QR ZIP ${format.toUpperCase()} ডাউনলোড: ${links.length}টি লিংক`);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', downloadDisposition(`qr-all-${format}.zip`));
  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.pipe(res);
  const used = new Set();
  for (const l of links) {
    const url = shortUrl(req, l.alias);
    if (format === 'svg') archive.append(await qr.svgString(url, design), { name: titleFileName(l.label, 'svg', used) });
    else archive.append(await qr.pngBuffer(url, design), { name: titleFileName(l.label, 'png', used) });
  }
  await archive.finalize();
});
// GET /api/folders/:name/zip?format=png|svg — Download folder dropdown
router.get('/folders/:name/zip', auth.requireAuth, async (req, res) => {
  const user = auth.currentUser(req);
  const format = String(req.query.format || 'png').toLowerCase();
  if (format === 'svg' && !can(user, 'svg')) return res.status(403).json({ error: cannotMsg('svg') });
  const folder = decodeURIComponent(req.params.name);
  const links = store.getLinks().filter(l => l.userId === req.session.userId && !l.trash && (l.folder || '') === folder);
  if (!links.length) return res.status(404).json({ error: 'এই ফোল্ডারে কোনো লিংক নেই।' });
  logActivity(user, 'qr_zip_download', `ফোল্ডার QR ZIP ${format.toUpperCase()} ডাউনলোড: ${folder} (${links.length}টি লিংক)`);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="folder-qr-${format}.zip"`);
  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.pipe(res);
  const used = new Set();
  for (const l of links) {
    const url = shortUrl(req, l.alias);
    if (format === 'svg') archive.append(await qr.svgString(url), { name: titleFileName(l.label, 'svg', used) });
    else archive.append(await qr.pngBuffer(url), { name: titleFileName(l.label, 'png', used) });
  }
  await archive.finalize();
});
module.exports = router;
// Reused by the QR Studio route (same design validation + same file
// naming rule + same download header) — behaviour of parseDesign /
// titleFileName / downloadDisposition is unchanged.
module.exports.parseDesign = parseDesign;
module.exports.titleFileName = titleFileName;
module.exports.downloadDisposition = downloadDisposition;
module.exports.resolveLinkDesign = resolveLinkDesign;
module.exports.DEFAULT_LINK_DESIGN = DEFAULT_LINK_DESIGN;
