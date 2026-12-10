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
// Membership as the admin / user sees it: exactly 3 options.
// "Premium" IS Digital Standard (same limits, friendlier name); "VIP"
// is QR VIP. The internal plan key stays 'standard' for Premium —
// normalizePlanKey() below converts between the two everywhere.
// Access role (Editor / Viewer) is a SEPARATE thing (see src/auth.js)
// and is never mixed into membership.
const MEMBERSHIP_OPTIONS = [
  { key: 'free', planKey: 'free', label: 'Free', bn: 'ফ্রি' },
  { key: 'premium', planKey: 'standard', label: 'Premium — Digital Standard', bn: 'প্রিমিয়াম' },
  { key: 'vip', planKey: 'vip', label: 'VIP — QR VIP', bn: 'ভিআইপি' },
];
// Accept 'premium' (and a few spellings) wherever a plan is given and
// map it to the internal key 'standard'. Returns null when unknown.
function normalizePlanKey(v) {
  const s = String(v || '').trim().toLowerCase().replace(/[\s_]+/g, '');
  if (s === 'free') return 'free';
  if (s === 'premium' || s === 'standard' || s === 'digitalstandard') return 'standard';
  if (s === 'vip' || s === 'qrvip') return 'vip';
  return null;
}
function membershipKey(user) {
  const k = planOf(user).key;
  return k === 'standard' ? 'premium' : k;
}
function membershipLabel(mKey) {
  const o = MEMBERSHIP_OPTIONS.find(x => x.key === mKey);
  return o ? o.label : mKey;
}
// QR VIP is an add-on: it requires Premium (Digital Standard) first.
// Returns a Bengali error string when the change is not allowed, else null.
function vipGuardError(user, toPlanKey) {
  if (toPlanKey !== 'vip') return null;
  const cur = planOf(user).key;
  if (cur === 'standard' || cur === 'vip') return null;
  return 'QR VIP নিতে হলে আগে Premium (Digital Standard) লাগবে। প্রথমে Premium-এ যান, তারপর VIP নেওয়া যাবে।';
}
// A user's effective plan tier is their membership role. The admin sets
// it (memberRole, kept in sync with plan) — the user can never set it
// themself. memberRole wins when present so an admin-set role can never
// be bypassed by a stale plan field.
function planOf(user) {
  const key = (user && (user.memberRole || user.plan)) || 'free';
  return PLANS[key] || PLANS.free;
}
// Role-based permission check — THE server-side gate. Every restricted
// action must ask here (never trust the client/UI). Returns true only
// when the user's role allows the action.
// Actions: 'bulk', 'folders', 'customAlias', 'svg', 'qrZipSvg'
function can(user, action) {
  const plan = planOf(user);
  if (action === 'bulk') return !!plan.bulk;
  if (action === 'folders') return !!plan.folders;
  if (action === 'customAlias') return !!plan.customAlias;
  if (action === 'svg' || action === 'qrZipSvg') return plan.qr !== 'PNG only';
  return false;
}
function cannotMsg(action) {
  const msgs = {
    bulk: 'তোমার রোলে Bulk create নেই। প্ল্যান বদলের অনুরোধ অ্যাডমিনকে পাঠান।',
    folders: 'তোমার রোলে ফোল্ডার নেই। প্ল্যান বদলের অনুরোধ অ্যাডমিনকে পাঠান।',
    customAlias: 'তোমার রোলে Custom alias নেই। প্ল্যান বদলের অনুরোধ অ্যাডমিনকে পাঠান।',
    svg: 'তোমার রোলে শুধু PNG ডাউনলোড করা যায়। SVG পেতে প্ল্যান বদলের অনুরোধ অ্যাডমিনকে পাঠান।',
  };
  return msgs[action] || 'তোমার রোলে এই কাজটি করা যায় না।';
}
// QR Studio daily limit: Free = PLANS.free.dailyCap (10/day), Premium
// (Digital Standard) and VIP = unlimited (null). The number lives here
// only — never hard-code it in the studio route.
function studioDailyLimit(user) {
  const plan = planOf(user);
  return (plan.dailyCap === null || plan.dailyCap === undefined) ? null : plan.dailyCap;
}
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
module.exports = { PLANS, PLAN_KEYS, MEMBERSHIP_OPTIONS, normalizePlanKey, membershipKey, membershipLabel, vipGuardError, planOf, planLabel, comparisonRows, fmt, can, cannotMsg, studioDailyLimit };
