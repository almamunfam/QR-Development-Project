// src/admin.js — admin rules ONLY. No QR logic, no plan limits here
// (plan limits stay in src/plans.js; the admin route asks it).
//
// THE core restriction, enforced in the backend, not just in the UI:
// an admin can VIEW users, their links (read-only) and their activity,
// change a user's plan, and block/unblock a user account. An admin can
// NEVER edit or delete a user's data — no link, no folder, no destination,
// no user account, no password/email change. Only the user themself can
// edit/delete their own data. Every admin route and every user-data route
// enforces this; the frontend simply never shows such buttons to admins.
const store = require('./store');
const { planOf } = require('./plans');

const ADMIN_FORBIDDEN = 'অ্যাডমিন ইউজারের ডেটা এডিট বা ডিলিট করতে পারে না। এটা শুধু ইউজার নিজেই করতে পারবে।';
const NOT_ADMIN = 'শুধু অ্যাডমিন এই পেজটি দেখতে পারে।';

function isAdmin(user) { return !!user && user.role === 'admin'; }
function isBlocked(user) { return !!user && user.status === 'blocked'; }

// Middleware: 401 if not logged in, 403 if logged in but not an admin.
function requireAdmin(req, res, next) {
  const auth = require('./auth');
  const user = auth.currentUser(req);
  if (!user) return res.status(401).json({ error: 'লগইন করা হয়নি। প্রথমে লগইন করুন।' });
  if (!isAdmin(user)) return res.status(403).json({ error: NOT_ADMIN });
  next();
}

// Used by user-data routes (links/folders): an admin touching someone
// else's link/folder gets 403, never a silent 404 and never success.
// A normal user touching someone else's data still gets 404 as before.
function forbidAdminTouchingOthers(req, res, ownerId) {
  const auth = require('./auth');
  const user = auth.currentUser(req);
  if (isAdmin(user) && ownerId && ownerId !== user.id) {
    res.status(403).json({ error: ADMIN_FORBIDDEN });
    return true;
  }
  return false;
}

// Read-only public view of a user for the admin users table.
function adminUserRow(u) {
  const links = store.getLinks().filter(l => l.userId === u.id);
  const scans = links.reduce((n, l) => n + (l.scans || 0), 0);
  return {
    id: u.id, name: u.name || '', email: u.email,
    role: u.role || 'user', plan: u.plan || 'free',
    memberRole: u.memberRole || u.plan || 'free',
    accessRole: u.accessRole || 'editor',
    status: u.status || 'active',
    linksCount: links.length,
    activeLinks: links.filter(l => !l.trash).length,
    trashedLinks: links.filter(l => l.trash).length,
    scans,
    createdAt: u.createdAt, lastActiveAt: u.lastActiveAt || null,
  };
}

function dashboardStats() {
  const users = store.getUsers();
  const links = store.getLinks();
  const now = Date.now();
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
  const month = new Date().toISOString().slice(0, 7);
  const stats = store.getStats();
  let scansThisMonth = 0;
  const monthly = (stats.monthly && stats.monthly[month]) || {};
  for (const k of Object.keys(monthly)) scansThisMonth += monthly[k] || 0;
  return {
    totalUsers: users.filter(u => (u.role || 'user') !== 'admin').length,
    totalAdmins: users.filter(u => u.role === 'admin').length,
    totalLinks: links.length,
    activeLinks: links.filter(l => !l.trash).length,
    trashedLinks: links.filter(l => l.trash).length,
    totalScans: links.reduce((n, l) => n + (l.scans || 0), 0),
    scansThisMonth,
    newUsers7d: users.filter(u => u.createdAt && new Date(u.createdAt).getTime() >= sevenDaysAgo).length,
    blockedUsers: users.filter(u => u.status === 'blocked').length,
    planName: (u) => planOf(u).name,
  };
}

module.exports = { isAdmin, isBlocked, requireAdmin, forbidAdminTouchingOthers, adminUserRow, dashboardStats, ADMIN_FORBIDDEN, NOT_ADMIN };
