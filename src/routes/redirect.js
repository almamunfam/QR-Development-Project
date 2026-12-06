// src/routes/redirect.js — GET /r/:alias only.
// Plan allowance is checked on every redirect (src/plans.js rules):
// Free: daily cap 10 per owner + 300 redirects/month per owner.
const express = require('express');
const router = express.Router();
const store = require('../store');
const { planOf } = require('../plans');
const { logActivity } = require('../activity');

function notFound(res, alias) {
  return res.status(404).send(`<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><title>লিংক পাওয়া যায়নি</title><style>body{font-family:system-ui,sans-serif;text-align:center;padding:60px 20px}h1{font-size:22px}</style></head><body><h1>😕 এই লিংকটি পাওয়া যায়নি</h1><p>Alias <b>${alias}</b> দিয়ে কোনো লিংক নেই, অথবা এটি মুছে ফেলা হয়েছে।</p><a href="/">হোমে ফিরে যান</a></body></html>`);
}
router.get('/:alias', (req, res) => {
  const links = store.getLinks();
  const link = links.find(l => l.alias === req.params.alias && !l.trash);
  if (!link) return notFound(res, req.params.alias);
  const user = store.getUsers().find(u => u.id === link.userId);
  const plan = planOf(user);
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);
  const stats = store.getStats();
  stats.daily[today] = stats.daily[today] || {};
  stats.monthly[month] = stats.monthly[month] || {};
  const daily = stats.daily[today][link.userId] || 0;
  const monthly = stats.monthly[month][link.userId] || 0;
  if (plan.dailyCap != null && daily >= plan.dailyCap) {
    return res.status(403).send(`<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><title>লিমিট শেষ</title></head><body style="font-family:system-ui;text-align:center;padding:60px 20px"><h1>আজকের রিডাইরেক্ট লিমিট শেষ</h1><p>Free প্ল্যানে দিনে ${plan.dailyCap}টি রিডাইরেক্ট করা যায়। আগামীকাল আবার চেষ্টা করুন, অথবা Digital Standard নিন।</p><a href="/">হোমে ফিরে যান</a></body></html>`);
  }
  if (plan.redirectsPerMonth !== Infinity && monthly >= plan.redirectsPerMonth) {
    return res.status(403).send(`<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><title>লিমিট শেষ</title></head><body style="font-family:system-ui;text-align:center;padding:60px 20px"><h1>এই মাসের রিডাইরেক্ট লিমিট শেষ</h1><p>Free প্ল্যানে মাসে ${plan.redirectsPerMonth}টি রিডাইরেক্ট করা যায়।</p><a href="/">হোমে ফিরে যান</a></body></html>`);
  }
  stats.daily[today][link.userId] = daily + 1;
  stats.monthly[month][link.userId] = monthly + 1;
  store.saveStats(stats);
  link.scans = (link.scans || 0) + 1;
  link.updatedAt = new Date().toISOString();
  store.saveLinks(links);
  // Scan count only — no IP or visitor data is logged.
  logActivity(user, 'scan', `QR স্ক্যান: ${link.label} (${link.alias})`);
  res.redirect(302, link.destination);
});
module.exports = router;
