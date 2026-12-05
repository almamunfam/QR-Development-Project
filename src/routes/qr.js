// src/routes/qr.js — QR downloads + QR ZIP exports.
// SVG is gated by src/plans.js (Free = PNG only -> 403).
const express = require('express');
const router = express.Router();
const archiver = require('archiver');
const store = require('../store');
const auth = require('../auth');
const { planOf } = require('../plans');
const { shortUrl } = require('../links');
const qr = require('../qr');

function myLink(req, id) {
  return store.getLinks().find(l => l.id === id && l.userId === req.session.userId) || null;
}
router.get('/links/:id/qr.png', auth.requireAuth, async (req, res) => {
  const link = myLink(req, req.params.id);
  if (!link) return res.status(404).json({ error: 'লিংক পাওয়া যায়নি।' });
  try {
    const buf = await qr.pngBuffer(shortUrl(req, link.alias));
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="qr-${link.alias}.png"`);
    res.send(buf);
  } catch { res.status(500).json({ error: 'QR বানানো যায়নি।' }); }
});
router.get('/links/:id/qr.svg', auth.requireAuth, async (req, res) => {
  const user = auth.currentUser(req);
  if (planOf(user).qr === 'PNG only') return res.status(403).json({ error: 'তোমার Free প্ল্যানে শুধু PNG ডাউনলোড করা যায়। SVG পেতে Digital Standard নিন।' });
  const link = myLink(req, req.params.id);
  if (!link) return res.status(404).json({ error: 'লিংক পাওয়া যায়নি।' });
  try {
    const svg = await qr.svgString(shortUrl(req, link.alias));
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Content-Disposition', `attachment; filename="qr-${link.alias}.svg"`);
    res.send(svg);
  } catch { res.status(500).json({ error: 'QR বানানো যায়নি।' }); }
});
// POST /api/qr-zip {ids:[], format:'png'|'svg'} — selected links ZIP
router.post('/qr-zip', auth.requireAuth, async (req, res) => {
  const user = auth.currentUser(req);
  const format = String((req.body || {}).format || 'png').toLowerCase();
  if (format === 'svg' && planOf(user).qr === 'PNG only') return res.status(403).json({ error: 'তোমার Free প্ল্যানে শুধু PNG ডাউনলোড করা যায়। SVG পেতে Digital Standard নিন।' });
  const ids = (req.body || {}).ids || [];
  const links = store.getLinks().filter(l => ids.includes(l.id) && l.userId === req.session.userId && !l.trash);
  if (!links.length) return res.status(400).json({ error: 'কোনো লিংক সিলেক্ট করা হয়নি।' });
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="qr-${format}.zip"`);
  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.pipe(res);
  for (const l of links) {
    const url = shortUrl(req, l.alias);
    if (format === 'svg') archive.append(await qr.svgString(url), { name: `qr-${l.alias}.svg` });
    else archive.append(await qr.pngBuffer(url), { name: `qr-${l.alias}.png` });
  }
  await archive.finalize();
});
// GET /api/folders/:name/zip?format=png|svg — Download folder dropdown
router.get('/folders/:name/zip', auth.requireAuth, async (req, res) => {
  const user = auth.currentUser(req);
  const format = String(req.query.format || 'png').toLowerCase();
  if (format === 'svg' && planOf(user).qr === 'PNG only') return res.status(403).json({ error: 'তোমার Free প্ল্যানে শুধু PNG ডাউনলোড করা যায়। SVG পেতে Digital Standard নিন।' });
  const folder = decodeURIComponent(req.params.name);
  const links = store.getLinks().filter(l => l.userId === req.session.userId && !l.trash && (l.folder || '') === folder);
  if (!links.length) return res.status(404).json({ error: 'এই ফোল্ডারে কোনো লিংক নেই।' });
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="folder-qr-${format}.zip"`);
  const archive = archiver('zip', { zlib: { level: 9 } });
  archive.pipe(res);
  for (const l of links) {
    const url = shortUrl(req, l.alias);
    if (format === 'svg') archive.append(await qr.svgString(url), { name: `qr-${l.alias}.svg` });
    else archive.append(await qr.pngBuffer(url), { name: `qr-${l.alias}.png` });
  }
  await archive.finalize();
});
module.exports = router;
