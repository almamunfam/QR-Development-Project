// src/routes/folders.js — folders only (create / rename / delete / restore).
// A folder delete trashes its links for 30 days and pauses their redirects
// (trashed links return 404 on /r/:alias). Restoring brings them back.
const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const store = require('../store');
const auth = require('../auth');
const { planOf, can, cannotMsg } = require('../plans');
const { logActivity } = require('../activity');
const { forbidAdminTouchingOthers } = require('../admin');

function folderCounts(req) {
  const links = store.getLinks().filter(l => l.userId === req.session.userId && !l.trash);
  const counts = {};
  for (const l of links) counts[l.folder || ''] = (counts[l.folder || ''] || 0) + 1;
  return counts;
}
router.get('/', auth.requireAuth, (req, res) => {
  const counts = folderCounts(req);
  const folders = store.userFolders(req.session.userId, false).map(f => ({ ...f, count: counts[f.name] || 0 }));
  const trashed = store.userFolders(req.session.userId, true);
  res.json({ folders, trashed, counts, rootCount: counts[''] || 0 });
});
router.post('/', auth.requireAuth, auth.requireEditor, (req, res) => {
  const user = auth.currentUser(req);
  if (!can(user, 'folders')) return res.status(403).json({ error: cannotMsg('folders') });
  const name = String((req.body || {}).name || '').trim();
  if (!name) return res.status(400).json({ error: 'ফোল্ডারের নাম দিন।' });
  const folders = store.getFolders();
  if (folders.some(f => f.userId === user.id && !f.trash && f.name.toLowerCase() === name.toLowerCase())) return res.status(400).json({ error: 'এই নামে ফোল্ডার already আছে।' });
  const folder = { id: crypto.randomUUID(), userId: user.id, name, trash: false, createdAt: new Date().toISOString() };
  folders.push(folder); store.saveFolders(folders);
  logActivity(user, 'folder_create', `ফোল্ডার বানানো হয়েছে: ${name}`);
  res.status(201).json({ folder });
});
router.put('/:id', auth.requireAuth, auth.requireEditor, (req, res) => {
  const name = String((req.body || {}).name || '').trim();
  if (!name) return res.status(400).json({ error: 'ফোল্ডারের নাম দিন।' });
  const folders = store.getFolders();
  const foundF = folders.find(x => x.id === req.params.id);
  if (foundF && forbidAdminTouchingOthers(req, res, foundF.userId)) return;
  const f = folders.find(x => x.id === req.params.id && x.userId === req.session.userId);
  if (!f) return res.status(404).json({ error: 'ফোল্ডার পাওয়া যায়নি।' });
  // Rename affects this folder everywhere; links keep the same short URLs.
  const links = store.getLinks();
  for (const l of links) if (l.userId === req.session.userId && l.folder === f.name) l.folder = name;
  store.saveLinks(links);
  f.name = name; store.saveFolders(folders);
  logActivity(auth.currentUser(req), 'folder_rename', `ফোল্ডারের নাম বদলানো হয়েছে: ${name}`);
  res.json({ folder: f });
});
router.delete('/:id', auth.requireAuth, auth.requireEditor, (req, res) => {
  const folders = store.getFolders();
  const foundF = folders.find(x => x.id === req.params.id);
  if (foundF && forbidAdminTouchingOthers(req, res, foundF.userId)) return;
  const f = folders.find(x => x.id === req.params.id && x.userId === req.session.userId);
  if (!f) return res.status(404).json({ error: 'ফোল্ডার পাওয়া যায়নি।' });
  f.trash = true; f.deletedAt = new Date().toISOString(); store.saveFolders(folders);
  logActivity(auth.currentUser(req), 'folder_delete', `ফোল্ডার Trash-এ পাঠানো হয়েছে: ${f.name}`);
  const links = store.getLinks();
  for (const l of links) if (l.userId === req.session.userId && l.folder === f.name && !l.trash) { l.trash = true; l.deletedAt = new Date().toISOString(); }
  store.saveLinks(links);
  res.json({ ok: true, message: 'This folder and its current links will stay in Trash for 30 days. Their QR redirects will pause.' });
});
router.post('/:id/restore', auth.requireAuth, auth.requireEditor, (req, res) => {
  const folders = store.getFolders();
  const foundF = folders.find(x => x.id === req.params.id);
  if (foundF && forbidAdminTouchingOthers(req, res, foundF.userId)) return;
  const f = folders.find(x => x.id === req.params.id && x.userId === req.session.userId);
  if (!f) return res.status(404).json({ error: 'ফোল্ডার পাওয়া যায়নি।' });
  f.trash = false; delete f.deletedAt; store.saveFolders(folders);
  logActivity(auth.currentUser(req), 'folder_restore', `ফোল্ডার Restore করা হয়েছে: ${f.name}`);
  const links = store.getLinks();
  for (const l of links) if (l.userId === req.session.userId && l.folder === f.name && l.trash) { l.trash = false; delete l.deletedAt; }
  store.saveLinks(links);
  res.json({ ok: true });
});
router.delete('/:id/permanent', auth.requireAuth, auth.requireEditor, (req, res) => {
  let folders = store.getFolders();
  const foundF = folders.find(x => x.id === req.params.id);
  if (foundF && forbidAdminTouchingOthers(req, res, foundF.userId)) return;
  const f = folders.find(x => x.id === req.params.id && x.userId === req.session.userId);
  if (!f) return res.status(404).json({ error: 'ফোল্ডার পাওয়া যায়নি।' });
  folders = folders.filter(x => x.id !== f.id);
  store.saveFolders(folders);
  const links = store.getLinks().filter(l => !(l.userId === req.session.userId && l.folder === f.name && l.trash));
  store.saveLinks(links);
  res.json({ ok: true });
});
module.exports = router;
