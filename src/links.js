// src/links.js — link service (slug rules, duplicates, creation).
// This is the QR core: future features must NOT edit this file to add
// themselves; they add a new module/route and call these functions.
const crypto = require('crypto');
const store = require('./store');
const { ALIAS_RE, BULK_MAX_ROWS } = require('./config');
const { planOf } = require('./plans');
const { isValidUrl, availabilityFor } = require('./validate');

function slugifyLabel(label) {
  const s = String(label || '').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s; // '' when the label has no Latin letters (e.g. Bengali)
}
function randomCode(links) {
  for (let i = 0; i < 20; i++) {
    const a = crypto.randomBytes(4).toString('hex');
    if (!links.some(l => l.alias === a)) return a;
  }
  return 'qr-' + Date.now().toString(36);
}
// English label -> clean slug; other labels -> random code.
// A custom alias (5-48 [a-z0-9_-]) is used as-is when the plan allows it.
function aliasForLabel(label, links, customAlias, allowCustom) {
  const a = String(customAlias || '').trim().toLowerCase();
  if (a && allowCustom) return a; // validated by caller
  if (a && !allowCustom) { /* Free: Random only — ignore custom alias */ }
  const slug = slugifyLabel(label);
  if (slug) {
    let base = slug.slice(0, 48);
    if (base.length < 5) base = base + '-' + crypto.randomBytes(2).toString('hex');
    if (!links.some(l => l.alias === base)) return base;
    for (let i = 2; i < 100; i++) {
      const cand = `${base.slice(0, 44)}-${i}`;
      if (!links.some(l => l.alias === cand)) return cand;
    }
  }
  return randomCode(links);
}
function isValidAlias(a) { return ALIAS_RE.test(String(a || '')); }
function shortUrl(req, alias) {
  const config = require('./config');
  const base = config.BASE_URL || `${req.protocol}://${req.get('host')}`;
  return `${base}/r/${alias}`;
}
function withShort(req, link) { return { ...link, shortUrl: shortUrl(req, link.alias) }; }
function csvEscape(v) {
  v = String(v == null ? '' : v);
  return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}
// Parse one bulk row. Accepts: title,destination,slug | title<TAB>destination<TAB>slug
// | Label | URL (legacy v1). Returns {label,destination,alias} or {error,lineNo}.
function parseBulkRow(raw, lineNo) {
  const line = String(raw || '').trim();
  if (!line) return null;
  let parts;
  if (line.includes('|') && !line.includes(',')) parts = line.split('|').map(s => s.trim());
  else if (line.includes('\t')) parts = line.split('\t').map(s => s.trim());
  else parts = splitCsvLine(line).map(s => s.trim());
  const label = parts[0] || '';
  const destination = parts[1] || '';
  const alias = parts[2] || '';
  if (!label || !destination) return { error: 'লেবেল বা Destination খালি।', lineNo };
  if (!isValidUrl(destination)) return { error: 'সঠিক Destination URL নয়।', lineNo };
  if (alias && !isValidAlias(alias)) return { error: 'Alias ৫–৪৮ অক্ষরের হতে হবে (a-z, 0-9, -, _)', lineNo };
  return { label, destination, alias };
}
// Minimal CSV line splitter honouring double quotes.
function splitCsvLine(line) {
  const out = []; let cur = ''; let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (inQ && line[i + 1] === '"') { cur += '"'; i++; } else inQ = !inQ; }
    else if (c === ',' && !inQ) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map(s => s.replace(/^"(.*)"$/, '$1'));
}
function isHeaderRow(line) {
  const l = String(line || '').trim().toLowerCase();
  return l.startsWith('title,') || l.startsWith('title\t') || l.startsWith('label,') || l.startsWith('label |')
    || /^title,destination/.test(l) || /^label,destination/.test(l);
}
// Shared bulk engine used by paste AND CSV import (same rules, same summary).
// Returns {created, skippedDuplicates, invalid:[{lineNo,error,line}], links:[...]}
function createBulk(user, rows, folder, req) {
  const plan = planOf(user);
  if (!plan.bulk) return { error: 'তোমার Free প্ল্যানে Bulk create নেই। Digital Standard নিলে Bulk পাবে।', status: 403 };
  const links = store.getLinks();
  const mine = links.filter(l => l.userId === user.id);
  const storedCount = mine.length; // active + Trash count toward the limit
  if (storedCount >= plan.storedLinks) return { error: `তোমার প্ল্যানে আর লিংক বানানো যাবে না (${storedCount} / ${planLabel(plan.storedLinks)})।`, status: 403 };
  const room = plan.storedLinks === Infinity ? BULK_MAX_ROWS : Math.min(BULK_MAX_ROWS, plan.storedLinks - storedCount);
  const created = []; let skippedDuplicates = 0; const invalid = [];
  const seenLabelDest = new Set(mine.map(l => `${l.label.toLowerCase()}|${l.destination}`));
  const seenAlias = new Set(links.map(l => l.alias));
  for (let i = 0; i < rows.length && created.length < room; i++) {
    const raw = rows[i]; const lineNo = i + 1;
    if (!String(raw || '').trim()) continue;
    if (i === 0 && isHeaderRow(raw)) continue; // header row optional, skipped
    const parsed = parseBulkRow(raw, lineNo);
    if (!parsed) continue;
    if (parsed.error) { invalid.push({ lineNo, line: String(raw).slice(0, 120), error: parsed.error }); continue; }
    const key = `${parsed.label.toLowerCase()}|${parsed.destination}`;
    if (seenLabelDest.has(key)) { skippedDuplicates++; continue; }
    let alias = parsed.alias;
    if (alias) { if (seenAlias.has(alias)) { skippedDuplicates++; continue; } }
    else alias = aliasForLabel(parsed.label, links, '', plan.customAlias);
    const link = {
      id: crypto.randomUUID(), userId: user.id,
      label: parsed.label, destination: parsed.destination.trim(),
      alias, folder: String(folder || '').trim(),
      scans: 0, trash: false, availability: availabilityFor(parsed.destination),
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    links.push(link); created.push(withShort(req, link));
    seenLabelDest.add(key); seenAlias.add(alias);
  }
  store.saveLinks(links);
  return { created, skippedDuplicates, invalid, links: created };
}
function planLabel(n) { return n === Infinity ? 'Unlimited' : String(n); }
module.exports = { slugifyLabel, randomCode, aliasForLabel, isValidAlias, shortUrl, withShort, csvEscape, parseBulkRow, splitCsvLine, isHeaderRow, createBulk };
