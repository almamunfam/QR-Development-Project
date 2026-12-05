// src/routes/plans.js — plan info + plan change (no payment in v2).
// Limits themselves live in src/plans.js; this router only reads/sets the field.
const express = require('express');
const router = express.Router();
const store = require('../store');
const { PLANS, PLAN_KEYS, planOf, comparisonRows, fmt } = require('../plans');
const auth = require('../auth');

router.get('/', (req, res) => {
  res.json({ plans: PLAN_KEYS.map(k => ({ key: k, ...PLANS[k], storedLinks: fmt(PLANS[k].storedLinks), redirectsPerMonth: fmt(PLANS[k].redirectsPerMonth), dailyCap: PLANS[k].dailyCap == null ? 'No daily cap' : String(PLANS[k].dailyCap) })), comparison: comparisonRows() });
});
router.get('/me', auth.requireAuth, (req, res) => {
  const user = auth.currentUser(req);
  const plan = planOf(user);
  const links = store.getLinks().filter(l => l.userId === user.id);
  const active = links.filter(l => !l.trash).length;
  const trashed = links.filter(l => l.trash).length;
  res.json({ plan: { key: plan.key, name: plan.name, ...plan, storedLinks: fmt(plan.storedLinks), redirectsPerMonth: fmt(plan.redirectsPerMonth) }, usage: { stored: links.length, active, trashed, limit: plan.storedLinks === Infinity ? 'Unlimited' : plan.storedLinks, usageText: `${links.length} / ${plan.storedLinks === Infinity ? 'Unlimited' : plan.storedLinks} stored links (${active} active + ${trashed} in Trash)` }, comparison: comparisonRows() });
});
// Demo / future upgrade hook: change the plan field in one place only.
// No payment is taken in v2; buttons in the membership dialog call this.
router.post('/', auth.requireAuth, (req, res) => {
  const plan = String((req.body || {}).plan || '').toLowerCase();
  if (!PLAN_KEYS.includes(plan)) return res.status(400).json({ error: 'সঠিক প্ল্যান দিন: free, standard বা vip।' });
  const users = store.getUsers();
  const user = users.find(u => u.id === req.session.userId);
  if (!user) return res.status(401).json({ error: 'লগইন করা হয়নি।' });
  user.plan = plan; store.saveUsers(users);
  res.json({ ok: true, plan: planOf(user).name, key: plan });
});
module.exports = router;
