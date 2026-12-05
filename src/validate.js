// src/validate.js — URL safety stub (no external service in v2).
// Blocks adult / malicious / disguised-shortener patterns by a simple
// blocklist. Safe URLs are Available immediately; anything matching the
// blocklist (or unparseable) is marked "Waiting for review".
const BLOCKED_HOSTS = [
  'bit.ly', 'tinyurl.com', 'goo.gl', 't.co', 'is.gd', 'buff.ly', 'ow.ly',
  'shorturl.at', 'cutt.ly', 'rebrand.ly', 'shorte.st', 'adf.ly',
];
const BLOCKED_WORDS = [
  'porn', 'xxx', 'sex', 'adult', 'casino', 'betting', 'malware', 'phishing',
  'free-money', 'crypto-giveaway', 'crack', 'keygen',
];
function isValidUrl(u) {
  try { const x = new URL(String(u).trim()); return x.protocol === 'http:' || x.protocol === 'https:'; } catch { return false; }
}
function checkUrl(destination) {
  const url = String(destination || '').trim();
  if (!isValidUrl(url)) return { safe: false, reason: 'সঠিক URL নয়।' };
  let host = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch { return { safe: false, reason: 'সঠিক URL নয়।' }; }
  if (BLOCKED_HOSTS.some(h => host === h || host.endsWith('.' + h))) {
    return { safe: false, reason: 'Disguised shortener URLs are not allowed.' };
  }
  const hay = (host + ' ' + url).toLowerCase();
  const bad = BLOCKED_WORDS.find(w => hay.includes(w));
  if (bad) return { safe: false, reason: `Blocked content (${bad}). Adult, malicious and disguised shortener URLs are not allowed.` };
  return { safe: true, reason: '' };
}
function availabilityFor(destination) {
  return checkUrl(destination).safe ? 'Available' : 'Waiting for review';
}
module.exports = { isValidUrl, checkUrl, availabilityFor, BLOCKED_HOSTS, BLOCKED_WORDS };
