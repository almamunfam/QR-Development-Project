// src/plans.js — THE ONLY place plan limits live.
// Every other module must ask here (canCreate, canBulk, canCustomAlias,
// canFolders, canSvg, checkRedirect) instead of hard-coding a limit.
// Plans exactly as observed on Favorite Web (2026-12-05).
const PLANS = {
  free: {
    key: 'free', name: 'Free',
    storedLinks: 10, redirectsPerMonth: 300,
    bulk: false, customAlias: false, folders: false,
    approval: 'Required', qr: 'PNG only', dailyCap: 10,
  },
  standard: {
    key: 'standard', name: 'Digital Standard',
    storedLinks: 1000, redirectsPerMonth: Infinity,
    bulk: true, customAlias: true, folders: true,
    approval: 'Safe URLs only', qr: 'PNG+SVG', dailyCap: null,
  },
  vip: {
    key: 'vip', name: 'QR VIP',
    storedLinks: Infinity, redirectsPerMonth: Infinity,
    bulk: true, customAlias: true, folders: true,
    approval: 'Safe URLs only', qr: 'PNG+SVG', dailyCap: null,
    price: '৳2,000 for 30 days',
    note: 'QR VIP is an add-on for your existing membership. Get unlimited stored links and faster review of new URLs.',
  },
};
const PLAN_KEYS = Object.keys(PLANS);
function planOf(user) { return PLANS[(user && user.plan) || 'free'] || PLANS.free; }
function planLabel(n) { return n === Infinity ? 'Unlimited' : String(n); }
// rows for the comparison table in the membership dialog
function comparisonRows() {
  const rows = [
    ['Stored links', '10', '1,000', 'Unlimited'],
    ['Redirects / month', '300', 'Unlimited', 'Unlimited'],
    ['Bulk creation', 'Not allowed', 'Included', 'Included'],
    ['Custom alias', 'Random only', 'Included', 'Included'],
    ['Folders', 'No folders', 'Included', 'Included'],
    ['Manual approval', 'Required', 'Safe URLs only', 'Safe URLs only'],
    ['QR download', 'PNG only', 'PNG+SVG', 'PNG+SVG'],
    ['Daily cap', '10', 'No daily cap', 'No daily cap'],
  ];
  return rows;
}
function fmt(n) { return n === Infinity ? 'Unlimited' : String(n); }
module.exports = { PLANS, PLAN_KEYS, planOf, planLabel, comparisonRows, fmt };
