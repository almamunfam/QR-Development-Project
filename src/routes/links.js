// src/routes/links.js — My Links CRUD, search, pagination, export, bulk selection.
// Plan limits are enforced here ONLY by asking src/plans.js.
const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const store = require('../store');
const auth = require('../auth');
const { planOf, can, cannotMsg } = require('../plans');
const { logActivity } = require('../activity');
const { forbidAdminTouchingOthers } = require('../admin');
const { PAGE_SIZE } = require('../config');
const { isValidUrl, availabilityFor } = require('../validate');
const { aliasForLabel, isValidAlias, shortUrl, withShort, csvEscape } = require('../links');
const { parseDesign } = require('./qr');

function mine(req) { return store.getLinks().filter(l => l.userId === req.session.userId); }

// GET /api/links?search=&folder=&trash=0&page=1 — 100 per page
router.get('/', auth.requireAuth, (req, res) => {
  const { search = '', folder = '', trash = '0' } = req.query;
  let list = mine(req).filter(l => (trash === '1' ? l.trash : !l.trash));
  if (folder) list = list.filter(l => (l.folder || '') === folder);
  if (search) {
    const q = String(search).toLowerCase();
    list = list.filter(l => (l.label + ' ' + l.alias).toLowerCase().includes(q));
  }
  list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const total = list.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, parseInt(req.query.page || '1', 10) || 1));
  const slice = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  res.json({ links: slice.map(l => withShort(req, l)), total, page, pages, perPage: PAGE_SIZE });
});

// POST /api/links — single create
router.post('/', auth.requireAuth, auth.requireEditor, (req, res) => {
  const user = auth.currentUser(req);
  const plan = planOf(user);
  const { label, destination, alias, folder, design } = req.body || {};
  if (!label || !String(label).trim()) return res.status(400).json({ error: 'লেবেল দিন।' });
  if (!destination || !isValidUrl(String(destination).trim())) return res.status(400).json({ error: 'সঠিক Destination URL দিন (http:// বা https:// দিয়ে শুরু)।' });
  if (folder && !plan.folders) return res.status(403).json({ error: 'তোমার Free প্ল্যানে ফোল্ডার নেই। Digital Standard নিলে ফোল্ডার পাবে।' });
  const links = store.getLinks();
  const stored = links.filter(l => l.userId === user.id).length;
  if (stored >= plan.storedLinks) return res.status(403).json({ error: `তোমার ${plan.name} প্ল্যানে আর লিংক বানানো যাবে না (${stored} / ${plan.storedLinks === Infinity ? 'Unlimited' : plan.storedLinks})।` });
  const custom = String(alias || '').trim().toLowerCase();
  // Role check: a role without Custom alias may not use one at all —
  // the request is refused (403), not silently ignored.
  if (custom && !can(user, 'customAlias')) return res.status(403).json({ error: cannotMsg('customAlias') });
  if (custom) {
    if (!isValidAlias(custom)) return res.status(400).json({ error: 'Alias ৫–৪৮ অক্ষরের হতে হবে, শুধু ছোট হাতের অক্ষর, সংখ্যা, - বা _ ব্যবহার করা যাবে।' });
    if (links.some(l => l.alias === custom)) return res.status(400).json({ error: 'এই নামের লিংক আগে থেকেই আছে' });
  }
  const a = custom && plan.customAlias ? custom : aliasForLabel(String(label).trim(), links, '', plan.customAlias);
  // The alias is exactly the title's slug — no -2/-3 suffix is ever added.
  // If it is already taken, reject instead of creating a numbered copy.
  if (links.some(l => l.alias === a)) return res.status(400).json({ error: 'এই নামের লিংক আগে থেকেই আছে' });
  // Inline QR design from the Create view (optional): validated by the
  // same parseDesign the download endpoints use, then saved with the
  // link in canonical shape {size, dark, light, borderPx, ecc} — later
  // PNG/SVG downloads use it directly, with no popup. Bulk links carry
  // no design and fall back to the defaults at download time.
  let linkDesign;
  if (design !== undefined && design !== null) {
    const parsed = parseDesign(design);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    linkDesign = parsed.design;
  }
  const link = {
    id: crypto.randomUUID(), userId: user.id,
    label: String(label).trim(), destination: String(destination).trim(),
    alias: a, folder: String(folder || '').trim(),
    scans: 0, trash: false, availability: availabilityFor(destination),
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  if (linkDesign) link.design = linkDesign;
  links.push(link); store.saveLinks(links);
  logActivity(user, 'link_create', `লিংক বানানো হয়েছে: ${link.label} (${link.alias})`);
  res.status(201).json({ link: withShort(req, link) });
});

// PUT /api/links/:id — Edit link (alias may change; QR stays the same short-URL host)
router.put('/:id', auth.requireAuth, auth.requireEditor, (req, res) => {
  const links = store.getLinks();
  const found = links.find(l => l.id === req.params.id);
  // Admin touching someone else's link: 403 (never edit, never silent 404).
  if (found && forbidAdminTouchingOthers(req, res, found.userId)) return;
  const link = links.find(l => l.id === req.params.id && l.userId === req.session.userId);
  if (!link) return res.status(404).json({ error: 'লিংক পাওয়া যায়নি।' });
  const user = auth.currentUser(req); const plan = planOf(user);
  const { label, destination, folder, alias } = req.body || {};
  if (alias !== undefined && String(alias).trim() && String(alias).trim().toLowerCase() !== link.alias) {
    if (!plan.customAlias) return res.status(403).json({ error: 'তোমার Free প্ল্যানে Custom alias বদলানো যায় না।' });
    const a = String(alias).trim().toLowerCase();
    if (!isValidAlias(a)) return res.status(400).json({ error: 'Alias ৫–৪৮ অক্ষরের হতে হবে, শুধু ছোট হাতের অক্ষর, সংখ্যা, - বা _ ব্যবহার করা যাবে।' });
    if (links.some(l => l.alias === a && l.id !== link.id)) return res.status(400).json({ error: 'এই alias already ব্যবহার করা হয়েছে।' });
    link.alias = a;
  }
  if (destination !== undefined) {
    if (!isValidUrl(String(destination).trim())) return res.status(400).json({ error: 'সঠিক Destination URL দিন।' });
    link.destination = String(destination).trim();
    link.availability = availabilityFor(link.destination);
  }
  if (label !== undefined && String(label).trim()) link.label = String(label).trim();
  if (folder !== undefined) {
    if (folder && !plan.folders) return res.status(403).json({ error: 'তোমার Free প্ল্যানে ফোল্ডার নেই।' });
    link.folder = String(folder).trim();
  }
  link.updatedAt = new Date().toISOString();
  store.saveLinks(links);
  logActivity(user, 'link_edit', `লিংক এডিট করা হয়েছে: ${link.label} (${link.alias})`);
  res.json({ link: withShort(req, link) });
});

// DELETE -> Trash ; POST restore ; DELETE permanent
router.delete('/:id', auth.requireAuth, auth.requireEditor, (req, res) => {
  const links = store.getLinks();
  const found = links.find(l => l.id === req.params.id);
  if (found && forbidAdminTouchingOthers(req, res, found.userId)) return;
  const link = links.find(l => l.id === req.params.id && l.userId === req.session.userId);
  if (!link) return res.status(404).json({ error: 'লিংক পাওয়া যায়নি।' });
  link.trash = true; link.deletedAt = new Date().toISOString(); store.saveLinks(links);
  logActivity(auth.currentUser(req), 'link_delete', `লিংক Trash-এ পাঠানো হয়েছে: ${link.label} (${link.alias})`);
  res.json({ ok: true });
});
router.post('/:id/restore', auth.requireAuth, auth.requireEditor, (req, res) => {
  const links = store.getLinks();
  const found = links.find(l => l.id === req.params.id);
  if (found && forbidAdminTouchingOthers(req, res, found.userId)) return;
  const link = links.find(l => l.id === req.params.id && l.userId === req.session.userId);
  if (!link) return res.status(404).json({ error: 'লিংক পাওয়া যায়নি।' });
  link.trash = false; delete link.deletedAt; store.saveLinks(links);
  logActivity(auth.currentUser(req), 'link_restore', `লিংক Restore করা হয়েছে: ${link.label} (${link.alias})`);
  res.json({ ok: true });
});
router.delete('/:id/permanent', auth.requireAuth, auth.requireEditor, (req, res) => {
  let links = store.getLinks();
  const found = links.find(l => l.id === req.params.id);
  if (found && forbidAdminTouchingOthers(req, res, found.userId)) return;
  const before = links.length;
  const target = found && found.userId === req.session.userId ? found : null;
  links = links.filter(l => !(l.id === req.params.id && l.userId === req.session.userId));
  if (links.length === before) return res.status(404).json({ error: 'লিংক পাওয়া যায়নি।' });
  store.saveLinks(links);
  if (target) logActivity(auth.currentUser(req), 'link_permanent_delete', `লিংক চিরতরে মুছে ফেলা হয়েছে: ${target.label} (${target.alias})`);
  res.json({ ok: true });
});

// Bulk selection bar: Move to folder / Delete / Export CSV (selected)
// POST /api/links/bulk-action {action:'move'|'delete', ids:[], folder}
router.post('/bulk-action', auth.requireAuth, auth.requireEditor, (req, res) => {
  const { action, ids = [], folder = '' } = req.body || {};
  const links = store.getLinks();
  let changed = 0;
  for (const l of links) {
    if (!ids.includes(l.id) || l.userId !== req.session.userId) continue;
    if (action === 'move') { l.folder = String(folder || '').trim(); l.updatedAt = new Date().toISOString(); changed++; }
    if (action === 'delete') { l.trash = true; l.deletedAt = new Date().toISOString(); changed++; }
    if (action === 'restore') { l.trash = false; delete l.deletedAt; changed++; }
    if (action === 'permanent') { changed++; }
  }
  // Admin bulk-action on someone else's links: 403, nothing changes.
  const touchedOther = links.some(l => ids.includes(l.id) && l.userId !== req.session.userId);
  if (touchedOther && auth.currentUser(req) && auth.currentUser(req).role === 'admin') {
    return res.status(403).json({ error: 'অ্যাডমিন ইউজারের ডেটা এডিট বা ডিলিট করতে পারে না। এটা শুধু ইউজার নিজেই করতে পারবে।' });
  }
  let out = links;
  if (action === 'permanent') out = links.filter(l => !(ids.includes(l.id) && l.userId === req.session.userId));
  store.saveLinks(out);
  if (changed) logActivity(auth.currentUser(req), action === 'move' ? 'link_edit' : action === 'restore' ? 'link_restore' : action === 'permanent' ? 'link_permanent_delete' : 'link_delete', `বাল্ক ${action}: ${changed}টি লিংক`);
  res.json({ ok: true, changed });
});

// CSV export — columns exactly match import format: title,destination,slug
// (plus folder/scans/availability as extra trailing columns for info).
router.get('/export', auth.requireAuth, (req, res) => {
  const { ids } = req.query;
  let list = mine(req).filter(l => !l.trash).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  if (ids) { const set = new Set(String(ids).split(',')); list = list.filter(l => set.has(l.id)); }
  const rows = [['title', 'destination', 'slug', 'folder', 'scans', 'availability', 'createdAt']];
  for (const l of list) rows.push([l.label, l.destination, l.alias, l.folder || '', l.scans, l.availability || 'Available', l.createdAt]);
  const csv = '﻿' + rows.map(r => r.map(csvEscape).join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="my-links.csv"');
  res.send(csv);
});
module.exports = router;
