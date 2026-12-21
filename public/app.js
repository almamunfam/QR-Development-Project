// QR Generator v2 — frontend (tabs, folders, trash, bulk, CSV import, plans)
const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
let mode = 'login', view = 'home', inTrashView = false;
let currentLinks = [], trashLinks = [], folders = [], selected = new Set(), trashSelected = new Set();
let page = 1, totalPages = 1, totalLinks = 0, currentFolder = '', currentPlan = 'free';

function esc(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function showMsg(el,t,k){el.textContent=t;el.className='msg'+(k?' '+k:'');el.classList.remove('hidden');}
function hideMsg(el){el.classList.add('hidden');}
function toast(t){const e=$('#toast');e.textContent=t;e.classList.remove('hidden');setTimeout(()=>e.classList.add('hidden'),2500);}
async function api(path, opts={}){
  const r=await fetch(path,{headers:{'Content-Type':'application/json'},...opts});
  const data=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(data.error||'কিছু একটা ভুল হয়েছে।');
  return data;
}
function openModal(id){$('#'+id).classList.remove('hidden');}
function closeModal(id){$('#'+id).classList.add('hidden');}
document.addEventListener('click',e=>{const b=e.target.closest('[data-close]');if(b)closeModal(b.dataset.close);});
document.addEventListener('click',e=>{const t=e.target.closest('.toggle-head');if(!t)return;const body=document.getElementById(t.dataset.toggleTarget);if(!body)return;const open=t.getAttribute('aria-expanded')==='true';t.setAttribute('aria-expanded',String(!open));body.classList.toggle('hidden',open);});

// ---- Auth ----
function setMode(m){mode=m;$('#tabLogin').classList.toggle('active',m==='login');$('#tabSignup').classList.toggle('active',m==='signup');$('#nameLabel').classList.toggle('hidden',m==='login');$('#authSubmit').textContent=m==='login'?'লগইন করুন':'অ্যাকাউন্ট বানান';}
// Public home page helpers: open the separate login page, and back.
function goLogin(){setMode('login');$('#authView').classList.add('hidden');$('#loginView').classList.remove('hidden');window.scrollTo(0,0);}
function goSignup(){setMode('signup');$('#authView').classList.add('hidden');$('#loginView').classList.remove('hidden');window.scrollTo(0,0);}
function goPublic(){$('#loginView').classList.add('hidden');$('#authView').classList.remove('hidden');window.scrollTo(0,0);}
$('#tabLogin').onclick=()=>setMode('login');
$('#tabSignup').onclick=()=>setMode('signup');
$('#authForm').onsubmit=async e=>{
  e.preventDefault();const fd=new FormData(e.target);
  const body={email:fd.get('email'),password:fd.get('password')};
  if(mode==='signup')body.name=fd.get('name');
  try{const d=await api(mode==='login'?'/api/auth/login':'/api/auth/signup',{method:'POST',body:JSON.stringify(body)});showMsg($('#authMsg'),'স্বাগতম, '+(d.user.name||d.user.email)+'!','ok');await loadMe();}
  catch(err){showMsg($('#authMsg'),err.message,'error');}
};
$('#logoutBtn').onclick=async()=>{await fetch('/api/auth/logout',{method:'POST'});location.reload();};
// Logo = home button: clicking "QR Generator" in the top bar goes
// back to the dashboard — Admin Dashboard (Overview) for admins, the Home /
// Our Services page for normal users. Does nothing on the login screen
// (no dashboard yet).
$('#brandHomeBtn').onclick=async()=>{
  if($('#dashView').classList.contains('hidden'))return;
  if(currentRole==='admin'){adminSection='overview';await loadAdmin();await showView('admin');}
  else await showView('home');
};
$('#refreshBtn').onclick=async()=>{await loadFolders();await loadLinks();await loadTrash();toast('Account refreshed. Safe URLs are ready immediately.');};

let currentRole='user';
async function loadMe(){
  try{
    const d=await api('/api/auth/me');currentPlan=d.user.plan||'free';currentRole=d.user.role||'user';
    $('#userEmail').textContent=d.user.email+' ('+(currentPlan==='standard'?'Digital Standard':currentPlan==='vip'?'QR VIP':'Free')+')'+(currentRole==='admin'?' — Admin':'');
    $('#bootView').classList.add('hidden');$('#guestBox').classList.add('hidden');
    $('#userBox').classList.remove('hidden');$('#authView').classList.add('hidden');$('#loginView').classList.add('hidden');$('#dashView').classList.remove('hidden');
    if(currentRole==='admin'){
      // Admin logs into the Admin Dashboard instead of the normal dashboard.
      // Normal tabs are hidden from admins; the Admin tab is shown instead.
      $('#adminTab').classList.remove('hidden');
      $$('.main-tabs .tab').forEach(x=>{if(x.dataset.view!=='admin')x.classList.add('hidden');});
      $('#planBtn').classList.add('hidden');
      await showView('admin');
      return;
    }
    $('#adminTab').classList.add('hidden');
    await loadFolders();await loadLinks();await loadTrash();
    loadCreateDesign(); // last inline QR design (shared 'qrDesign' key)
    // Normal users land on Home (Our Services) after login.
    await showView('home');
  }catch{$('#bootView').classList.add('hidden');$('#guestBox').classList.remove('hidden');$('#loginView').classList.add('hidden');$('#authView').classList.remove('hidden');$('#dashView').classList.add('hidden');}
}

// ---- Tabs ----
function showView(v){
  $$('.main-tabs .tab').forEach(x=>x.classList.toggle('active',x.dataset.view===v));
  view=v;
  ['home','my','trash','create','bulk','admin','admin-user'].forEach(x=>$('#view-'+x).classList.toggle('hidden',x!==v));
  if(v==='my')return loadLinks();
  if(v==='trash')return loadTrash();
  if(v==='admin')return loadAdmin();
  if(v==='create')scheduleCreatePreview();
  return Promise.resolve();
}
$$('.main-tabs .tab').forEach(b=>b.onclick=()=>showView(b.dataset.view));

// After a bulk create (paste or CSV upload), jump to My links and tick
// ONLY the newly created links, so the bulk bar (Move / Delete / Export
// CSV / QR ZIP ...) is ready for them right away. The ids come from the
// create response itself — this never selects all links on the page.
// Returns true when it navigated, false when nothing was created (caller
// then stays on the Bulk view so the summary stays visible).
async function goToMyLinksWithNewLinks(createdLinks, summaryHtml){
  const ids=(createdLinks||[]).map(l=>l&&l.id).filter(Boolean);
  if(!ids.length)return false;
  // Exactly the new links are selected — nothing else.
  selected=new Set(ids);
  // Clear folder/search/page filters so the new links are visible: the
  // list is newest-first, a bulk create is at most 100 rows and a page
  // holds 100, so they are all on page 1 after this reset.
  currentFolder='';page=1;$('#searchInput').value='';
  if(summaryHtml){const m=$('#listMsg');m.innerHTML=summaryHtml;m.className='msg ok';m.classList.remove('hidden');}
  await showView('my');
  await loadFolders();
  const allBox=$('#selectAll');
  if(allBox)allBox.checked=currentLinks.length>0&&currentLinks.every(l=>selected.has(l.id));
  updateSelBar();
  const v=$('#view-my');if(v&&v.scrollIntoView)v.scrollIntoView({behavior:'smooth',block:'start'});
  return true;
}

// ---- Folders ----
async function loadFolders(){
  const d=await api('/api/folders');folders=d.folders;
  const opts='<option value="">Root - no folder</option>'+folders.map(f=>`<option value="${esc(f.name)}">${esc(f.name)}</option>`).join('');
  ['#createFolder','#bulkFolder','#editFolder','#moveFolder'].forEach(s=>{const el=$(s);if(el)el.innerHTML=opts;});
  const sel=$('#folderFilter');sel.innerHTML='<option value="">Browse folders — All</option><option value="">Root (0)</option>'+folders.map(f=>`<option value="${esc(f.name)}">${esc(f.name)}</option>`).join('');
  // tiles with counts
  const tiles=[`<span class="tile ${currentFolder===''?'active':''}" data-f="">Root (${d.rootCount})</span>`]
    .concat(folders.map(f=>`<span class="tile ${currentFolder===f.name?'active':''}" data-f="${esc(f.name)}">${esc(f.name)} (${f.count})</span>`));
  $('#folderTiles').innerHTML=tiles.join('');
  $$('#folderTiles .tile').forEach(t=>t.onclick=()=>{currentFolder=t.dataset.f;page=1;loadFolders();loadLinks();});
  // trashed folders list
  $('#trashedFolders').innerHTML=d.trashed.length?'<h3>Trashed folders</h3>'+d.trashed.map(f=>`<p>${esc(f.name)} <button class="btn" onclick="restoreFolder('${f.id}')">Restore</button> <button class="btn btn-danger" onclick="permFolder('${f.id}')">Delete permanently</button></p>`).join(''):'';
}
$('#folderSearch').oninput=e=>{
  const q=e.target.value.toLowerCase();
  $$('#folderTiles .tile').forEach(t=>t.style.display=t.textContent.toLowerCase().includes(q)?'':'none');
};
$('#folderFilter').onchange=e=>{currentFolder=e.target.value;page=1;loadFolders();loadLinks();};
$('#newFolderBtn').onclick=()=>openModal('folderModal');
$('#folderForm').onsubmit=async e=>{
  e.preventDefault();const fd=new FormData(e.target);
  try{await api('/api/folders',{method:'POST',body:JSON.stringify({name:fd.get('name')})});closeModal('folderModal');e.target.reset();await loadFolders();toast('Folder saved.');}
  catch(err){showMsg($('#folderMsg'),err.message,'error');}
};
$('#renameFolderBtn').onclick=()=>{
  if(!currentFolder)return alert('Rename করতে একটা ফোল্ডার সিলেক্ট করুন।');
  const f=folders.find(x=>x.name===currentFolder);if(!f)return;
  $('#renameForm').name.value=f.name;$('#renameForm').dataset.id=f.id;openModal('renameModal');
};
$('#renameForm').onsubmit=async e=>{
  e.preventDefault();const fd=new FormData(e.target);
  try{await api('/api/folders/'+e.target.dataset.id,{method:'PUT',body:JSON.stringify({name:fd.get('name')})});closeModal('renameModal');currentFolder=fd.get('name');await loadFolders();await loadLinks();}
  catch(err){showMsg($('#renameMsg'),err.message,'error');}
};
$('#deleteFolderBtn').onclick=()=>{
  if(!currentFolder)return alert('Delete করতে একটা ফোল্ডার সিলেক্ট করুন।');
  openModal('delFolderModal');
};
$('#confirmDelFolder').onclick=async()=>{
  const f=folders.find(x=>x.name===currentFolder);if(!f)return;
  await api('/api/folders/'+f.id,{method:'DELETE'});closeModal('delFolderModal');currentFolder='';page=1;await loadFolders();await loadLinks();await loadTrash();
};
window.restoreFolder=async id=>{await api('/api/folders/'+id+'/restore',{method:'POST'});await loadFolders();await loadTrash();};
window.permFolder=async id=>{if(!confirm('চিরতরে মুছে ফেলবেন?'))return;await api('/api/folders/'+id+'/permanent',{method:'DELETE'});await loadFolders();await loadTrash();};
$('#folderDownload').onchange=e=>{
  const fmt=e.target.value;if(!fmt)return;
  window.location='/api/folders/'+encodeURIComponent(currentFolder)+'/zip?format='+fmt;e.target.value='';
};

// ---- Create single ----
$('#createForm').onsubmit=async e=>{
  e.preventDefault();const fd=new FormData(e.target);
  // The inline QR design below the form goes with the link: an invalid
  // custom size/border blocks the create (never silently ignored).
  const design=readCreateDesign();
  if(design.error){showMsg($('#formMsg'),design.error,'error');showMsg($('#createDesignMsg'),design.error,'error');return;}
  hideMsg($('#createDesignMsg'));
  try{
    const body=Object.fromEntries(fd);
    body.design={size:design.size,dark:design.dark,light:design.light,margin:design.margin,ecc:design.ecc};
    const d=await api('/api/links',{method:'POST',body:JSON.stringify(body)});
    showMsg($('#formMsg'),'হয়ে গেছে! Short link: '+d.link.shortUrl,'ok');
    e.target.reset();updateCreatePreview();await loadFolders();await loadLinks();
  }catch(err){showMsg($('#formMsg'),err.message,'error');}
};

// ---- Inline QR design on the Create view (QR Studio-র মতো) ----
// Single QR ডাউনলোডে আর ডিজাইন পপআপ খোলে না: লিংক বানানোর সময় এখানে
// যে ডিজাইন ঠিক করা হয়, সেটাই লিংকের সাথে সেভ হয় আর পরে PNG/SVG
// ডাউনলোডে সেই ডিজাইনই ব্যবহৃত হয়। পছন্দগুলো 'qrDesign' কী-তে
// localStorage-এ থাকে — ZIP পপআপ আর Studio-র সাথে শেয়ার করা।
const CR_PRESETS={
  classic:{size:1024,dark:'#000000',light:'#ffffff',border:4,ecc:'M'},
  blue:{size:1024,dark:'#0f3d91',light:'#ffffff',border:4,ecc:'M'},
  dark:{size:1024,dark:'#ffffff',light:'#111827',border:4,ecc:'M'},
  green:{size:1024,dark:'#064e3b',light:'#ecfdf5',border:4,ecc:'M'},
};
const CR_SIZE_ERROR='QR সাইজ ৬৪ থেকে ২০৪৮ পিক্সেলের মধ্যে হতে হবে। যেমন 160 লিখলে QR হবে 160x160।';
// Returns {size,dark,light,border,margin,ecc} or {error} — margin is the
// border in px, the shape the server's parseDesign accepts.
function readCreateDesign(){
  let size;
  if($('#crSize').value==='custom'){
    size=Number($('#crSizeCustom').value);
    if(!Number.isInteger(size)||size<64||size>2048)return {error:CR_SIZE_ERROR};
  }else size=Number($('#crSize').value);
  const margin=Number($('#crBorder').value)||0;
  if(!Number.isInteger(margin)||margin<0||margin>50)return {error:'বর্ডার ০ থেকে ৫০ পিক্সেলের মধ্যে হতে হবে।'};
  if(2*margin>=size)return {error:'বর্ডার সাইজ QR সাইজের অর্ধেকের চেয়ে ছোট হতে হবে।'};
  return {size,dark:$('#crDark').value,light:$('#crLight').value,border:margin>0,margin,ecc:'M'};
}
function syncCreateSizeWrap(){
  $('#crSizeCustomWrap').classList.toggle('hidden',$('#crSize').value!=='custom');
}
function applyCreateDesignToForm(d){
  const size=Number(d.size)||1024;
  if(QR_SIZE_PRESETS.includes(size)){$('#crSize').value=String(size);$('#crSizeCustom').value='';}
  else{$('#crSize').value='custom';$('#crSizeCustom').value=size;}
  $('#crDark').value=d.dark||'#000000';
  $('#crLight').value=d.light||'#ffffff';
  $('#crBorder').value=(d.margin!==undefined?d.margin:(d.border?4:0));
  syncCreateSizeWrap();
}
function loadCreateDesign(){
  applyCreateDesignToForm(loadQrDesign());
}
function saveCreateDesign(){
  const d=readCreateDesign();
  if(d.error)return; // an invalid Custom size/border is never saved
  saveQrDesign({size:d.size,dark:d.dark,light:d.light,border:d.border,margin:d.margin,ecc:d.ecc});
}
$$('.cr-preset').forEach(b=>b.onclick=()=>{
  const p=CR_PRESETS[b.dataset.preset];if(!p)return;
  applyCreateDesignToForm({size:p.size,dark:p.dark,light:p.light,margin:p.border,ecc:p.ecc});
  saveQrDesign({size:p.size,dark:p.dark,light:p.light,border:true,margin:p.border,ecc:p.ecc});
  scheduleCreatePreview();
  toast('প্রিসেট লাগানো হয়েছে: '+b.textContent);
});
let crPreviewTimer=null;
function scheduleCreatePreview(){
  clearTimeout(crPreviewTimer);
  crPreviewTimer=setTimeout(updateCreatePreview,400);
}
// Live preview: renders the DESTINATION url with the chosen design
// (GET /api/links/preview.png) — creates nothing, counts nothing.
// The final QR encodes the short link, so its module pattern may differ
// slightly from this preview; size, colours and border are exact.
function updateCreatePreview(){
  const dest=$('#createForm [name="destination"]').value.trim();
  const img=$('#crPreviewImg');
  if(!dest){img.classList.add('hidden');img.removeAttribute('src');hideMsg($('#createDesignMsg'));return;}
  const d=readCreateDesign();
  if(d.error){showMsg($('#createDesignMsg'),d.error,'error');return;}
  hideMsg($('#createDesignMsg'));
  const q=new URLSearchParams({url:dest,size:String(d.size),dark:d.dark,light:d.light,margin:String(d.margin),ecc:d.ecc});
  img.src='/api/links/preview.png?'+q;
  img.classList.remove('hidden');
}
['crSize','crSizeCustom','crDark','crLight','crBorder'].forEach(id=>{
  const el=document.getElementById(id);
  if(el){el.addEventListener('input',()=>{syncCreateSizeWrap();saveCreateDesign();scheduleCreatePreview();});el.addEventListener('change',()=>{syncCreateSizeWrap();saveCreateDesign();scheduleCreatePreview();});}
});
$('#createForm [name="destination"]').addEventListener('input',scheduleCreatePreview);

// ---- Bulk paste + CSV import ----
function showBulkResult(el, d){
  // Summary + every skipped (alias already exists) and invalid line,
  // each with its line number and reason.
  let html=`<b>${esc(d.summary||`${d.created}টি বানানো হয়েছে`)}</b>`;
  if(d.note)html+=`<br>${esc(d.note)}`;
  if(d.skipped&&d.skipped.length)html+='<br>বাদ গেছে (আগে থেকেই আছে):<br>'+d.skipped.map(x=>`লাইন ${x.lineNo}: ${esc(x.alias)} — ${esc(x.error)}`).join('<br>');
  if(d.invalid&&d.invalid.length)html+='<br>ভুল লাইন:<br>'+d.invalid.map(x=>`লাইন ${x.lineNo}: ${esc(x.error)}`).join('<br>');
  showMsg(el,'','ok');el.innerHTML=html;
}
// Sample CSV fills the Rows textbox (so Create links works on it right away).
// It shows the new rule: several titles sharing ONE destination, each gets its own link + QR.
$('#sampleBtn').onclick=async()=>{
  try{
    const r=await fetch('/api/links/bulk/sample');
    const text=await r.text();
    $('#bulkForm').text.value=text;
    showMsg($('#bulkMsg'),'নমুনা বসানো হয়েছে — Create links চাপলেই সবগুলো বানানো হবে।','ok');
  }catch{showMsg($('#bulkMsg'),'নমুনা আনতে পারিনি, আবার চেষ্টা করুন।','error');}
};
$('#clearBulkBtn').onclick=()=>{$('#bulkForm').reset();hideMsg($('#bulkMsg'));};
$('#bulkForm').onsubmit=async e=>{
  e.preventDefault();const fd=new FormData(e.target);
  try{
    const d=await api('/api/links/bulk',{method:'POST',body:JSON.stringify({text:fd.get('text'),folder:fd.get('folder')})});
    showBulkResult($('#bulkMsg'), d);
    const summaryHtml=$('#bulkMsg').innerHTML;
    e.target.reset();
    // New links created: go to My links with exactly those links ticked.
    // Nothing created (all skipped/invalid): stay here so the summary stays visible.
    if(!(await goToMyLinksWithNewLinks(d.links, summaryHtml))){await loadFolders();await loadLinks();}
  }catch(err){showMsg($('#bulkMsg'),err.message,'error');}
};
$('#csvFile').onchange=async()=>{
  const file=$('#csvFile').files[0];
  if(!file)return;
  try{
    const text=decodeCsvBytes(await file.arrayBuffer()).replace(/^\uFEFF/,'');
    $('#bulkForm').text.value=text;
    const n=countCsvRows(text);
    if(!n)return showMsg($('#csvResult'),'ফাইলে কোনো সারি পাওয়া যায়নি! ফরম্যাট: title,destination,slug','error');
    showMsg($('#csvResult'),`${n}টি সারি পাওয়া গেছে — Create links বা Generate চাপলে লিংক বানানো হবে।`,'ok');
  }catch{showMsg($('#csvResult'),'ফাইলটা পড়া যায়নি, আবার চেষ্টা করুন।','error');}
};
// Generate: creates links from the Rows box (which the file select filled)
// — and ONLY on this click. Then jumps to My links with exactly the new
// links ticked, like the paste Create button does.
$('#csvUploadBtn').onclick=async()=>{
  const text=$('#bulkForm').text.value;
  if(!text.trim())return showMsg($('#csvResult'),'একটা .csv ফাইল সিলেক্ট করুন, অথবা Rows বক্সে লাইন লিখুন।','error');
  try{
    const d=await api('/api/links/bulk',{method:'POST',body:JSON.stringify({text,folder:$('#bulkFolder').value})});
    let html=`<b>${esc(d.summary||'')}</b>`;
    if(d.skipped&&d.skipped.length)html+='<br>বাদ গেছে (আগে থেকেই আছে):<br>'+d.skipped.map(x=>`লাইন ${x.lineNo}: ${esc(x.alias)} — ${esc(x.error)}`).join('<br>');
    if(d.invalid&&d.invalid.length)html+='<br>ভুল লাইন:<br>'+d.invalid.map(x=>`লাইন ${x.lineNo}: ${esc(x.error)}`).join('<br>');
    showMsg($('#csvResult'),'', 'ok');$('#csvResult').innerHTML=html;
    const summaryHtml=$('#csvResult').innerHTML;
    $('#csvFile').value='';
    // New links created: go to My links with exactly those links ticked.
    // Nothing created (all skipped/invalid): stay here so the summary stays visible.
    if(!(await goToMyLinksWithNewLinks(d.links, summaryHtml))){await loadFolders();await loadLinks();}
  }catch(err){showMsg($('#csvResult'),err.message,'error');}
};

// ---- My links list ----
async function loadLinks(){
  const q=new URLSearchParams({search:$('#searchInput').value,folder:currentFolder,trash:'0',page:String(page)});
  const d=await api('/api/links?'+q);
  currentLinks=d.links;totalLinks=d.total;totalPages=d.pages;page=d.page;
  $('#myHeading').textContent=`My links ${d.total}`;
  $('#pageInfo').textContent=`Page ${d.page} of ${d.pages}`;
  // "Download All ZIP" counts every non-trash link, not the filtered
  // list above — fetch the unfiltered total only when a search/folder
  // filter is active (otherwise d.total already is that number).
  let allTotal=d.total;
  if($('#searchInput').value||currentFolder){
    try{const a=await api('/api/links?trash=0&page=1');allTotal=a.total;}catch{allTotal=d.total;}
  }
  updateAllZipButtons(allTotal);
  $('#emptyMsg').classList.toggle('hidden',d.links.length>0);
  $('#linksBody').innerHTML=d.links.map(l=>rowHtml(l,false)).join('');
  updateSelBar();
}
function rowHtml(l,trash){
  const avail=l.availability||'Available';
  const pillCls=avail==='Available'?'pill-available':'pill-waiting';
  return `<article class="link-card">
    <input type="checkbox" class="rowSel card-check" data-id="${l.id}" data-trash="${trash?1:0}" ${ (trash?trashSelected:selected).has(l.id)?'checked':''} aria-label="Select ${esc(l.label)}">
    <img class="qr-thumb" src="/api/links/${l.id}/qr.png?size=160" alt="QR code for ${esc(l.label)}" loading="lazy">
    <div class="link-main">
      <div class="link-title">${esc(l.label)}</div>
      <a class="link-short" href="${l.shortUrl}" target="_blank" rel="noopener">${l.shortUrl}</a>
      <div class="link-dest">→ <a href="${esc(l.destination)}" target="_blank" rel="noopener">${esc(l.destination)}</a></div>
      <div class="link-meta"><span class="pill ${pillCls}">${esc(avail)}</span><span>Scans <b>${l.scans}</b></span>${l.folder?`<span>📁 ${esc(l.folder)}</span>`:''}</div>
      <div class="actions">
        <button class="btn" onclick="copyLink('${l.shortUrl}')">📋 Copy</button>
      ${trash
      ? `<button class="btn" onclick="restoreLink('${l.id}')">↩️ Restore</button><button class="btn btn-danger" onclick="permanentDelete('${l.id}')">চিরতরে মুছুন</button>`
      : `<button class="btn" onclick="showQR('${l.id}')">QR দেখুন</button><button class="btn" onclick="editLink('${l.id}')">✏️ Edit</button><a class="btn" href="/api/links/${l.id}/qr.png" download>PNG</a><a class="btn" href="/api/links/${l.id}/qr.svg" download>SVG</a><button class="btn btn-danger" onclick="trashLink('${l.id}')">🗑️ Delete</button>`}
      </div>
    </div>
  </article>`;
}
document.addEventListener('change',e=>{
  if(e.target.classList.contains('rowSel')){
    const set=e.target.dataset.trash==='1'?trashSelected:selected;
    e.target.checked?set.add(e.target.dataset.id):set.delete(e.target.dataset.id);
    updateSelBar();
  }
});
// "Select all" — the table-header checkbox and the labelled "Select all
// links" row above each list are mirrors of each other: both tick/untick
// the rows on the current page, and updateSelBar() below keeps both in
// sync (checked / unchecked / indeterminate on partial selection).
function setAllSelected(checked){
  selected=new Set(checked?currentLinks.map(l=>l.id):[]);loadLinks();
}
function setAllTrashSelected(checked){
  trashSelected=new Set(checked?trashLinks.map(l=>l.id):[]);loadTrash();
}
$('#selectAll').onchange=e=>setAllSelected(e.target.checked);
$('#selectAllTop').onchange=e=>setAllSelected(e.target.checked);
$('#trashSelectAll').onchange=e=>setAllTrashSelected(e.target.checked);
$('#trashSelectAllTop').onchange=e=>setAllTrashSelected(e.target.checked);
function syncSelectAllBox(box, links, set){
  if(!box)return;
  const shown=links.filter(l=>set.has(l.id)).length;
  box.checked=links.length>0&&shown===links.length;
  box.indeterminate=shown>0&&shown<links.length;
}
function syncSelectAll(){
  syncSelectAllBox($('#selectAll'),currentLinks,selected);
  syncSelectAllBox($('#selectAllTop'),currentLinks,selected);
  syncSelectAllBox($('#trashSelectAll'),trashLinks,trashSelected);
  syncSelectAllBox($('#trashSelectAllTop'),trashLinks,trashSelected);
}
// Both bulk bars are ALWAYS visible, in the same place and at the same
// height, so selecting a link never shifts the list below them. With
// nothing selected they show "0 item selected" and every action button
// is disabled (greyed, not clickable); selecting links only changes the
// count text and enables the buttons.
function updateSelBar(){
  const bar=$('#selBar');
  bar.classList.remove('hidden');
  $('#selCount').textContent=`${selected.size} item selected`;
  bar.querySelectorAll('button').forEach(b=>{b.disabled=selected.size===0;});
  const tb=$('#trashSelBar');
  tb.classList.remove('hidden');
  $('#trashSelCount').textContent=`${trashSelected.size} trashed item selected`;
  tb.querySelectorAll('button').forEach(b=>{b.disabled=trashSelected.size===0;});
  syncSelectAll();
}
// "Download All ZIP" buttons (outside the selection bar — they download
// every non-trash link, so they never depend on the selection). The SVG
// button stays disabled for Free users (PNG-only plan rule; the server
// enforces it too). n is the unfiltered non-trash link count.
let allLinksTotal=0;
function updateAllZipButtons(n){
  allLinksTotal=n;
  const png=$('#dlAllZipPngBtn'), svg=$('#dlAllZipSvgBtn');
  if(png){png.textContent=`Download All ZIP PNG (${n})`;png.disabled=n===0;}
  if(svg){svg.textContent=`Download All ZIP SVG (${n})`;svg.disabled=n===0||currentPlan==='free';svg.title=currentPlan==='free'?'Free প্ল্যানে শুধু PNG — SVG পেতে Premium লাগবে':'';}
}
$('#searchBtn').onclick=()=>{page=1;loadLinks();};
$('#searchInput').onkeydown=e=>{if(e.key==='Enter'){page=1;loadLinks();}};
$('#prevPage').onclick=()=>{if(page>1){page--;loadLinks();}};
$('#nextPage').onclick=()=>{if(page<totalPages){page++;loadLinks();}};
$('#clearSelBtn').onclick=()=>{selected.clear();loadLinks();};
$('#deleteSelBtn').onclick=async()=>{if(!selected.size)return;await api('/api/links/bulk-action',{method:'POST',body:JSON.stringify({action:'delete',ids:[...selected]})});selected.clear();await loadFolders();await loadLinks();};
$('#moveSelBtn').onclick=()=>openModal('moveModal');
$('#confirmMove').onclick=async()=>{
  await api('/api/links/bulk-action',{method:'POST',body:JSON.stringify({action:'move',ids:[...selected],folder:$('#moveFolder').value})});
  closeModal('moveModal');selected.clear();await loadFolders();await loadLinks();
};
$('#exportSelBtn').onclick=()=>{window.location='/api/links/export?ids='+[...selected].join(',');};
async function zipSel(fmt, design){
  const r=await fetch('/api/qr-zip',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:[...selected],format:fmt,...(design||{})})});
  if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.error||'ZIP হয়নি।');}
  const blob=await r.blob();const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`qr-${fmt}.zip`;a.click();
}
// ZIP of ALL non-trash links (POST /api/qr-zip/all) — the My links
// "Download All ZIP" buttons. Same design options as the selected ZIP.
async function zipAll(fmt, design){
  const r=await fetch('/api/qr-zip/all',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({format:fmt,...(design||{})})});
  if(!r.ok){const d=await r.json().catch(()=>({}));throw new Error(d.error||'ZIP হয়নি।');}
  const blob=await r.blob();const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`qr-all-${fmt}.zip`;a.click();
}
$('#zipSvgBtn').onclick=async()=>{try{await zipSel('svg');}catch(err){alert(err.message);}};
$('#zipPngBtn').onclick=()=>openQrDesign();
// Download All ZIP buttons open the SAME QR design popup as the selected
// ZIP (PNG and SVG both — the popup's Download uses the chosen format).
$('#dlAllZipPngBtn').onclick=()=>openQrDesign('all','png');
$('#dlAllZipSvgBtn').onclick=()=>openQrDesign('all','svg');

// ---- QR design popup (bulk bar "QR ZIP PNG") ----
// Last chosen design is remembered in localStorage (including custom
// sizes/borders), so the popup opens with the same choices next time.
// Defaults: 1024px, black on white, border on (4 px), error correction M.
// Custom QR size: 64-2048 px (e.g. 160 -> exactly 160x160). Custom
// border: 0-50 px of quiet-zone frame around each QR. An invalid custom
// value shows a Bengali error and blocks the download — it is never
// silently clamped or sent to the server.
const QR_DESIGN_KEY='qrDesign';
const QR_DESIGN_DEFAULT={size:1024,dark:'#000000',light:'#ffffff',border:true,margin:4,ecc:'M'};
const QR_SIZE_PRESETS=[512,1024,2048];
const QR_MARGIN_PRESETS=[0,2,4];
function loadQrDesign(){
  try{return {...QR_DESIGN_DEFAULT,...(JSON.parse(localStorage.getItem(QR_DESIGN_KEY))||{})};}
  catch{return {...QR_DESIGN_DEFAULT};}
}
function saveQrDesign(d){try{localStorage.setItem(QR_DESIGN_KEY,JSON.stringify(d));}catch{}}
// Reads the form into a design object, or {error} (Bengali) when a custom
// size/border is out of range. `margin` sent to the server is the border
// in px (0 when the border toggle is off, whatever the inputs say).
function readQrDesign(){
  let size, margin;
  if($('#qrDesignSize').value==='custom'){
    size=Number($('#qrDesignSizeCustom').value);
    if(!Number.isInteger(size)||size<64||size>2048)return {error:'QR সাইজ ৬৪ থেকে ২০৪৮ পিক্সেলের মধ্যে হতে হবে। যেমন 160 লিখলে QR হবে 160x160।'};
  }else size=Number($('#qrDesignSize').value);
  const border=$('#qrDesignBorder').checked;
  if(!border)margin=0;
  else if($('#qrDesignMargin').value==='custom'){
    margin=Number($('#qrDesignMarginCustom').value);
    if(!Number.isInteger(margin)||margin<0||margin>50)return {error:'বর্ডার ০ থেকে ৫০ পিক্সেলের মধ্যে হতে হবে।'};
    if(2*margin>=size)return {error:'বর্ডার সাইজ QR সাইজের অর্ধেকের চেয়ে ছোট হতে হবে।'};
  }else margin=Number($('#qrDesignMargin').value);
  return {size,dark:$('#qrDesignDark').value,light:$('#qrDesignLight').value,border,margin,ecc:'M'};
}
// Shows the custom number inputs only when "Custom…" is picked in a select.
function syncQrDesignCustomWraps(){
  $('#qrDesignSizeCustomWrap').classList.toggle('hidden',$('#qrDesignSize').value!=='custom');
  $('#qrDesignMarginCustomWrap').classList.toggle('hidden',$('#qrDesignMargin').value!=='custom');
  const off=!$('#qrDesignBorder').checked;
  $('#qrDesignMargin').disabled=off;$('#qrDesignMarginCustom').disabled=off;
}
function applyQrDesignToForm(d){
  if(QR_SIZE_PRESETS.includes(Number(d.size))){$('#qrDesignSize').value=String(d.size);$('#qrDesignSizeCustom').value='';}
  else{$('#qrDesignSize').value='custom';$('#qrDesignSizeCustom').value=Number(d.size)||'';}
  $('#qrDesignDark').value=d.dark;$('#qrDesignLight').value=d.light;
  $('#qrDesignBorder').checked=!!d.border;
  if(QR_MARGIN_PRESETS.includes(Number(d.margin))){$('#qrDesignMargin').value=String(d.margin);$('#qrDesignMarginCustom').value='';}
  else{$('#qrDesignMargin').value='custom';$('#qrDesignMarginCustom').value=Number(d.margin)||'';}
  syncQrDesignCustomWraps();
}
function updateQrDesignPreview(){
  // Preview QR: first selected link, or first link at all in "all" mode.
  const id=qrDesignMode==='all'?(currentLinks[0]&&currentLinks[0].id):[...selected][0];if(!id)return;
  const d=readQrDesign();
  if(d.error){showMsg($('#qrDesignMsg'),d.error,'error');return;}
  hideMsg($('#qrDesignMsg'));
  const q=new URLSearchParams({size:String(d.size),dark:d.dark,light:d.light,margin:String(d.margin),ecc:d.ecc});
  $('#qrDesignPreview').src='/api/links/'+id+'/qr.png?'+q;
}
// The design popup serves two scopes: 'selected' (the ticked links) and
// 'all' (every non-trash link). `format` is 'png' or 'svg' — the popup's
// Download button uses it. Defaults keep the old selected-PNG behaviour.
let qrDesignMode='selected', qrDesignFormat='png';
function openQrDesign(mode, format){
  qrDesignMode=mode||'selected';qrDesignFormat=format||'png';
  if(qrDesignMode==='all'){
    if(!allLinksTotal)return alert('কোনো লিংক নেই।');
    $('#qrDesignCount').textContent=`সব ${allLinksTotal}টি লিংকের QR ZIP ${qrDesignFormat.toUpperCase()} ডাউনলোড হবে।`;
  }else{
    if(!selected.size)return alert('আগে একটা লিংক সিলেক্ট করুন।');
    $('#qrDesignCount').textContent=selected.size+'টি লিংকের QR ZIP '+qrDesignFormat.toUpperCase()+' ডাউনলোড হবে।';
  }
  hideMsg($('#qrDesignMsg'));
  applyQrDesignToForm(loadQrDesign());
  updateQrDesignPreview();
  openModal('qrDesignModal');
}
function onQrDesignChange(){
  syncQrDesignCustomWraps();
  const d=readQrDesign();
  if(d.error){showMsg($('#qrDesignMsg'),d.error,'error');return;}
  hideMsg($('#qrDesignMsg'));
  saveQrDesign(d);updateQrDesignPreview();
}
['qrDesignSize','qrDesignSizeCustom','qrDesignDark','qrDesignLight','qrDesignBorder','qrDesignMargin','qrDesignMarginCustom'].forEach(id=>{
  $('#'+id).addEventListener('input',onQrDesignChange);
  $('#'+id).addEventListener('change',onQrDesignChange);
});
$('#qrDesignDownload').onclick=async()=>{
  const d=readQrDesign();
  if(d.error)return showMsg($('#qrDesignMsg'),d.error,'error');
  saveQrDesign(d);
  const design={size:d.size,dark:d.dark,light:d.light,margin:d.margin,ecc:d.ecc};
  try{
    if(qrDesignMode==='all')await zipAll(qrDesignFormat,design);
    else await zipSel(qrDesignFormat,design);
    closeModal('qrDesignModal');toast('QR ZIP ডাউনলোড হচ্ছে।');
  }catch(err){showMsg($('#qrDesignMsg'),err.message,'error');}
};
$('#dlSelPngBtn').onclick=async()=>{
  for(const id of selected){const a=document.createElement('a');a.href='/api/links/'+id+'/qr.png';a.download='';a.click();await new Promise(r=>setTimeout(r,300));}
};
window.copyLink=async url=>{try{await navigator.clipboard.writeText(url);toast('Dynamic URL copied.');}catch{prompt('কপি করুন:',url);}};
window.trashLink=async id=>{await api('/api/links/'+id,{method:'DELETE'});await loadFolders();await loadLinks();};
window.restoreLink=async id=>{await api('/api/links/'+id+'/restore',{method:'POST'});await loadFolders();await loadLinks();await loadTrash();};
window.permanentDelete=async id=>{if(!confirm('চিরতরে মুছে ফেলবেন? এটা আর ফেরানো যাবে না।'))return;await api('/api/links/'+id+'/permanent',{method:'DELETE'});await loadTrash();await loadLinks();};

// ---- Trash ----
async function loadTrash(){
  const d=await api('/api/links?trash=1&page=1');
  trashLinks=d.links;
  $('#trashEmpty').classList.toggle('hidden',d.links.length>0);
  $('#trashBody').innerHTML=d.links.map(l=>rowHtml(l,true)).join('');
  updateSelBar();
}
$('#trashRestoreBtn').onclick=async()=>{await api('/api/links/bulk-action',{method:'POST',body:JSON.stringify({action:'restore',ids:[...trashSelected]})});trashSelected.clear();await loadFolders();await loadTrash();await loadLinks();};
$('#trashPermBtn').onclick=async()=>{if(!confirm('চিরতরে মুছে ফেলবেন?'))return;await api('/api/links/bulk-action',{method:'POST',body:JSON.stringify({action:'permanent',ids:[...trashSelected]})});trashSelected.clear();await loadTrash();};
$('#trashClearBtn').onclick=()=>{trashSelected.clear();loadTrash();};

// ---- QR modal ----
window.showQR=id=>{
  const l=currentLinks.find(x=>x.id===id);if(!l)return;
  $('#qrTitle').textContent='QR preview - '+l.label;
  $('#qrImg').src='/api/links/'+id+'/qr.png';
  $('#qrUrl').value=l.shortUrl;
  $('#qrPng').href='/api/links/'+id+'/qr.png';
  $('#qrSvg').href='/api/links/'+id+'/qr.svg';
  $('#qrView').href=l.shortUrl;
  openModal('qrModal');
};
$('#qrCopy').onclick=async()=>{await navigator.clipboard.writeText($('#qrUrl').value);toast('Dynamic URL copied.');};

// ---- Edit modal ----
window.editLink=id=>{
  const l=currentLinks.find(x=>x.id===id);if(!l)return;
  const f=$('#editForm');f.id.value=l.id;f.label.value=l.label;f.destination.value=l.destination;f.alias.value=l.alias;f.folder.value=l.folder||'';
  $('#editPreview').textContent=l.shortUrl;hideMsg($('#editMsg'));
  f.alias.oninput=()=>{$('#editPreview').textContent=location.origin+'/r/'+(f.alias.value.trim()||l.alias);};
  $('#editTrashBtn').onclick=async()=>{closeModal('editModal');await trashLink(l.id);};
  openModal('editModal');
};
$('#editForm').onsubmit=async e=>{
  e.preventDefault();const fd=new FormData(e.target);
  try{
    await api('/api/links/'+fd.get('id'),{method:'PUT',body:JSON.stringify({label:fd.get('label'),destination:fd.get('destination'),folder:fd.get('folder'),alias:fd.get('alias')})});
    closeModal('editModal');await loadLinks();
  }catch(err){showMsg($('#editMsg'),err.message,'error');}
};

// ---- Website Theme (site-wide, admin-controlled) ----
// The theme is loaded from GET /api/settings on every page load (no login
// needed to READ it) and applied as CSS variables, so the admin's theme
// shows on the login page, My links, Trash, Create, Bulk, plan dialog,
// QR design popup, Admin dashboard and user control page — for every user.
// Defaults below match the current dark-teal look, so nothing changes
// visually until the admin saves a new theme.
let themeFonts = [];
function fillThemeFontSelects(){
  const list=(themeFonts && themeFonts.length)?themeFonts:Object.keys(THEME_FONT_STACKS).map(k=>({key:k,label:THEME_FONT_LABELS[k]}));
  ['#themeHeadingFont','#themeBodyFont','#themeButtonFont'].forEach(sel=>{
    const el=$(sel);if(!el)return;
    el.innerHTML=list.map(f=>`<option value="${f.key}">${esc(f.label)}</option>`).join('');
  });
}
function fillThemeForm(s){
  const v={...THEME_DEFAULTS,...(s||{})};
  $('#themeAccentColor').value=v.accentColor;
  $('#themeBackgroundColor').value=v.backgroundColor;
  $('#themeCardColor').value=v.cardColor;
  $('#themeTextColor').value=v.textColor;
  $('#themeMutedColor').value=v.mutedColor;
  $('#themeHeadingFont').value=v.headingFontFamily;
  $('#themeHeadingSize').value=v.headingFontSize;
  $('#themeHeadingWeight').value=String(v.headingFontWeight);
  $('#themeHeadingStyle').value=v.headingFontStyle;
  $('#themeBodyFont').value=v.bodyFontFamily;
  $('#themeBodySize').value=v.bodyFontSize;
  $('#themeBodyLineHeight').value=v.bodyLineHeight;
  $('#themeButtonBg').value=v.buttonBackgroundColor;
  $('#themeButtonText').value=v.buttonTextColor;
  $('#themeButtonFont').value=v.buttonFontFamily;
  $('#themeButtonSize').value=v.buttonFontSize;
  $('#themeButtonRadius').value=v.buttonBorderRadius;
}
function readThemeForm(){
  const n=(id)=>Number($(id).value);
  return {
    accentColor:$('#themeAccentColor').value, backgroundColor:$('#themeBackgroundColor').value,
    cardColor:$('#themeCardColor').value, textColor:$('#themeTextColor').value, mutedColor:$('#themeMutedColor').value,
    headingFontFamily:$('#themeHeadingFont').value, headingFontSize:n('#themeHeadingSize'),
    headingFontWeight:n('#themeHeadingWeight'), headingFontStyle:$('#themeHeadingStyle').value,
    bodyFontFamily:$('#themeBodyFont').value, bodyFontSize:n('#themeBodySize'),
    bodyLineHeight:Number($('#themeBodyLineHeight').value),
    buttonBackgroundColor:$('#themeButtonBg').value, buttonTextColor:$('#themeButtonText').value,
    buttonFontFamily:$('#themeButtonFont').value, buttonFontSize:n('#themeButtonSize'),
    buttonBorderRadius:n('#themeButtonRadius'),
  };
}
// Live preview: the sample heading / paragraph / button in the Theme page
// update as the admin changes any control — before saving.
function updateThemePreview(){
  const v=readThemeForm();
  const stack=k=>THEME_FONT_STACKS[k]||THEME_FONT_STACKS.system;
  const prev=$('#themePreview');if(!prev)return;
  prev.style.background=v.cardColor;prev.style.color=v.textColor;
  const h=$('#themePreviewHeading');
  h.style.fontFamily=stack(v.headingFontFamily);h.style.fontSize=v.headingFontSize+'px';
  h.style.fontWeight=v.headingFontWeight;h.style.fontStyle=v.headingFontStyle;h.style.color=v.textColor;
  const p=$('#themePreviewPara');
  p.style.fontFamily=stack(v.bodyFontFamily);p.style.fontSize=v.bodyFontSize+'px';
  p.style.lineHeight=v.bodyLineHeight;p.style.color=v.textColor;
  const b=$('#themePreviewBtn');
  b.style.background=v.buttonBackgroundColor;b.style.color=v.buttonTextColor;
  b.style.fontFamily=stack(v.buttonFontFamily);b.style.fontSize=v.buttonFontSize+'px';
  b.style.borderRadius=v.buttonBorderRadius+'px';b.style.borderColor=v.buttonBackgroundColor;
  $$('#themeSwatches .theme-swatch').forEach(sw=>sw.classList.toggle('active',sw.dataset.color===v.accentColor));
}
// Quick accent presets.
const THEME_ACCENT_PRESETS=['#14b8a6','#2563eb','#7c3aed','#16a34a','#ea580c','#db2777','#0f766e','#0891b2'];
(function buildThemeSwatches(){
  const box=$('#themeSwatches');if(!box)return;
  box.innerHTML=THEME_ACCENT_PRESETS.map(c=>`<button type="button" class="theme-swatch" data-color="${c}" style="background:${c}" title="${c}" aria-label="Accent ${c}"></button>`).join('');
  box.addEventListener('click',e=>{
    const sw=e.target.closest('.theme-swatch');if(!sw)return;
    $('#themeAccentColor').value=sw.dataset.color;updateThemePreview();
  });
})();
['themeAccentColor','themeBackgroundColor','themeCardColor','themeTextColor','themeMutedColor','themeHeadingFont','themeHeadingSize','themeHeadingWeight','themeHeadingStyle','themeBodyFont','themeBodySize','themeBodyLineHeight','themeButtonBg','themeButtonText','themeButtonFont','themeButtonSize','themeButtonRadius'].forEach(id=>{
  const el=document.getElementById(id);if(el)el.addEventListener('input',updateThemePreview);
});
async function loadThemeForm(){
  try{
    const d=await api('/api/settings');
    if(d.fonts && d.fonts.length) themeFonts=d.fonts;
    fillThemeFontSelects();fillThemeForm(d.settings);updateThemePreview();
  }catch(err){showMsg($('#themeMsg'),err.message,'error');}
}
$('#themeForm').onsubmit=async e=>{
  e.preventDefault();
  try{
    const d=await api('/api/admin/settings',{method:'PUT',body:JSON.stringify(readThemeForm())});
    applyTheme(d.settings);updateThemePreview();
    showMsg($('#themeMsg'),'থিম সেভ হয়েছে — পুরো ওয়েবসাইটে এখন নতুন থিম দেখাবে।','ok');
    toast('থিম সেভ হয়েছে।');
  }catch(err){showMsg($('#themeMsg'),err.message,'error');}
};
$('#themeResetBtn').onclick=async()=>{
  if(!confirm('থিম ডিফল্টে (ডার্ক + টিল) ফিরিয়ে নেবেন?'))return;
  try{
    const d=await api('/api/admin/settings/reset',{method:'POST'});
    applyTheme(d.settings);fillThemeForm(d.settings);updateThemePreview();
    showMsg($('#themeMsg'),'থিম ডিফল্টে ফিরিয়ে দেওয়া হয়েছে।','ok');
  }catch(err){showMsg($('#themeMsg'),err.message,'error');}
};

// ---- Admin navigation ----
// Each nav item opens its own dedicated admin page/section: Dashboard
// (stats), Users, Website Theme, Membership Requests, Activity.
let adminSection='overview';
function showAdminSection(name){
  adminSection=name;
  $$('#adminNav .tab').forEach(x=>x.classList.toggle('active',x.dataset.adminSection===name));
  ['overview','users','theme','requests','activity'].forEach(x=>$('#adminSec-'+x).classList.toggle('hidden',x!==name));
  if(name==='theme')loadThemeForm();
}
$$('#adminNav .tab').forEach(b=>b.onclick=()=>showAdminSection(b.dataset.adminSection));

// ---- Admin dashboard (admins only) ----
// Read-only on user data: the admin UI has NO edit/delete buttons for
// user links, folders or accounts — only plan/role change and block/unblock.
async function loadAdmin(){
  try{
    const s=await api('/api/admin/stats');
    $('#adminStats').innerHTML=[
      ['মোট ইউজার',s.stats.totalUsers],['মোট লিংক',s.stats.totalLinks],
      ['মোট স্ক্যান',s.stats.totalScans],['এই মাসের স্ক্যান',s.stats.scansThisMonth],
      ['নতুন ইউজার (৭ দিন)',s.stats.newUsers7d],['বন্ধ অ্যাকাউন্ট',s.stats.blockedUsers],
    ].map(([k,v])=>`<div class="card"><b>${esc(k)}</b><p style="font-size:28px;margin:4px 0">${v}</p></div>`).join('');
    const u=await api('/api/admin/users');
    // Membership is shown as 3 options (Free / Premium / VIP); the server
    // stores Premium as plan key 'standard', so map it back for display.
    const memVal=x=>{const k=x.memberRole||x.plan||'free';return k==='standard'?'premium':k;};
    const memLabel=x=>({free:'Free',premium:'Premium',vip:'VIP'}[memVal(x)]||memVal(x));
    $('#adminUsersBody').innerHTML=u.users.map(x=>`<tr>
      <td><a href="javascript:void(0)" onclick="openAdminUser('${x.id}')">${esc(x.name||x.email)}</a><br><small>${esc(x.email)}</small><br><small>Joined: ${esc((x.createdAt||'').slice(0,10))}</small></td>
      <td>${x.role==='admin'?'Admin':memLabel(x)}</td>
      <td>${x.role==='admin'?'—':(x.accessRole==='viewer'?'Viewer — read-only':'Editor — full use')}</td>
      <td>${x.linksCount} (${x.activeLinks} active)</td><td><b>${x.scans}</b></td>
      <td>${esc(x.status)}</td>
      <td>${x.role==='admin'?'—':`<button class="btn" onclick="openAdminUser('${x.id}')">View activity</button>
        <label class="small">মেম্বারশিপ <select onchange="adminSetPlan('${x.id}',this.value)">
          <option value="free" ${memVal(x)==='free'?'selected':''}>Free</option>
          <option value="premium" ${memVal(x)==='premium'?'selected':''}>Premium</option>
          <option value="vip" ${memVal(x)==='vip'?'selected':''}>VIP</option></select></label>
        <label class="small">অ্যাক্সেস রোল <select onchange="adminSetAccess('${x.id}',this.value)">
          <option value="editor" ${x.accessRole!=='viewer'?'selected':''}>Editor</option>
          <option value="viewer" ${x.accessRole==='viewer'?'selected':''}>Viewer</option></select></label>
        <button class="btn ${x.status==='blocked'?'':'btn-danger'}" onclick="adminToggleStatus('${x.id}','${x.status}')">${x.status==='blocked'?'চালু করুন':'বন্ধ করুন'}</button>`}</td>
    </tr>`).join('');
    const r=await api('/api/admin/plan-requests?status=pending');
    $('#adminRequests').innerHTML=r.requests.length?r.requests.map(x=>`<p>${esc(x.email)}: ${esc(x.fromPlan)} → <b>${esc(x.toPlan)}</b> (${esc((x.createdAt||'').slice(0,10))})
      <button class="btn btn-primary" onclick="adminDecideRequest('${x.id}','approve')">Approve</button>
      <button class="btn btn-danger" onclick="adminDecideRequest('${x.id}','reject')">Reject</button></p>`).join(''):'<p class="muted">কোনো pending অনুরোধ নেই।</p>';
    const a=await api('/api/admin/activity?limit=50');
    $('#adminActivity').innerHTML=a.activity.map(x=>`<p><small>${esc((x.createdAt||'').replace('T',' ').slice(0,19))}</small> — <b>${esc(x.email||'')}</b> ${esc(x.action)}: ${esc(x.details||'')}</p>`).join('')||'<p class="muted">এখনো কোনো অ্যাক্টিভিটি নেই।</p>';
    // Keep the admin on the section they were viewing (Users / Theme /
    // Requests / Activity) instead of jumping back to Overview.
    showAdminSection(adminSection);
  }catch(err){showMsg($('#adminMsg'),err.message,'error');}
}
// Dedicated per-user control page: "View activity" / a user name opens
// this page (not an inline box). Read-only on user data — the admin
// changes only membership / access role / status from here.
let adminUserCurrentId=null;
window.openAdminUser=async id=>{
  adminUserCurrentId=id;
  const d=await api('/api/admin/users/'+id);
  const x=d.user, c=d.counts||{}, L=d.limits||{};
  const memVal=x.memberRole==='standard'?'premium':(x.memberRole||x.plan||'free');
  $('#adminUserTitle').textContent='ইউজার কন্ট্রোল: '+(x.name||x.email);
  $('#adminUserInfo').innerHTML=[
    ['নাম',x.name||'—'],['ইমেইল',x.email],
    ['মেম্বারশিপ',L.membershipLabel||memVal],['অ্যাক্সেস রোল',x.accessRole==='viewer'?'Viewer — read-only':'Editor — full use'],
    ['স্ট্যাটাস',x.status],['Joined', (x.createdAt||'').slice(0,10)],
    ['Last active',(x.lastActiveAt||'').replace('T',' ').slice(0,19)||'—'],
    ['লিংক',`${c.linksActive||0} active · ${c.linksTrashed||0} Trash-এ`],
  ].map(([k,v])=>`<div class="card"><b>${esc(k)}</b><p style="margin:4px 0">${esc(String(v))}</p></div>`).join('');
  const isAdmin=x.role==='admin';
  $('#adminUserControls').innerHTML=isAdmin?'<p class="muted">এটা অ্যাডমিন অ্যাকাউন্ট — এর মেম্বারশিপ/রোল/স্ট্যাটাস বদলানো যায় না।</p>':`
    <div class="row">
      <label>মেম্বারশিপ
        <select id="adminUserPlanSel">
          <option value="free" ${memVal==='free'?'selected':''}>Free</option>
          <option value="premium" ${memVal==='premium'?'selected':''}>Premium — Digital Standard</option>
          <option value="vip" ${memVal==='vip'?'selected':''}>VIP — QR VIP</option>
        </select></label>
      <label>অ্যাক্সেস রোল
        <select id="adminUserAccessSel">
          <option value="editor" ${x.accessRole!=='viewer'?'selected':''}>Editor — full use</option>
          <option value="viewer" ${x.accessRole==='viewer'?'selected':''}>Viewer — read-only</option>
        </select></label>
      <button class="btn btn-primary" onclick="adminUserSaveControls()">Save changes</button>
      <button class="btn ${x.status==='blocked'?'':'btn-danger'}" onclick="adminToggleStatus('${x.id}','${x.status}')">${x.status==='blocked'?'অ্যাকাউন্ট চালু করুন':'অ্যাকাউন্ট বন্ধ করুন'}</button>
    </div>
    <p class="muted small">VIP নিতে হলে আগে Premium লাগবে। অ্যাডমিন ইউজারের লিংক/ফোল্ডার এডিট বা ডিলিট করতে পারে না — সেটা শুধু ইউজার নিজেই পারে।</p>`;
  const yesNo=v=>v?'হ্যাঁ':'না';
  $('#adminUserLimits').innerHTML=[
    ['মেম্বারশিপ',L.membershipLabel||'—'],
    ['অ্যাক্সেস রোল',x.accessRole==='viewer'?'Viewer — শুধু দেখতে পারে, বানানো/এডিট/ডিলিট করতে পারে না':'Editor — সব করতে পারে'],
    ['Stored links (বানানো / লিমিট)',`${c.linksActive+(c.linksTrashed||0)} / ${L.storedLinks||'—'}`],
    ['Redirects / month',L.redirectsPerMonth||'—'],
    ['Bulk create',yesNo(L.bulk)],
    ['ফোল্ডার',yesNo(L.folders)],
    ['Custom alias',yesNo(L.customAlias)],
    ['QR ডাউনলোড',L.qr||'—'],
    ['Daily redirect cap',L.dailyCap||'—'],
    ['URL approval',L.approval||'—'],
  ].map(([k,v])=>`<tr><td>${esc(k)}</td><td><b>${esc(String(v))}</b></td></tr>`).join('');
  $('#adminUserCounts').innerHTML=[
    ['লিংক বানিয়েছে',c.linksCreated||0],['ফোল্ডার',c.folders||0],
    ['মোট স্ক্যান',c.scans||0],['QR ডাউনলোড',c.qrDownloads||0],
    ['Bulk create',c.bulkCreates||0],['লগইন',c.logins||0],
    ['লিংক এডিট',c.linkEdits||0],['লিংক ডিলিট',c.linkDeletes||0],
  ].map(([k,v])=>`<div class="card"><b>${esc(k)}</b><p style="font-size:24px;margin:4px 0">${v}</p></div>`).join('');
  $('#adminUserLinks').innerHTML=d.links.map(l=>`<tr><td>${esc(l.label)}</td><td><a href="${l.shortUrl}" target="_blank" rel="noopener">${l.shortUrl}</a></td><td>${esc(l.destination)}</td><td><b>${l.scans}</b></td><td>${esc(l.availability||'Available')}</td></tr>`).join('')||'<tr><td colspan="5">কোনো লিংক নেই।</td></tr>';
  $('#adminUserRequests').innerHTML=(d.planRequests||[]).map(r=>`<p>${esc(r.fromPlan)} → <b>${esc(r.toPlan)}</b> — ${esc(r.status)} (${esc((r.createdAt||'').slice(0,10))})${r.decidedBy?` · সিদ্ধান্ত: ${esc(r.decidedBy)}`:''}</p>`).join('')||'<p class="muted">কোনো মেম্বারশিপ অনুরোধ নেই।</p>';
  $('#adminUserActivity').innerHTML=d.activity.map(a=>`<p><small>${esc((a.createdAt||'').replace('T',' ').slice(0,19))}</small> — ${esc(a.action)}: ${esc(a.details||'')}</p>`).join('')||'<p class="muted">কোনো অ্যাক্টিভিটি নেই।</p>';
  hideMsg($('#adminUserMsg'));
  await showView('admin-user');
};
window.viewAdminUser=window.openAdminUser; // old name, same page
window.adminUserSaveControls=async()=>{
  const id=adminUserCurrentId;if(!id)return;
  try{
    await api('/api/admin/users/'+id+'/plan',{method:'POST',body:JSON.stringify({plan:$('#adminUserPlanSel').value})});
    await api('/api/admin/users/'+id+'/access',{method:'POST',body:JSON.stringify({accessRole:$('#adminUserAccessSel').value})});
    toast('মেম্বারশিপ আর অ্যাক্সেস রোল বদলানো হয়েছে।');
    await openAdminUser(id);
  }catch(err){showMsg($('#adminUserMsg'),err.message,'error');}
};
// Back from the per-user page: both the top and the bottom buttons do
// the same thing — back to the Users list of the Admin Dashboard. The
// per-user page used to have only one back button at the very top, so
// after scrolling down to the links/activity there was no way back.
$$('.adminUserBackBtn').forEach(b=>b.onclick=async()=>{adminSection='users';await loadAdmin();await showView('admin');});
// Create User (admin only): the form posts to POST /api/admin/users.
$('#createUserBtn').onclick=()=>{hideMsg($('#createUserMsg'));$('#createUserForm').reset();openModal('createUserModal');};
$('#createUserForm').onsubmit=async e=>{
  e.preventDefault();const fd=new FormData(e.target);
  try{
    const d=await api('/api/admin/users',{method:'POST',body:JSON.stringify({name:fd.get('name'),email:fd.get('email'),password:fd.get('password'),plan:fd.get('plan'),accessRole:fd.get('accessRole'),status:fd.get('status')})});
    closeModal('createUserModal');toast('ইউজার বানানো হয়েছে: '+d.user.email);await loadAdmin();
  }catch(err){showMsg($('#createUserMsg'),err.message,'error');}
};
window.adminSetPlan=async(id,plan)=>{
  if(!plan)return;
  try{await api('/api/admin/users/'+id+'/plan',{method:'POST',body:JSON.stringify({plan})});toast('মেম্বারশিপ বদলানো হয়েছে।');await loadAdmin();}
  catch(err){alert(err.message);await loadAdmin();}
};
window.adminSetAccess=async(id,accessRole)=>{
  try{await api('/api/admin/users/'+id+'/access',{method:'POST',body:JSON.stringify({accessRole})});toast('অ্যাক্সেস রোল বদলানো হয়েছে।');await loadAdmin();}
  catch(err){alert(err.message);await loadAdmin();}
};
window.adminToggleStatus=async(id,status)=>{
  const next=status==='blocked'?'active':'blocked';
  if(!confirm(status==='blocked'?'এই অ্যাকাউন্ট চালু করবেন?':'এই অ্যাকাউন্ট বন্ধ করবেন? লগইন আর লিংক বানানো বন্ধ হবে, কিন্তু আগের লিংকগুলো মুছবে না।'))return;
  try{await api('/api/admin/users/'+id+'/status',{method:'POST',body:JSON.stringify({status:next})});toast(next==='blocked'?'অ্যাকাউন্ট বন্ধ করা হয়েছে।':'অ্যাকাউন্ট চালু করা হয়েছে।');await loadAdmin();}
  catch(err){alert(err.message);}
};
window.adminDecideRequest=async(id,decision)=>{
  try{await api('/api/admin/plan-requests/'+id+'/'+decision,{method:'POST'});toast(decision==='approve'?'অনুরোধ অনুমোদন করা হয়েছে — প্ল্যান বদলে গেছে।':'অনুরোধ বাতিল করা হয়েছে।');await loadAdmin();}
  catch(err){alert(err.message);}
};

// ---- Membership ----
// The plan dialog shows the current plan + a REQUEST option only.
// Direct plan change is gone: the buttons that used to change the plan
// immediately were removed (2026-12-06, Al's rule).
$('#planBtn').onclick=async()=>{
  const d=await api('/api/plans/me');
  $('#planCurrent').textContent='Current plan: '+d.plan.name;
  $('#planUsage').textContent=d.usage.usageText+' · Redirects: '+d.plan.redirectsPerMonth;
  const rows=[['Feature','Free','Digital Standard','QR VIP']].concat(d.comparison);
  $('#planTable').innerHTML='<table><thead><tr>'+rows[0].map(h=>`<th>${h}</th>`).join('')+'</tr></thead><tbody>'+rows.slice(1).map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')+'</tbody></table>';
  const pend=d.pendingRequest;
  const pm=$('#planPendingMsg');
  if(pend){pm.textContent=`আপনার অনুরোধ pending আছে: ${pend.toPlan} (${(pend.createdAt||'').slice(0,10)}) — অ্যাডমিন সিদ্ধান্ত নিলে প্ল্যান বদলে যাবে।`;pm.classList.remove('hidden');}
  else pm.classList.add('hidden');
  openModal('planModal');
};
$('#requestPlanBtn').onclick=async()=>{
  const plan=$('#planRequestSelect').value;
  try{
    await api('/api/plans/request',{method:'POST',body:JSON.stringify({plan})});
    showMsg($('#planMsg'),'অনুরোধ পাঠানো হয়েছে। অ্যাডমিন অনুমোদন করলে প্ল্যান বদলে যাবে।','ok');
    await loadMe();
  }catch(err){showMsg($('#planMsg'),err.message,'error');}
};

// Load the site-wide theme first (public read, works logged-out too),
// then the current user — so the login page itself already shows the
// admin's chosen theme.
loadThemeSettings().finally(()=>loadMe());

// Android app shell: the APK loads this site with ?appv=N (its
// versionCode). Inside the app, hide the "download the app" strips and
// offer an update banner when a newer APK is published.
(function(){
  const appv = new URLSearchParams(location.search).get('appv');
  if(!appv) return;
  document.querySelectorAll('.app-strip').forEach(el=>el.classList.add('hidden'));
  const mine = parseInt(appv, 10) || 0;
  fetch('/api/app-version').then(r=>r.json()).then(d=>{
    if(!d || !d.ok || !(d.versionCode > mine)) return;
    if(localStorage.getItem('qrAppUpdateDismissed') === String(d.versionCode)) return;
    const bar = document.createElement('div');
    bar.className = 'app-update-banner';
    bar.innerHTML = '<span>নতুন আপডেট এসেছে (v' + d.versionName + ')</span>'
      + '<a class="btn btn-primary" href="/download/qr-generator.apk" download>আপডেট ডাউনলোড</a>'
      + '<button class="btn btn-ghost" type="button" aria-label="বন্ধ করুন">✕</button>';
    bar.querySelector('button').onclick = () => {
      localStorage.setItem('qrAppUpdateDismissed', String(d.versionCode));
      bar.remove();
    };
    document.body.appendChild(bar);
  }).catch(()=>{});
})();
