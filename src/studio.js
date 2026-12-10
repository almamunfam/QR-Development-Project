// src/studio.js — QR Studio (static QR only): content encoding + daily usage
// + rendering all formats at once.
// Static QR: no short link, no link record, no scan tracking, no redirect.
// Usage lives in its own file data/studio_usage.json —
// { "YYYY-MM-DD": { userId: n } } — deliberately NOT in src/store.js, so
// Studio usage stays isolated from the dynamic-link store.
// src/links.js and src/qr.js are never touched by Studio.
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./config');
const { PNG } = require('pngjs');
const jpeg = require('jpeg-js');
const qr = require('./qr');
const FILE = path.join(DATA_DIR, 'studio_usage.json');

function todayKey(d) {
  const t = d || new Date();
  return t.toISOString().slice(0, 10);
}
function load() {
  try {
    if (!fs.existsSync(FILE)) { fs.writeFileSync(FILE, JSON.stringify({}, null, 2)); return {}; }
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (e) { console.error('studio usage load error', e.message); return {}; }
}
function save(data) { fs.writeFileSync(FILE, JSON.stringify(data, null, 2)); }
function usedToday(userId, dateKey) {
  const data = load();
  const day = data[dateKey || todayKey()] || {};
  return day[userId] || 0;
}
function increment(userId) {
  const data = load();
  const key = todayKey();
  data[key] = data[key] || {};
  data[key][userId] = (data[key][userId] || 0) + 1;
  save(data);
  return data[key][userId];
}
// Content encoding. URL: "https://" is added when no scheme is given,
// then it must be a valid http(s) URL. Text: as-is, max 2000 chars.
// Returns {content} or {error} (Bengali).
function encodeContent(type, raw) {
  const text = String(raw || '').trim();
  if (!text) return { error: type === 'url' ? 'URL লিখুন।' : 'লেখা লিখুন।' };
  if (type === 'text') {
    if (text.length > 2000) return { error: 'লেখা সর্বোচ্চ ২০০০ অক্ষর হতে পারে।' };
    return { content: text };
  }
  let url = text;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = 'https://' + url;
  let parsed;
  try { parsed = new URL(url); } catch { return { error: 'সঠিক URL দিন, যেমন https://example.com।' }; }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { error: 'শুধু http:// বা https:// URL দেওয়া যায়।' };
  // Hostname must look like a real host — plain "ht!tp" style garbage
  // parses as a URL but is not a usable address. Allow a domain,
  // localhost, an IPv4 address, or an IPv6 literal.
  const host = parsed.hostname;
  const okHost = host === 'localhost'
    || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)
    || /^\[[0-9a-fA-F:]+\]$/.test(host)
    || /^[a-z0-9-]+(\.[a-z0-9-]+)*$/i.test(host);
  if (!okHost) return { error: 'সঠিক URL দিন, যেমন https://example.com।' };
  return { content: parsed.toString() };
}
// JPG from a PNG buffer: decode with pngjs (already a dependency) and
// encode with jpeg-js (pure JS, no native build). The PNG buffer from
// src/qr.js is RGBA 8-bit, which is exactly what jpeg-js wants.
// Quality 90 keeps the QR edges crisp while staying small.
function pngToJpeg(pngBuf, quality) {
  const png = PNG.sync.read(pngBuf);
  const encoded = jpeg.encode({ data: png.data, width: png.width, height: png.height }, quality || 90);
  return encoded.data;
}
// Render one QR content in ALL formats at once, so a later download never
// has to generate (and count) the same QR again. Returns data URLs:
// { png, jpg, svg } — svg is null when the plan does not allow SVG
// (Free = PNG only; the caller asks src/plans.js via can(user,'svg')).
async function renderAll(content, design, svgAllowed) {
  const pngBuf = await qr.pngBuffer(content, design);
  const jpgBuf = pngToJpeg(pngBuf);
  let svg = null;
  if (svgAllowed) {
    const svgText = await qr.svgString(content, design);
    svg = 'data:image/svg+xml;base64,' + Buffer.from(svgText, 'utf8').toString('base64');
  }
  return {
    png: 'data:image/png;base64,' + pngBuf.toString('base64'),
    jpg: 'data:image/jpeg;base64,' + jpgBuf.toString('base64'),
    svg,
  };
}
module.exports = { todayKey, usedToday, increment, encodeContent, pngToJpeg, renderAll };
