// Dynamic QR Manager — frontend
const $ = s => document.querySelector(s);
let mode = 'login'; // login | signup
let inTrash = false;
let currentLinks = [];

function showMsg(el, text, kind) {
  el.textContent = text; el.className = 'msg' + (kind ? ' ' + kind : ''); el.classList.remove('hidden');
}
function hideMsg(el) { el.classList.add('hidden'); }

async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'কিছু একটা ভুল হয়েছে।');
  return data;
}

// ---- Auth ----
function setMode(m) {
  mode = m;
  $('#tabLogin').classList.toggle('active', m === 'login');
  $('#tabSignup').classList.toggle('active', m === 'signup');
  $('#nameLabel').classList.toggle('hidden', m === 'login');
  $('#authSubmit').textContent = m === 'login' ? 'লগইন করুন' : 'অ্যাকাউন্ট বানান';
}
$('#tabLogin').onclick = () => setMode('login');
$('#tabSignup').onclick = () => setMode('signup');

$('#authForm').onsubmit = async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const body = { email: fd.get('email'), password: fd.get('password') };
  if (mode === 'signup') body.name = fd.get('name');
  try {
    const d = await api(mode === 'login' ? '/api/auth/login' : '/api/auth/signup',
      { method: 'POST', body: JSON.stringify(body) });
    showMsg($('#authMsg'), 'স্বাগতম, ' + (d.user.name || d.user.email) + '!', 'ok');
    await loadMe();
  } catch (err) { showMsg($('#authMsg'), err.message, 'error'); }
};

$('#logoutBtn').onclick = async () => {
  await fetch('/api/auth/logout', { method: 'POST' });
  location.reload();
};

async function loadMe() {
  try {
    const d = await api('/api/auth/me');
    $('#userEmail').textContent = d.user.email;
    $('#userBox').classList.remove('hidden');
    $('#authView').classList.add('hidden');
    $('#dashView').classList.remove('hidden');
    await loadFolders(); await loadLinks();
  } catch {
    $('#authView').classList.remove('hidden');
    $('#dashView').classList.add('hidden');
  }
}

// ---- Create / Bulk ----
$('#tabSingle').onclick = () => {
  $('#tabSingle').classList.add('active'); $('#tabBulk').classList.remove('active');
  $('#createForm').classList.remove('hidden'); $('#bulkForm').classList.add('hidden');
};
$('#tabBulk').onclick = () => {
  $('#tabBulk').classList.add('active'); $('#tabSingle').classList.remove('active');
  $('#bulkForm').classList.remove('hidden'); $('#createForm').classList.add('hidden');
};

$('#createForm').onsubmit = async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    const d = await api('/api/links', { method: 'POST', body: JSON.stringify(Object.fromEntries(fd)) });
    showMsg($('#formMsg'), 'হয়ে গেছে! Short link: ' + d.link.shortUrl, 'ok');
    e.target.reset(); await loadFolders(); await loadLinks();
  } catch (err) { showMsg($('#formMsg'), err.message, 'error'); }
};

$('#bulkForm').onsubmit = async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    const d = await api('/api/links/bulk', { method: 'POST', body: JSON.stringify(Object.fromEntries(fd)) });
    showMsg($('#formMsg'), `${d.created}টা বানানো হয়েছে, ${d.skipped}টা লাইন বাদ গেছে।`, 'ok');
    e.target.reset(); await loadFolders(); await loadLinks();
  } catch (err) { showMsg($('#formMsg'), err.message, 'error'); }
};

// ---- List ----
async function loadFolders() {
  const d = await api('/api/folders');
  const sel = $('#folderFilter');
  sel.innerHTML = '<option value="">সব ফোল্ডার</option>' + d.folders.map(f => `<option>${f}</option>`).join('');
}
async function loadLinks() {
  const q = new URLSearchParams({
    search: $('#searchInput').value,
    folder: $('#folderFilter').value,
    trash: inTrash ? '1' : '0'
  });
  const d = await api('/api/links?' + q);
  currentLinks = d.links;
  $('#trashToggle').textContent = inTrash ? '← আমার লিংকগুলো দেখুন' : '🗑️ Trash দেখুন';
  const body = $('#linksBody');
  $('#emptyMsg').classList.toggle('hidden', d.links.length > 0);
  body.innerHTML = d.links.map(l => `
    <tr>
      <td><a href="${l.shortUrl}" target="_blank" rel="noopener">${l.shortUrl}</a><br>
        <button class="btn" onclick="copyLink('${l.shortUrl}')">📋 কপি</button></td>
      <td>${esc(l.label)}</td>
      <td><a href="${esc(l.destination)}" target="_blank" rel="noopener">${esc(l.destination)}</a></td>
      <td>${esc(l.folder || '—')}</td>
      <td><b>${l.scans}</b></td>
      <td>${new Date(l.createdAt).toLocaleDateString('bn-BD')}</td>
      <td><div class="actions">
        ${inTrash
          ? `<button class="btn" onclick="restoreLink('${l.id}')">↩️ Restore</button>
             <button class="btn btn-danger" onclick="permanentDelete('${l.id}')">চিরতরে মুছুন</button>`
          : `<button class="btn" onclick="showQR('${l.id}')">QR দেখুন</button>
             <button class="btn" onclick="editLink('${l.id}')">✏️ এডিট</button>
             <a class="btn" href="/api/links/${l.id}/qr.png" download>PNG</a>
             <a class="btn" href="/api/links/${l.id}/qr.svg" download>SVG</a>
             <button class="btn btn-danger" onclick="trashLink('${l.id}')">🗑️ মুছুন</button>`}
      </div></td>
    </tr>`).join('');
}
function esc(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

$('#searchInput').oninput = () => loadLinks();
$('#folderFilter').onchange = () => loadLinks();
$('#trashToggle').onclick = () => { inTrash = !inTrash; loadLinks(); };
$('#exportBtn').onclick = () => { window.location = '/api/links/export'; };

window.copyLink = async url => {
  try { await navigator.clipboard.writeText(url); alert('কপি হয়েছে: ' + url); }
  catch { prompt('কপি করুন:', url); }
};
window.trashLink = async id => {
  if (!confirm('লিংকটি Trash-এ পাঠাবেন? QR আর কাজ করবে না, তবে Restore করা যাবে।')) return;
  await api('/api/links/' + id, { method: 'DELETE' }); await loadLinks();
};
window.restoreLink = async id => { await api('/api/links/' + id + '/restore', { method: 'POST' }); await loadLinks(); };
window.permanentDelete = async id => {
  if (!confirm('চিরতরে মুছে ফেলবেন? এটা আর ফেরানো যাবে না।')) return;
  await api('/api/links/' + id + '/permanent', { method: 'DELETE' }); await loadLinks();
};

// ---- QR modal ----
window.showQR = id => {
  const l = currentLinks.find(x => x.id === id); if (!l) return;
  $('#qrTitle').textContent = l.label;
  $('#qrImg').src = '/api/links/' + id + '/qr.png';
  $('#qrUrl').textContent = l.shortUrl;
  $('#qrPng').href = '/api/links/' + id + '/qr.png';
  $('#qrSvg').href = '/api/links/' + id + '/qr.svg';
  $('#qrModal').classList.remove('hidden');
};
$('#qrClose').onclick = () => $('#qrModal').classList.add('hidden');

// ---- Edit modal ----
window.editLink = id => {
  const l = currentLinks.find(x => x.id === id); if (!l) return;
  const f = $('#editForm');
  f.id.value = l.id; f.label.value = l.label; f.destination.value = l.destination; f.folder.value = l.folder || '';
  hideMsg($('#editMsg'));
  $('#editModal').classList.remove('hidden');
};
$('#editClose').onclick = () => $('#editModal').classList.add('hidden');
$('#editForm').onsubmit = async e => {
  e.preventDefault();
  const fd = new FormData(e.target);
  try {
    await api('/api/links/' + fd.get('id'), {
      method: 'PUT',
      body: JSON.stringify({ label: fd.get('label'), destination: fd.get('destination'), folder: fd.get('folder') })
    });
    $('#editModal').classList.add('hidden'); await loadLinks();
  } catch (err) { showMsg($('#editMsg'), err.message, 'error'); }
};

loadMe();
