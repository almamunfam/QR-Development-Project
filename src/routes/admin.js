// src/routes/admin.js — Admin Panel + Dashboard API (read-only on user data).
// Every route here requires an admin (src/admin.js:requireAdmin).
// What an admin CAN do: view stats, view the users table, view one user's
// links + activity (read-only), change a user's plan, block/unblock a user.
// What an admin CANNOT do — enforced here AND in the user-data routes:
// edit/delete any link, folder or user data, delete a user account, or
// change a user's password/email. Attempts get 403 with a Bengali message.
// There is deliberately NO delete-user, edit-link or edit-folder endpoint
// in this router; the explicit DELETE/PUT handlers below exist only to
// return 403 for such attempts instead of a confusing 404.
const express = require('express');
const router = express.Router();
const store = require('../store');
const auth = require('../auth');
const { requireAdmin, adminUserRow, dashboardStats, ADMIN_FORBIDDEN } = require('../admin');
const { PLAN_KEYS, planOf } = require('../plans');
const { logActivity, listActivity } = require('../activity');
const { withShort } = require('../links');
const { listRequests, decideRequest } = require('../planRequests');

function findUser(id) { return store.getUsers().find(u => u.id === id) || null; }

// GET /api/admin/stats — dashboard cards
router.get('/stats', requireAdmin, (req, res) => {
  res.json({ ok: true, stats: dashboardStats() });
});

// GET /api/admin/activity?limit=100&userId=&action= — recent activity feed
router.get('/activity', requireAdmin, (req, res) => {
  res.json({ ok: true, activity: listActivity({ userId: req.query.userId || '', action: req.query.action || '', limit: req.query.limit || 100 }) });
});

// GET /api/admin/users — users table (admins included, marked as admin)
router.get('/users', requireAdmin, (req, res) => {
  res.json({ ok: true, users: store.getUsers().map(adminUserRow) });
});

// GET /api/admin/users/:id — one user, read-only: profile + their links
// (label, short link, destination, scans, availability) + their activity.
// No edit/delete buttons exist for this data anywhere in the admin UI.
router.get('/users/:id', requireAdmin, (req, res) => {
  const user = findUser(req.params.id);
  if (!user) return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি।' });
  const links = store.getLinks().filter(l => l.userId === user.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(l => withShort(req, l));
  res.json({ ok: true, user: adminUserRow(user), links, activity: listActivity({ userId: user.id, limit: 50 }) });
});

// POST /api/admin/users/:id/plan {plan} — change a user's plan (via src/plans.js rules)
router.post('/users/:id/plan', requireAdmin, (req, res) => {
  const plan = String((req.body || {}).plan || '').toLowerCase();
  if (!PLAN_KEYS.includes(plan)) return res.status(400).json({ error: 'সঠিক প্ল্যান দিন: free, standard বা vip।' });
  const users = store.getUsers();
  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি।' });
  if ((user.role || 'user') === 'admin') return res.status(403).json({ error: 'অন্য অ্যাডমিনের প্ল্যান বদলানো যায় না।' });
  const oldPlan = user.plan || 'free';
  user.plan = plan; user.memberRole = plan; store.saveUsers(users); // role and plan stay in sync
  logActivity(auth.currentUser(req), 'admin_plan_change', `অ্যাডমিন ${user.email}-এর প্ল্যান ${planOf({ plan: oldPlan }).name} থেকে ${planOf(user).name}-এ বদলেছে`);
  logActivity(user, 'plan_change', `প্ল্যান ${planOf(user).name}-এ বদলানো হয়েছে (অ্যাডমিন)`);
  res.json({ ok: true, user: adminUserRow(user) });
});

// POST /api/admin/users/:id/role {memberRole} — set a user's membership
// role directly (free / standard / vip). This is the role field the admin
// sets; it decides exactly what the user can do (see src/plans.js:can).
// The plan field is kept in sync with it.
router.post('/users/:id/role', requireAdmin, (req, res) => {
  const role = String((req.body || {}).memberRole || (req.body || {}).role || '').toLowerCase();
  if (!PLAN_KEYS.includes(role)) return res.status(400).json({ error: 'সঠিক রোল দিন: free, standard বা vip।' });
  const users = store.getUsers();
  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি।' });
  if ((user.role || 'user') === 'admin') return res.status(403).json({ error: 'অন্য অ্যাডমিনের রোল বদলানো যায় না।' });
  const oldRole = user.memberRole || user.plan || 'free';
  user.memberRole = role; user.plan = role; store.saveUsers(users);
  logActivity(auth.currentUser(req), 'admin_plan_change', `অ্যাডমিন ${user.email}-এর রোল ${planOf({ plan: oldRole }).name} থেকে ${planOf(user).name}-এ বদলেছে`);
  res.json({ ok: true, user: adminUserRow(user) });
});

// GET /api/admin/plan-requests?status=pending — pending plan-change requests
router.get('/plan-requests', requireAdmin, (req, res) => {
  res.json({ ok: true, requests: listRequests({ status: req.query.status || '' }) });
});

// POST /api/admin/plan-requests/:id/approve — approve: plan actually changes
router.post('/plan-requests/:id/approve', requireAdmin, (req, res) => {
  try {
    const r = decideRequest(auth.currentUser(req), req.params.id, true);
    res.json({ ok: true, request: r });
  } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});

// POST /api/admin/plan-requests/:id/reject — reject: plan stays as it was
router.post('/plan-requests/:id/reject', requireAdmin, (req, res) => {
  try {
    const r = decideRequest(auth.currentUser(req), req.params.id, false);
    res.json({ ok: true, request: r });
  } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});

// POST /api/admin/users/:id/status {status:'active'|'blocked'} — block / unblock.
// Blocking stops login and link creation; existing links are NOT deleted
// and stay exactly as they are.
router.post('/users/:id/status', requireAdmin, (req, res) => {
  const status = String((req.body || {}).status || '').toLowerCase();
  if (!['active', 'blocked'].includes(status)) return res.status(400).json({ error: "status 'active' বা 'blocked' হতে হবে।" });
  const users = store.getUsers();
  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি।' });
  if ((user.role || 'user') === 'admin') return res.status(403).json({ error: 'অন্য অ্যাডমিনকে বন্ধ করা যায় না।' });
  if (user.id === req.session.userId) return res.status(403).json({ error: 'নিজের অ্যাকাউন্ট বন্ধ করা যায় না।' });
  user.status = status; store.saveUsers(users);
  const admin = auth.currentUser(req);
  logActivity(admin, status === 'blocked' ? 'admin_block' : 'admin_unblock', `অ্যাডমিন ${user.email}-কে ${status === 'blocked' ? 'বন্ধ' : 'চালু'} করেছে`);
  res.json({ ok: true, user: adminUserRow(user) });
});

// Explicitly forbidden: there is no way for an admin to delete a user
// account or edit a user's profile/data through the admin API.
router.delete('/users/:id', requireAdmin, (req, res) => res.status(403).json({ error: 'অ্যাডমিন ইউজার অ্যাকাউন্ট ডিলিট করতে পারে না। অ্যাকাউন্ট বন্ধ (block) করা যায়, ডিলিট করা যায় না।' }));
router.put('/users/:id', requireAdmin, (req, res) => res.status(403).json({ error: ADMIN_FORBIDDEN }));
router.delete('/activity/:id', requireAdmin, (req, res) => res.status(403).json({ error: 'অ্যাক্টিভিটি লগ এডিট বা ডিলিট করা যায় না।' }));
router.put('/activity/:id', requireAdmin, (req, res) => res.status(403).json({ error: 'অ্যাক্টিভিটি লগ এডিট বা ডিলিট করা যায় না।' }));

module.exports = router;
