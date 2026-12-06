// src/routes/plans.js — plan info + plan CHANGE REQUESTS (no payment in v2).
// Limits themselves live in src/plans.js; this router only reads/sets the field.
// IMPORTANT (2026-12-06, Al's rule): a user can NEVER change their own
// membership/plan — not from the dialog, not by calling this API directly.
// POST /api/plans now returns 403. A user can only SEND A REQUEST
// (POST /api/plans/request); an admin approves/rejects it from the admin
// dashboard, and only approval changes the plan. See src/planRequests.js.
const express = require('express');
const router = express.Router();
const store = require('../store');
const { PLANS, PLAN_KEYS, planOf, comparisonRows, fmt } = require('../plans');
const auth = require('../auth');
const { createRequest } = require('../planRequests');

router.get('/', (req, res) => {
  res.json({ plans: PLAN_KEYS.map(k => ({ key: k, ...PLANS[k], storedLinks: fmt(PLANS[k].storedLinks), redirectsPerMonth: fmt(PLANS[k].redirectsPerMonth), dailyCap: PLANS[k].dailyCap == null ? 'No daily cap' : String(PLANS[k].dailyCap) })), comparison: comparisonRows() });
});
router.get('/me', auth.requireAuth, (req, res) => {
  const user = auth.currentUser(req);
  const plan = planOf(user);
  const links = store.getLinks().filter(l => l.userId === user.id);
  const active = links.filter(l => !l.trash).length;
  const trashed = links.filter(l => l.trash).length;
  const pending = store.getPlanRequests().find(r => r.userId === user.id && r.status === 'pending') || null;
  res.json({ plan: { key: plan.key, name: plan.name, ...plan, storedLinks: fmt(plan.storedLinks), redirectsPerMonth: fmt(plan.redirectsPerMonth) }, usage: { stored: links.length, active, trashed, limit: plan.storedLinks === Infinity ? 'Unlimited' : plan.storedLinks, usageText: `${links.length} / ${plan.storedLinks === Infinity ? 'Unlimited' : plan.storedLinks} stored links (${active} active + ${trashed} in Trash)` }, comparison: comparisonRows(), pendingRequest: pending ? { toPlan: pending.toPlan, createdAt: pending.createdAt } : null });
});
// Direct self-service plan change is REMOVED. Any attempt — from the UI
// or by calling this API directly — gets 403.
router.post('/', auth.requireAuth, (req, res) => {
  res.status(403).json({ error: 'নিজে প্ল্যান বদলানো যায় না। প্ল্যান বদলাতে অ্যাডমিনের অনুমোদন লাগবে — নিচে "Request plan change" থেকে অনুরোধ পাঠান।' });
});
// POST /api/plans/request {plan} — send a plan-change request to the admin.
router.post('/request', auth.requireAuth, (req, res) => {
  try {
    const user = auth.currentUser(req);
    const r = createRequest(user, (req.body || {}).plan);
    res.status(201).json({ ok: true, request: r, message: 'অনুরোধ পাঠানো হয়েছে। অ্যাডমিন অনুমোদন করলে প্ল্যান বদলে যাবে।' });
  } catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});
// GET /api/plans/requests — my own requests (newest first)
router.get('/requests', auth.requireAuth, (req, res) => {
  const mine = store.getPlanRequests().filter(r => r.userId === req.session.userId)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ ok: true, requests: mine });
});
module.exports = router;
