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
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const router = express.Router();
const store = require('../store');
const auth = require('../auth');
const { requireAdmin, adminUserRow, dashboardStats, ADMIN_FORBIDDEN } = require('../admin');
const { PLAN_KEYS, planOf, fmt, normalizePlanKey, membershipKey, membershipLabel, vipGuardError } = require('../plans');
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

// GET /api/admin/users/:id — the dedicated per-user control page data,
// read-only on user data: profile + their links (label, short link,
// destination, scans, availability) + activity + activity summary counts
// + the user's limits (what they CAN do) + their plan-request history.
// The admin changes only membership / access role / status from this page.
router.get('/users/:id', requireAdmin, (req, res) => {
  const user = findUser(req.params.id);
  if (!user) return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি।' });
  const links = store.getLinks().filter(l => l.userId === user.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(l => withShort(req, l));
  const activity = listActivity({ userId: user.id, limit: 100 });
  const countAction = a => activity.filter(e => e.action === a).length;
  const folders = store.getFolders().filter(f => f.userId === user.id);
  const plan = planOf(user);
  const counts = {
    linksCreated: countAction('link_create'),
    linksActive: links.filter(l => !l.trash).length,
    linksTrashed: links.filter(l => l.trash).length,
    folders: folders.filter(f => !f.trash).length,
    scans: links.reduce((n, l) => n + (l.scans || 0), 0),
    qrDownloads: countAction('qr_download') + countAction('qr_zip_download'),
    bulkCreates: countAction('bulk_create'),
    logins: countAction('login'),
    linkEdits: countAction('link_edit'),
    linkDeletes: countAction('link_delete'),
  };
  // What the user CAN DO + their limits, per their membership.
  const limits = {
    membership: membershipKey(user), membershipLabel: membershipLabel(membershipKey(user)),
    accessRole: user.accessRole || 'editor',
    storedLinks: fmt(plan.storedLinks), storedLinksUsed: links.length,
    redirectsPerMonth: fmt(plan.redirectsPerMonth),
    bulk: !!plan.bulk, folders: !!plan.folders, customAlias: !!plan.customAlias,
    qr: plan.qr, dailyCap: plan.dailyCap == null ? 'No daily cap' : String(plan.dailyCap),
    approval: plan.approval,
  };
  const planRequests = store.getPlanRequests().filter(r => r.userId === user.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ ok: true, user: adminUserRow(user), links, activity, counts, limits, planRequests });
});

// POST /api/admin/users — CREATE a new user (admin only).
// The "Create User" button in the dashboard. The admin sets name, email,
// password, membership (Free / Premium / VIP) and access role
// (Editor / Viewer). The password is bcrypt-hashed, never stored plain.
// An admin can NEVER be created here — only normal users; admin accounts
// come only from scripts/create-admin.js. 403 for non-admins.
router.post('/users', requireAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    const email = String(b.email || '').trim().toLowerCase();
    const password = String(b.password || '');
    if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'সঠিক ইমেইল দিন।' });
    if (password.length < 6) return res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' });
    const users = store.getUsers();
    if (users.some(u => u.email === email)) return res.status(400).json({ error: 'এই ইমেইলে already অ্যাকাউন্ট আছে।' });
    if (String(b.role || 'user').toLowerCase() === 'admin') return res.status(403).json({ error: 'এই ফর্ম দিয়ে অ্যাডমিন বানানো যায় না। অ্যাডমিন অ্যাকাউন্ট শুধু create-admin স্ক্রিপ্ট দিয়ে বানানো যায়।' });
    const plan = normalizePlanKey(b.plan || b.memberRole || b.membership || 'free') || 'free';
    const accessRole = String(b.accessRole || 'editor').toLowerCase();
    if (!['editor', 'viewer'].includes(accessRole)) return res.status(400).json({ error: "অ্যাক্সেস রোল 'editor' বা 'viewer' হতে হবে।" });
    const status = String(b.status || 'active').toLowerCase();
    if (!['active', 'blocked'].includes(status)) return res.status(400).json({ error: "স্ট্যাটাস 'active' বা 'blocked' হতে হবে।" });
    const user = {
      id: crypto.randomUUID(), name, email,
      passwordHash: await bcrypt.hash(password, 10),
      plan, memberRole: plan, role: 'user', accessRole, status,
      createdAt: new Date().toISOString(), lastActiveAt: null,
    };
    users.push(user); store.saveUsers(users);
    logActivity(auth.currentUser(req), 'admin_user_create', `অ্যাডমিন নতুন ইউজার বানিয়েছে: ${email} (${membershipLabel(membershipKey(user))}, ${accessRole})`);
    logActivity(user, 'signup', `নতুন অ্যাকাউন্ট (অ্যাডমিন বানিয়েছে): ${email}`);
    res.status(201).json({ ok: true, user: adminUserRow(user) });
  } catch (e) { res.status(500).json({ error: 'ইউজার বানানো যায়নি, আবার চেষ্টা করুন।' }); }
});

// POST /api/admin/users/:id/plan {plan} — change a user's MEMBERSHIP.
// Exactly 3 options: Free / Premium / VIP. 'premium' is Digital Standard
// (same limits); VIP needs Premium first (vipGuardError). The membership
// decides exactly what the user can do (src/plans.js:can).
router.post('/users/:id/plan', requireAdmin, (req, res) => {
  const plan = normalizePlanKey((req.body || {}).plan || (req.body || {}).membership);
  if (!plan || !PLAN_KEYS.includes(plan)) return res.status(400).json({ error: 'সঠিক মেম্বারশিপ দিন: Free, Premium বা VIP।' });
  const users = store.getUsers();
  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি।' });
  if ((user.role || 'user') === 'admin') return res.status(403).json({ error: 'অন্য অ্যাডমিনের প্ল্যান বদলানো যায় না।' });
  const guard = vipGuardError(user, plan);
  if (guard) return res.status(400).json({ error: guard });
  const oldPlan = user.plan || 'free';
  user.plan = plan; user.memberRole = plan; store.saveUsers(users); // role and plan stay in sync
  logActivity(auth.currentUser(req), 'admin_plan_change', `অ্যাডমিন ${user.email}-এর মেম্বারশিপ ${planOf({ plan: oldPlan }).name} থেকে ${planOf(user).name}-এ বদলেছে`);
  logActivity(user, 'plan_change', `মেম্বারশিপ ${planOf(user).name}-এ বদলানো হয়েছে (অ্যাডমিন)`);
  res.json({ ok: true, user: adminUserRow(user) });
});

// POST /api/admin/users/:id/role {memberRole} — set a user's membership
// directly (free / premium / vip). Same 3 options, same VIP guard.
// The plan field is kept in sync with it.
router.post('/users/:id/role', requireAdmin, (req, res) => {
  const role = normalizePlanKey((req.body || {}).memberRole || (req.body || {}).role || (req.body || {}).plan);
  if (!role || !PLAN_KEYS.includes(role)) return res.status(400).json({ error: 'সঠিক মেম্বারশিপ দিন: Free, Premium বা VIP।' });
  const users = store.getUsers();
  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি।' });
  if ((user.role || 'user') === 'admin') return res.status(403).json({ error: 'অন্য অ্যাডমিনের রোল বদলানো যায় না।' });
  const guard = vipGuardError(user, role);
  if (guard) return res.status(400).json({ error: guard });
  const oldRole = user.memberRole || user.plan || 'free';
  user.memberRole = role; user.plan = role; store.saveUsers(users);
  logActivity(auth.currentUser(req), 'admin_plan_change', `অ্যাডমিন ${user.email}-এর মেম্বারশিপ ${planOf({ plan: oldRole }).name} থেকে ${planOf(user).name}-এ বদলেছে`);
  res.json({ ok: true, user: adminUserRow(user) });
});

// POST /api/admin/users/:id/access {accessRole} — set a user's ACCESS role
// (Editor = full use, Viewer = read-only). This is SEPARATE from
// membership: it does not change any plan/limit, only whether the user
// may change data at all. Viewer is enforced server-side (auth.requireEditor).
router.post('/users/:id/access', requireAdmin, (req, res) => {
  const accessRole = String((req.body || {}).accessRole || '').toLowerCase();
  if (!['editor', 'viewer'].includes(accessRole)) return res.status(400).json({ error: "অ্যাক্সেস রোল 'editor' বা 'viewer' হতে হবে।" });
  const users = store.getUsers();
  const user = users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'ইউজার পাওয়া যায়নি।' });
  if ((user.role || 'user') === 'admin') return res.status(403).json({ error: 'অন্য অ্যাডমিনের অ্যাক্সেস রোল বদলানো যায় না।' });
  const old = user.accessRole || 'editor';
  user.accessRole = accessRole; store.saveUsers(users);
  logActivity(auth.currentUser(req), 'admin_access_change', `অ্যাডমিন ${user.email}-এর অ্যাক্সেস রোল ${old} থেকে ${accessRole}-এ বদলেছে`);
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
