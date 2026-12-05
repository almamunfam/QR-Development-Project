// src/auth.js — authentication service only (no routes here).
// Signup / login / logout / current-user, bcryptjs + express-session.
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const store = require('./store');

function publicUser(u) { return u ? { id: u.id, name: u.name, email: u.email, plan: u.plan || 'free', createdAt: u.createdAt } : null; }
function findByEmail(email) {
  return store.getUsers().find(u => u.email === String(email || '').trim().toLowerCase()) || null;
}
async function signup({ name, email, password }) {
  const em = String(email || '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(em)) throw Object.assign(new Error('সঠিক ইমেইল দিন।'), { status: 400 });
  if (String(password || '').length < 6) throw Object.assign(new Error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'), { status: 400 });
  const users = store.getUsers();
  if (users.some(u => u.email === em)) throw Object.assign(new Error('এই ইমেইলে already অ্যাকাউন্ট আছে। লগইন করুন।'), { status: 400 });
  const user = { id: crypto.randomUUID(), name: String(name || '').trim(), email: em, passwordHash: await bcrypt.hash(String(password), 10), plan: 'free', createdAt: new Date().toISOString() };
  users.push(user); store.saveUsers(users);
  return publicUser(user);
}
async function login({ email, password }) {
  const user = findByEmail(email);
  if (!user) throw Object.assign(new Error('ইমেইল বা পাসওয়ার্ড ভুল।'), { status: 400 });
  if (!await bcrypt.compare(String(password || ''), user.passwordHash)) throw Object.assign(new Error('ইমেইল বা পাসওয়ার্ড ভুল।'), { status: 400 });
  return publicUser(user);
}
function currentUser(req) {
  if (!req.session || !req.session.userId) return null;
  return store.getUsers().find(u => u.id === req.session.userId) || null;
}
function requireAuth(req, res, next) {
  if (!currentUser(req)) return res.status(401).json({ error: 'লগইন করা হয়নি। প্রথমে লগইন করুন।' });
  next();
}
module.exports = { signup, login, currentUser, publicUser, requireAuth };
