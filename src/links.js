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
// English label -> clean slug EXACTLY as the title (no -2/-3 suffix, ever);
// other labels -> random code. A custom alias (5-48 [a-z0-9_-]) is used
// as-is when the plan allows it. If the exact alias is already taken the
// caller must skip/reject the row — this function never invents a new one.
// A slug shorter than 5 chars cannot be a valid alias, so it falls back to
// a random code (same as a non-English label); it never gets a suffix.
function aliasForLabel(label, links, customAlias, allowCustom) {
  const a = String(customAlias || '').trim().toLowerCase();
  if (a && allowCustom) return a; // validated by caller
  if (a && !allowCustom) { /* Free: Random only — ignore custom alias */ }
  const slug = slugifyLabel(label);
  if (slug && slug.length >= 5) return slug.slice(0, 48);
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
// Strip a UTF-8 BOM (Excel-saved CSVs start with one) and surrounding space.
function cleanLine(raw) { return String(raw || '').replace(/^\uFEFF/, '').trim(); }
// Strip one pair of surrounding double quotes and un-escape "" -> ".
function unquote(s) {
  s = String(s || '').trim();
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) s = s.slice(1, -1).replace(/""/g, '"');
  return s.trim();
}
// Parse one bulk row. Accepts: title,destination,slug | title<TAB>destination<TAB>slug
// | Label | URL (legacy v1) | a bare URL on its own line (URL becomes the title).
// Quoted fields may contain commas. Returns {label,destination,alias},
// {error,lineNo} with a reason, or null for a blank line.
function parseBulkRow(raw, lineNo) {
  const line = cleanLine(raw);
  if (!line) return null;
  let parts;
  if (line.includes('\t')) parts = line.split('\t').map(unquote);
  else if (line.includes('|') && !line.includes(',')) parts = line.split('|').map(unquote);
  else parts = splitCsvLine(line).map(unquote);
  // Ignore trailing empty cells (e.g. "title,url," or "title,url,,").
  while (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();
  if (parts.length === 1) {
    // A single URL on its own line: the URL is both the title and the destination.
    if (isValidUrl(parts[0])) return { label: parts[0], destination: parts[0], alias: '' };
    return { error: 'একটাই ঘর আছে — লাইনটি title,destination,slug ফরম্যাটে লিখুন, অথবা শুধু একটা URL দিন।', lineNo };
  }
  if (parts.length > 3) {
    // Extra trailing columns are ignored: the app's own CSV export adds
    // folder, scans, availability, createdAt after title,destination,slug,
    // and an exported file must re-import cleanly. (A title with an unquoted
    // comma still fails below, because parts[1] won't be a valid URL.)
    parts = parts.slice(0, 3);
  }
  let label = parts[0] || '';
  let destination = parts[1] || '';
  const alias = parts[2] || '';
  // "https://example.com," — a URL in the first cell and nothing after it.
  if (!destination && isValidUrl(label)) destination = label;
  if (!destination) return { error: 'Destination URL খালি। ফরম্যাট: title,destination,slug', lineNo };
  if (!isValidUrl(destination)) return { error: 'সঠিক Destination URL নয় (http:// বা https:// দিয়ে শুরু হতে হবে)।', lineNo };
  if (!label) label = destination; // no title given: the URL becomes the title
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
  return out;
}
// Header row? e.g. title,destination,slug — with optional BOM, spaces,
// trailing comma, tab/pipe separator, or "label" instead of "title".
function isHeaderRow(line) {
  const l = cleanLine(line).toLowerCase().replace(/\s*([,\t|])\s*/g, '$1');
  return /^(title|label)([,\t|]|$)/.test(l);
}
// Shared bulk engine used by paste AND CSV import (same rules, same summary).
// DUPLICATE RULE (changed 2026-12-06, fixed again 2026-12-06 at Al's request):
// the SAME destination URL with DIFFERENT titles is ALLOWED — every title
// gets its own link + QR. But the alias is ALWAYS exactly the title's clean
// slug (or the custom alias as-is) — NO -2/-3 suffix is ever added. If that
// exact alias is already taken, the row is SKIPPED and counted in
// skippedDuplicates with its line number and reason "alias already exists"
// (also listed in `skipped`). To recreate a title, delete the old link first
// or use a different title. Al's flow: create many titles on one placeholder
// destination first, then edit each link's destination individually later.
// Returns {created, skippedDuplicates, skipped:[{lineNo,alias,error}],
//          invalid:[{lineNo,error,line}], links:[...], totalRows, truncated, note}
function createBulk(user, rows, folder, req) {
  const plan = planOf(user);
  if (!plan.bulk) return { error: 'তোমার Free প্ল্যানে Bulk create নেই। Digital Standard নিলে Bulk পাবে।', status: 403 };
  const links = store.getLinks();
  const mine = links.filter(l => l.userId === user.id);
  const storedCount = mine.length; // active + Trash count toward the limit
  if (storedCount >= plan.storedLinks) return { error: `তোমার প্ল্যানে আর লিংক বানানো যাবে না (${storedCount} / ${planLabel(plan.storedLinks)})।`, status: 403 };
  const room = plan.storedLinks === Infinity ? BULK_MAX_ROWS : Math.min(BULK_MAX_ROWS, plan.storedLinks - storedCount);
  const created = []; let skippedDuplicates = 0; const invalid = []; const skipped = [];
  const seenAlias = new Set(links.map(l => l.alias)); // alias is globally unique
  let totalRows = 0; let truncated = false; let note = '';
  let headerSeen = false;
  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i]; const lineNo = i + 1;
    if (!cleanLine(raw)) continue; // blank lines are ignored, not errors
    if (!headerSeen) {
      headerSeen = true;
      if (isHeaderRow(raw)) continue; // header row (anywhere first) is skipped
    }
    totalRows++;
    if (totalRows > BULK_MAX_ROWS) { truncated = true; continue; }
    if (created.length >= room) {
      note = `তোমার প্ল্যানে আর জায়গা নেই (${storedCount + created.length} / ${planLabel(plan.storedLinks)}) — বাকি সারিগুলো বানানো হয়নি।`;
      continue;
    }
    const parsed = parseBulkRow(raw, lineNo);
    if (!parsed) continue;
    if (parsed.error) { invalid.push({ lineNo, line: String(raw).slice(0, 120), error: parsed.error }); continue; }
    let alias = parsed.alias;
    if (alias) {
      // Exact duplicate custom alias is skipped (no numbered copy).
      if (seenAlias.has(alias)) { skippedDuplicates++; skipped.push({ lineNo, alias, error: 'alias already exists — এই নামের লিংক আগে থেকেই আছে' }); continue; }
    } else {
      // Generated alias: exactly the title's clean slug (or a random code
      // for a non-English / too-short label). If that exact alias is already
      // taken, skip the row — never create a -2/-3 numbered copy.
      alias = aliasForLabel(parsed.label, links, '', plan.customAlias);
      if (seenAlias.has(alias)) { skippedDuplicates++; skipped.push({ lineNo, alias, error: 'alias already exists — এই নামের লিংক আগে থেকেই আছে' }); continue; }
    }
    const link = {
      id: crypto.randomUUID(), userId: user.id,
      label: parsed.label, destination: parsed.destination.trim(),
      alias, folder: String(folder || '').trim(),
      scans: 0, trash: false, availability: availabilityFor(parsed.destination),
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    links.push(link); created.push(withShort(req, link));
    seenAlias.add(alias);
  }
  if (truncated && !note) note = `একবারে সর্বোচ্চ ${BULK_MAX_ROWS}টি সারি নেওয়া হয় — প্রথম ${BULK_MAX_ROWS}টি সারি প্রসেস করা হয়েছে, বাকিগুলো বাদ গেছে।`;
  store.saveLinks(links);
  return { created, skippedDuplicates, skipped, invalid, links: created, totalRows, truncated, note };
}
function planLabel(n) { return n === Infinity ? 'Unlimited' : String(n); }
module.exports = { slugifyLabel, randomCode, aliasForLabel, isValidAlias, shortUrl, withShort, csvEscape, parseBulkRow, splitCsvLine, isHeaderRow, createBulk };
