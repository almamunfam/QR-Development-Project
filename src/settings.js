// src/settings.js — Website Theme / site-wide customization settings.
// One responsibility: the settings model + validation. Stored in
// data/settings.json (auto-created with these defaults). The defaults
// match the current dark-teal theme exactly, so nothing visually changes
// until an admin saves a new theme.
// Safety: font families come from a fixed allowlist of plain font stacks
// only — no arbitrary CSS is ever accepted or stored, so a setting value
// can never inject CSS/JS. Colours must be #rrggbb hex, sizes are
// clamped to sane ranges, all with Bengali error messages.
const store = require('./store');

// Font stacks the admin may pick from (key = what is stored, stack = the
// CSS value actually used). No webfonts are loaded — these are all
// system fonts, so the site works offline exactly as before.
const FONT_OPTIONS = [
  { key: 'system', label: 'System (ডিফল্ট)', stack: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
  { key: 'arial', label: 'Arial', stack: 'Arial, Helvetica, sans-serif' },
  { key: 'verdana', label: 'Verdana', stack: 'Verdana, Geneva, sans-serif' },
  { key: 'georgia', label: 'Georgia (serif)', stack: 'Georgia, "Times New Roman", serif' },
  { key: 'times', label: 'Times New Roman (serif)', stack: '"Times New Roman", Times, serif' },
  { key: 'courier', label: 'Courier New (monospace)', stack: '"Courier New", Courier, monospace' },
  { key: 'tahoma', label: 'Tahoma', stack: 'Tahoma, Geneva, sans-serif' },
];
const FONT_KEYS = FONT_OPTIONS.map(f => f.key);
function fontStack(key) {
  const f = FONT_OPTIONS.find(x => x.key === key);
  return f ? f.stack : FONT_OPTIONS[0].stack;
}

const DEFAULT_SETTINGS = {
  // Theme colours (portfolio palette: deep navy + indigo/violet/sky).
  accentColor: '#6366f1',
  backgroundColor: '#090d16',
  cardColor: '#161f33',
  textColor: '#f8fafc',
  mutedColor: '#a8b3c7',
  // Headings.
  headingFontFamily: 'system',
  headingFontSize: 22,
  headingFontWeight: 700,
  headingFontStyle: 'normal',
  // Paragraph / body text.
  bodyFontFamily: 'system',
  bodyFontSize: 15,
  bodyLineHeight: 1.5,
  // Buttons.
  buttonBackgroundColor: '#4f46e5',
  buttonTextColor: '#ffffff',
  buttonFontSize: 14,
  buttonFontFamily: 'system',
  buttonBorderRadius: 12,
};

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
function isHex(v) { return typeof v === 'string' && HEX_RE.test(v.trim()); }
function normHex(v) { return v.trim().toLowerCase(); }
function isIntIn(v, min, max) {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max;
}
function isNumIn(v, min, max) {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max;
}

// Validate a (possibly partial) settings object. Returns
// { settings, errors } where settings is the full merged result and
// errors is a list of Bengali messages (empty = valid). Unknown fields
// are ignored; invalid fields fall back to the current value and are
// reported, so a bad value can never be saved.
function validateSettings(input, current) {
  const base = { ...DEFAULT_SETTINGS, ...(current || {}) };
  const out = { ...base };
  const errors = [];
  const b = input && typeof input === 'object' ? input : {};

  const colourFields = ['accentColor', 'backgroundColor', 'cardColor', 'textColor', 'mutedColor', 'buttonBackgroundColor', 'buttonTextColor'];
  for (const f of colourFields) {
    if (b[f] === undefined) continue;
    if (isHex(b[f])) out[f] = normHex(b[f]);
    else errors.push(`${f} সঠিক রং হতে হবে, যেমন #14b8a6।`);
  }
  const fontFields = ['headingFontFamily', 'bodyFontFamily', 'buttonFontFamily'];
  for (const f of fontFields) {
    if (b[f] === undefined) continue;
    if (FONT_KEYS.includes(String(b[f]))) out[f] = String(b[f]);
    else errors.push(`${f}-এ শুধু দেওয়া ফন্টগুলোর একটা বেছে নেওয়া যায়।`);
  }
  const intFields = [
    ['headingFontSize', 16, 48, 'হেডিং ফন্ট সাইজ ১৬ থেকে ৪৮ px-এর মধ্যে হতে হবে।'],
    ['bodyFontSize', 12, 24, 'প্যারাগ্রাফ ফন্ট সাইজ ১২ থেকে ২৪ px-এর মধ্যে হতে হবে।'],
    ['buttonFontSize', 12, 24, 'বাটন ফন্ট সাইজ ১২ থেকে ২৪ px-এর মধ্যে হতে হবে।'],
    ['buttonBorderRadius', 0, 24, 'বাটনের গোল কোণ (border radius) ০ থেকে ২৪ px-এর মধ্যে হতে হবে।'],
  ];
  for (const [f, min, max, msg] of intFields) {
    if (b[f] === undefined) continue;
    if (isIntIn(b[f], min, max)) out[f] = Number(b[f]);
    else errors.push(msg);
  }
  if (b.bodyLineHeight !== undefined) {
    if (isNumIn(b.bodyLineHeight, 1.0, 2.5)) out.bodyLineHeight = Number(b.bodyLineHeight);
    else errors.push('লাইনের ফাঁক (line height) ১.০ থেকে ২.৫-এর মধ্যে হতে হবে।');
  }
  if (b.headingFontWeight !== undefined) {
    if ([400, 500, 600, 700, 800].includes(Number(b.headingFontWeight))) out.headingFontWeight = Number(b.headingFontWeight);
    else errors.push('হেডিংয়ের ওজন (weight) 400, 500, 600, 700 বা 800 হতে হবে।');
  }
  if (b.headingFontStyle !== undefined) {
    if (['normal', 'italic'].includes(String(b.headingFontStyle))) out.headingFontStyle = String(b.headingFontStyle);
    else errors.push("হেডিংয়ের স্টাইল 'normal' বা 'italic' হতে হবে।");
  }
  return { settings: out, errors };
}

function getSettings() {
  const raw = store.getSettings();
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
  const { settings } = validateSettings(raw, null);
  return settings;
}

function saveSettings(input) {
  const current = getSettings();
  const { settings, errors } = validateSettings(input, current);
  if (errors.length) return { ok: false, errors, settings: current };
  store.saveSettings(settings);
  return { ok: true, errors: [], settings };
}

function resetSettings() {
  const settings = { ...DEFAULT_SETTINGS };
  store.saveSettings(settings);
  return settings;
}

module.exports = { DEFAULT_SETTINGS, FONT_OPTIONS, FONT_KEYS, fontStack, validateSettings, getSettings, saveSettings, resetSettings };
