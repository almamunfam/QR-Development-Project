// src/planRequests.js — membership (plan) change requests.
// A user can NEVER change their own plan. They can only SEND A REQUEST;
// the request sits pending in the admin dashboard until an admin
// approves or rejects it. Only approval changes the plan (and the
// membership role). Both the request and the decision are logged.
// Request: { id, userId, email, fromPlan, toPlan, status: 'pending'|'approved'|'rejected',
//            createdAt, decidedAt, decidedBy }
const crypto = require('crypto');
const store = require('./store');
const { PLAN_KEYS, planOf, normalizePlanKey, vipGuardError } = require('./plans');
const { logActivity } = require('./activity');

function createRequest(user, toPlan) {
  const to = normalizePlanKey(toPlan); // 'premium' → 'standard'
  if (!to || !PLAN_KEYS.includes(to)) throw Object.assign(new Error('সঠিক মেম্বারশিপ দিন: Free, Premium বা VIP।'), { status: 400 });
  const from = planOf(user).key;
  if (to === from) throw Object.assign(new Error('এই প্ল্যানেই তো আপনি আছেন।'), { status: 400 });
  // VIP is an add-on: it needs Premium (Digital Standard) first.
  const guard = vipGuardError(user, to);
  if (guard) throw Object.assign(new Error(guard), { status: 400 });
  const requests = store.getPlanRequests();
  if (requests.some(r => r.userId === user.id && r.status === 'pending')) {
    throw Object.assign(new Error('আপনার একটা প্ল্যান বদলের অনুরোধ already pending আছে। অ্যাডমিন সিদ্ধান্ত নিলে জানানো হবে।'), { status: 400 });
  }
  const req = { id: crypto.randomUUID(), userId: user.id, email: user.email, fromPlan: from, toPlan: to, status: 'pending', createdAt: new Date().toISOString(), decidedAt: null, decidedBy: null };
  requests.push(req); store.savePlanRequests(requests);
  logActivity(user, 'plan_request', `${user.email} প্ল্যান বদলের অনুরোধ পাঠিয়েছে: ${planOf({ plan: from }).name} → ${planOf({ plan: to }).name}`);
  return req;
}

function listRequests({ status } = {}) {
  let out = store.getPlanRequests().slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  if (status) out = out.filter(r => r.status === status);
  return out;
}

// Admin decision. Approval changes the plan AND the membership role;
// rejection leaves the plan exactly as it was.
function decideRequest(admin, id, approve) {
  const requests = store.getPlanRequests();
  const req = requests.find(r => r.id === id);
  if (!req) throw Object.assign(new Error('অনুরোধ পাওয়া যায়নি।'), { status: 404 });
  if (req.status !== 'pending') throw Object.assign(new Error('এই অনুরোধের সিদ্ধান্ত already নেওয়া হয়েছে।'), { status: 400 });
  // Re-check the VIP guard at decision time: the user may have changed
  // plan since requesting, so approving a VIP request from Free is refused.
  if (approve) {
    const users0 = store.getUsers();
    const target0 = users0.find(u => u.id === req.userId);
    const guard = target0 ? vipGuardError(target0, req.toPlan) : null;
    if (guard) throw Object.assign(new Error(guard), { status: 400 });
  }
  req.status = approve ? 'approved' : 'rejected';
  req.decidedAt = new Date().toISOString();
  req.decidedBy = admin.email;
  store.savePlanRequests(requests);
  const users = store.getUsers();
  const user = users.find(u => u.id === req.userId);
  if (approve && user) {
    user.plan = req.toPlan;
    user.memberRole = req.toPlan; // role and plan stay in sync
    store.saveUsers(users);
    logActivity(admin, 'plan_request_approved', `অ্যাডমিন ${req.email}-এর প্ল্যান বদলের অনুরোধ অনুমোদন করেছে: ${planOf({ plan: req.fromPlan }).name} → ${planOf({ plan: req.toPlan }).name}`);
    logActivity(user, 'plan_change', `প্ল্যান ${planOf({ plan: req.toPlan }).name}-এ বদলানো হয়েছে (অ্যাডমিন অনুমোদন করেছে)`);
  } else {
    logActivity(admin, 'plan_request_rejected', `অ্যাডমিন ${req.email}-এর প্ল্যান বদলের অনুরোধ বাতিল করেছে (${planOf({ plan: req.fromPlan }).name} → ${planOf({ plan: req.toPlan }).name})`);
  }
  return req;
}

module.exports = { createRequest, listRequests, decideRequest };
