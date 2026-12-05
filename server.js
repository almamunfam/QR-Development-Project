// Dynamic QR Management System — v1
// Node.js + Express, JSON file storage (data/users.json, data/links.json)
// Run: npm install && npm start  ->  http://localhost:3000
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const QRCode = require('qrcode');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const LINKS_FILE = path.join(DATA_DIR, 'links.json');
fs.mkdirSync(DATA_DIR, { recursive: true });

function load(file, fallback) {
  try {
    if (!fs.existsSync(file)) { fs.writeFileSync(file, JSON.stringify(fallback, null, 2)); return fallback; }
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) { console.error('load error', file, e.message); return fallback; }
}
function save(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}
function getUsers() { return load(USERS_FILE, []); }
function getLinks() { return load(LINKS_FILE, []); }

function shortUrl(req, alias) {
  const base = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
  return `${base}/r/${alias}`;
}
function isValidUrl(u) {
  try { const x = new URL(u); return x.protocol === 'http:' || x.protocol === 'https:'; } catch { return false; }
}
function isValidAlias(a) { return /^[a-z0-9_-]{5,48}$/.test(a); }
function genAlias(links) {
  for (let i = 0; i < 20; i++) {
    const a = crypto.randomBytes(4).toString('hex'); // 8 chars
    if (!links.some(l => l.alias === a)) return a;
  }
  return 'qr-' + Date.now().toString(36);
}
function csvEscape(v) {
  v = String(v == null ? '' : v);
  return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET || 'qr-dev-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, 'public')));

function requireAuth(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: 'লগইন করা হয়নি। প্রথমে লগইন করুন।' });
  next();
}
function currentUser(req) {
  return getUsers().find(u => u.id === req.session.userId) || null;
}

// ---------- Auth ----------
app.post('/api/auth/signup', async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'ইমেইল এবং পাসওয়ার্ড দিন।' });
  const em = String(email).trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(em)) return res.status(400).json({ error: 'সঠিক ইমেইল দিন।' });
  if (String(password).length < 6) return res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' });
  const users = getUsers();
  if (users.some(u => u.email === em)) return res.status(400).json({ error: 'এই ইমেইলে already অ্যাকাউন্ট আছে। লগইন করুন।' });
  const hash = await bcrypt.hash(String(password), 10);
  const user = { id: crypto.randomUUID(), name: String(name || '').trim(), email: em, passwordHash: hash, createdAt: new Date().toISOString() };
  users.push(user); save(USERS_FILE, users);
  req.session.userId = user.id;
  res.json({ ok: true, user: { id: user.id, name: user.name, email: user.email } });
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'ইমেইল এবং পাসওয়ার্ড দিন।' });
  const user = getUsers().find(u => u.email === String(email).trim().toLowerCase());
  if (!user) return res.status(400).json({ error: 'ইমেইল বা পাসওয়ার্ড ভুল।' });
  const ok = await bcrypt.compare(String(password), user.passwordHash);
  if (!ok) return res.status(400).json({ error: 'ইমেইল বা পাসওয়ার্ড ভুল।' });
  req.session.userId = user.id;
  res.json({ ok: true, user: { id: user.id, name: user.name, email: user.email } });
});

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/auth/me', (req, res) => {
  const u = currentUser(req);
  if (!u) return res.status(401).json({ error: 'লগইন করা হয়নি।' });
  res.json({ user: { id: u.id, name: u.name, email: u.email } });
});

// ---------- Links ----------
app.get('/api/links', requireAuth, (req, res) => {
  const { search = '', folder = '', trash = '0' } = req.query;
  let list = getLinks().filter(l => l.userId === req.session.userId && (trash === '1' ? l.trash : !l.trash));
  if (folder) list = list.filter(l => (l.folder || '') === folder);
  if (search) {
    const q = String(search).toLowerCase();
    list = list.filter(l => (l.label + ' ' + l.destination + ' ' + l.alias).toLowerCase().includes(q));
  }
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ links: list.map(l => ({ ...l, shortUrl: shortUrl(req, l.alias) })) });
});

app.get('/api/folders', requireAuth, (req, res) => {
  const folders = [...new Set(getLinks().filter(l => l.userId === req.session.userId && !l.trash && l.folder).map(l => l.folder))];
  res.json({ folders });
});

app.post('/api/links', requireAuth, (req, res) => {
  const { label, destination, alias, folder } = req.body || {};
  if (!label || !String(label).trim()) return res.status(400).json({ error: 'লেবেল দিন।' });
  if (!destination || !isValidUrl(String(destination).trim())) return res.status(400).json({ error: 'সঠিক Destination URL দিন (http:// বা https:// দিয়ে শুরু)।' });
  const links = getLinks();
  let a = String(alias || '').trim().toLowerCase();
  if (a) {
    if (!isValidAlias(a)) return res.status(400).json({ error: 'Alias ৫–৪৮ অক্ষরের হতে হবে, শুধু ছোট হাতের অক্ষর, সংখ্যা, - বা _ ব্যবহার করা যাবে।' });
    if (links.some(l => l.alias === a)) return res.status(400).json({ error: 'এই alias already ব্যবহার করা হয়েছে। অন্য alias দিন।' });
  } else {
    a = genAlias(links);
  }
  const link = {
    id: crypto.randomUUID(), userId: req.session.userId,
    label: String(label).trim(), destination: String(destination).trim(),
    alias: a, folder: String(folder || '').trim(),
    scans: 0, trash: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  };
  links.push(link); save(LINKS_FILE, links);
  res.status(201).json({ link: { ...link, shortUrl: shortUrl(req, link.alias) } });
});

app.post('/api/links/bulk', requireAuth, (req, res) => {
  const { text, folder } = req.body || {};
  if (!text || !String(text).trim()) return res.status(400).json({ error: 'কমপক্ষে এক লাইন লিখুন। ফরম্যাট: Label | URL' });
  const links = getLinks();
  let created = 0, skipped = 0;
  const made = [];
  for (const raw of String(text).split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    let label, destination;
    if (line.includes('|')) { const p = line.split('|'); label = p[0].trim(); destination = p.slice(1).join('|').trim(); }
    else { destination = line; label = line; }
    if (!label || !isValidUrl(destination)) { skipped++; continue; }
    const link = {
      id: crypto.randomUUID(), userId: req.session.userId,
      label, destination, alias: genAlias(links), folder: String(folder || '').trim(),
      scans: 0, trash: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    links.push(link); made.push({ ...link, shortUrl: shortUrl(req, link.alias) }); created++;
  }
  save(LINKS_FILE, links);
  res.json({ ok: true, created, skipped, links: made });
});

app.put('/api/links/:id', requireAuth, (req, res) => {
  const links = getLinks();
  const link = links.find(l => l.id === req.params.id && l.userId === req.session.userId);
  if (!link) return res.status(404).json({ error: 'লিংক পাওয়া যায়নি।' });
  const { label, destination, folder } = req.body || {};
  if (destination !== undefined) {
    if (!isValidUrl(String(destination).trim())) return res.status(400).json({ error: 'সঠিক Destination URL দিন।' });
    link.destination = String(destination).trim();
  }
  if (label !== undefined && String(label).trim()) link.label = String(label).trim();
  if (folder !== undefined) link.folder = String(folder).trim();
  link.updatedAt = new Date().toISOString();
  save(LINKS_FILE, links);
  res.json({ link: { ...link, shortUrl: shortUrl(req, link.alias) } });
});

app.delete('/api/links/:id', requireAuth, (req, res) => {
  const links = getLinks();
  const link = links.find(l => l.id === req.params.id && l.userId === req.session.userId);
  if (!link) return res.status(404).json({ error: 'লিংক পাওয়া যায়নি।' });
  link.trash = true; link.deletedAt = new Date().toISOString(); save(LINKS_FILE, links);
  res.json({ ok: true });
});

app.post('/api/links/:id/restore', requireAuth, (req, res) => {
  const links = getLinks();
  const link = links.find(l => l.id === req.params.id && l.userId === req.session.userId);
  if (!link) return res.status(404).json({ error: 'লিংক পাওয়া যায়নি।' });
  link.trash = false; delete link.deletedAt; save(LINKS_FILE, links);
  res.json({ ok: true });
});

app.delete('/api/links/:id/permanent', requireAuth, (req, res) => {
  let links = getLinks();
  const before = links.length;
  links = links.filter(l => !(l.id === req.params.id && l.userId === req.session.userId));
  if (links.length === before) return res.status(404).json({ error: 'লিংক পাওয়া যায়নি।' });
  save(LINKS_FILE, links);
  res.json({ ok: true });
});

app.get('/api/links/export', requireAuth, (req, res) => {
  const list = getLinks().filter(l => l.userId === req.session.userId && !l.trash)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const rows = [['Label', 'Short Link', 'Destination', 'Alias', 'Folder', 'Scans', 'Created At']];
  for (const l of list) rows.push([l.label, shortUrl(req, l.alias), l.destination, l.alias, l.folder || '', l.scans, l.createdAt]);
  const csv = '\uFEFF' + rows.map(r => r.map(csvEscape).join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="my-links.csv"');
  res.send(csv);
});

// ---------- QR download ----------
app.get('/api/links/:id/qr.png', requireAuth, async (req, res) => {
  const link = getLinks().find(l => l.id === req.params.id && l.userId === req.session.userId);
  if (!link) return res.status(404).json({ error: 'লিংক পাওয়া যায়নি।' });
  try {
    const buf = await QRCode.toBuffer(shortUrl(req, link.alias), { width: 512, margin: 2 });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="qr-${link.alias}.png"`);
    res.send(buf);
  } catch (e) { res.status(500).json({ error: 'QR বানানো যায়নি।' }); }
});

app.get('/api/links/:id/qr.svg', requireAuth, async (req, res) => {
  const link = getLinks().find(l => l.id === req.params.id && l.userId === req.session.userId);
  if (!link) return res.status(404).json({ error: 'লিংক পাওয়া যায়নি।' });
  try {
    const svg = await QRCode.toString(shortUrl(req, link.alias), { type: 'svg', margin: 2 });
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Content-Disposition', `attachment; filename="qr-${link.alias}.svg"`);
    res.send(svg);
  } catch (e) { res.status(500).json({ error: 'QR বানানো যায়নি।' }); }
});

// ---------- Redirect (dynamic!) ----------
app.get('/r/:alias', (req, res) => {
  const links = getLinks();
  const link = links.find(l => l.alias === req.params.alias && !l.trash);
  if (!link) {
    return res.status(404).send(`<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><title>লিংক পাওয়া যায়নি</title><style>body{font-family:system-ui,sans-serif;text-align:center;padding:60px 20px}h1{font-size:22px}</style></head><body><h1>😕 এই লিংকটি পাওয়া যায়নি</h1><p>Alias <b>${req.params.alias}</b> দিয়ে কোনো লিংক নেই, অথবা এটি মুছে ফেলা হয়েছে।</p><a href="/">হোমে ফিরে যান</a></body></html>`);
  }
  link.scans = (link.scans || 0) + 1;
  link.updatedAt = new Date().toISOString();
  save(LINKS_FILE, links);
  res.redirect(302, link.destination);
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, () => console.log(`Dynamic QR Manager চলছে: http://localhost:${PORT}`));
