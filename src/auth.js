// src/auth.js — authentication service only (no routes here).
// Signup / login / logout / current-user, bcryptjs + express-session.
// Roles: 'user' (default) or 'admin'. A blocked user (status 'blocked')
// cannot log in. Admin accounts are NEVER created by signup — only by
// scripts/create-admin.js or the ADMIN_EMAIL/ADMIN_PASSWORD env bootstrap.
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const store = require('./store');
const { logActivity } = require('./activity');

function publicUser(u) {
  return u ? {
    id: u.id, name: u.name, email: u.email,
    plan: u.plan || 'free', role: u.role || 'user',
    memberRole: u.memberRole || u.plan || 'free',
    // Access role — separate from membership (plan). Editor = full use,
    // Viewer = read-only (can view/download, cannot create/edit/delete).
    accessRole: u.accessRole || 'editor',
    status: u.status || 'active', createdAt: u.createdAt,
    lastActiveAt: u.lastActiveAt || null,
  } : null;
}
function findByEmail(email) {
  return store.getUsers().find(u => u.email === String(email || '').trim().toLowerCase()) || null;
}
async function signup({ name, email, password }) {
  const em = String(email || '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(em)) throw Object.assign(new Error('সঠিক ইমেইল দিন।'), { status: 400 });
  if (String(password || '').length < 6) throw Object.assign(new Error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'), { status: 400 });
  const users = store.getUsers();
  if (users.some(u => u.email === em)) throw Object.assign(new Error('এই ইমেইলে already অ্যাকাউন্ট আছে। লগইন করুন।'), { status: 400 });
  // Signup always creates a normal user — never an admin, never blocked.
  const user = { id: crypto.randomUUID(), name: String(name || '').trim(), email: em, passwordHash: await bcrypt.hash(String(password), 10), plan: 'free', role: 'user', accessRole: 'editor', status: 'active', createdAt: new Date().toISOString(), lastActiveAt: new Date().toISOString() };
  users.push(user); store.saveUsers(users);
  logActivity(user, 'signup', `নতুন অ্যাকাউন্ট: ${em}`);
  return publicUser(user);
}
async function login({ email, password }) {
  const user = findByEmail(email);
  if (!user) throw Object.assign(new Error('ইমেইল বা পাসওয়ার্ড ভুল।'), { status: 400 });
  if (user.status === 'blocked') throw Object.assign(new Error('এই অ্যাকাউন্টটি বন্ধ করা হয়েছে। অ্যাডমিনের সাথে যোগাযোগ করুন।'), { status: 403 });
  if (!await bcrypt.compare(String(password || ''), user.passwordHash)) throw Object.assign(new Error('ইমেইল বা পাসওয়ার্ড ভুল।'), { status: 400 });
  const users = store.getUsers();
  const stored = users.find(u => u.id === user.id);
  if (stored) { stored.lastActiveAt = new Date().toISOString(); store.saveUsers(users); user.lastActiveAt = stored.lastActiveAt; }
  logActivity(user, 'login', `${user.email} লগইন করেছে`);
  return publicUser(user);
}
function currentUser(req) {
  if (!req.session || !req.session.userId) return null;
  return store.getUsers().find(u => u.id === req.session.userId) || null;
}
// Access-role gate: a Viewer is read-only. Any route that changes data
// (create/edit/delete/move/trash/restore, bulk, folders) must use this
// after requireAuth. Admins are exempt here — they never reach user-data
// mutation routes for others anyway (src/admin.js:forbidAdminTouchingOthers).
function requireEditor(req, res, next) {
  const user = currentUser(req);
  if (user && (user.accessRole || 'editor') === 'viewer') {
    return res.status(403).json({ error: 'Viewer রোলে শুধু দেখা যায় — লিংক বানানো, এডিট বা ডিলিট করা যায় না। Editor রোল লাগলে অ্যাডমিনের সাথে যোগাযোগ করুন।' });
  }
  next();
}
function requireAuth(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'লগইন করা হয়নি। প্রথমে লগইন করুন।' });
  // A user blocked after logging in loses access immediately; their
  // existing links stay untouched (never deleted by blocking).
  if (user.status === 'blocked') return res.status(403).json({ error: 'এই অ্যাকাউন্টটি বন্ধ করা হয়েছে। অ্যাডমিনের সাথে যোগাযোগ করুন।' });
  next();
}

// Create the first admin from env vars, only when no admin exists yet.
// ADMIN_EMAIL + ADMIN_PASSWORD must both be set; the password is hashed
// with bcrypt and never stored or logged in plain text.
async function bootstrapAdminFromEnv() {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  if (!email || !password) return null;
  const users = store.getUsers();
  if (users.some(u => u.role === 'admin')) return null;
  if (users.some(u => u.email === email)) return null;
  if (password.length < 6) { console.error('ADMIN_PASSWORD কমপক্ষে ৬ অক্ষরের হতে হবে।'); return null; }
  const admin = { id: crypto.randomUUID(), name: 'Admin', email, passwordHash: await bcrypt.hash(password, 10), plan: 'standard', role: 'admin', status: 'active', createdAt: new Date().toISOString(), lastActiveAt: null };
  users.push(admin); store.saveUsers(users);
  console.log(`Admin অ্যাকাউন্ট তৈরি হয়েছে: ${email}`);
  return publicUser(admin);
}
module.exports = { signup, login, currentUser, publicUser, requireAuth, requireEditor, bootstrapAdminFromEnv, findByEmail };
