// public/studio.js — QR Studio standalone page (studio.html).
// Own session/state: everything generated here lives only on this page
// (stResults) — nothing is ever written to the Dynamic QR links store.
// Login required (checked on load via /api/auth/me; logged-out users go
// back to /). Free = 10 generations/day, Premium/VIP = unlimited (the
// limit is enforced server-side — the UI only displays it).
// A generation returns PNG + JPG + SVG at once, so every download below
// is pure client-side from the returned data URLs and never counts again.
// Live previews (preview:true) and ZIP downloads never count either.
const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
let currentPlan = 'free';
let stType = 'url';
let stResults = [];   // {type, content, title, filename, png, jpg, svg, sel}
let stCsvItems = [];  // [{type:'url', title, content}] from the CSV file
let stPreviewTimer = null, stZipPreviewTimer = null;
let stZipScope = 'all', stZipFormat = 'png';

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

// ---- Auth: separate page, own login check ----
$('#brandHomeBtn').onclick=()=>{location.href='/';};
$('#logoutBtn').onclick=async()=>{await fetch('/api/auth/logout',{method:'POST'});location.href='/';};
async function init(){
  await loadThemeSettings();
  try{
    const d=await api('/api/auth/me');
    currentPlan=d.user.plan||'free';
    $('#userEmail').textContent=d.user.email+' ('+(currentPlan==='standard'?'Digital Standard':currentPlan==='vip'?'QR VIP':'Free')+')';
    $('#userBox').classList.remove('hidden');
    stLoadDesign(); // last design (shared with the Dynamic popup)
    await loadUsage();
  }catch{ location.href='/'; }
}
function planIsFree(){return currentPlan!=='standard'&&currentPlan!=='vip';}

// ---- Usage line ----
function usageText(u){
  if(u.limit===null||u.limit===undefined)return `আনলিমিটেড — আজ ${u.used}টি QR বানানো হয়েছে।`;
  return `আজ ${u.used}/${u.limit}টি ব্যবহার হয়েছে — বাকি ${u.remaining===null?'—':u.remaining}টি।`;
}
function applyUsage(u){
  $('#studioUsage').textContent=usageText(u);
  const free=u.limit!==null&&u.limit!==undefined;
  $('#stGenerateBtn').disabled=free&&u.remaining===0;
  $('#stBulkGenerateBtn').disabled=free&&u.remaining===0;
  $('#stCsvGenerateBtn').disabled=free&&u.remaining===0;
  $('#stZipAllSvgBtn').disabled=free||!stResults.length;
  const svgOpt=$('#stZipFormat').querySelector('option[value="svg"]');
  if(svgOpt)svgOpt.disabled=free;
}
async function loadUsage(){
  try{applyUsage(await api('/api/studio/usage'));}
  catch(err){showMsg($('#studioMsg'),err.message,'error');}
}

// ---- Design (page section) ----
// Presets set QR colour + background + border within this codebase's
// design model (size/dark/light/borderPx/ecc — there is no border-colour
// or corner-radius field here). Values follow the preview's presets.
const ST_PRESETS={
  classic:{size:1024,dark:'#000000',light:'#ffffff',border:4,ecc:'M'},
  blue:{size:1024,dark:'#0f3d91',light:'#ffffff',border:4,ecc:'M'},
  dark:{size:1024,dark:'#ffffff',light:'#111827',border:4,ecc:'M'},
  green:{size:1024,dark:'#064e3b',light:'#ecfdf5',border:4,ecc:'M'},
};
const QR_DESIGN_KEY='qrDesign'; // SAME key as the Dynamic popup (app.js)
const ST_SIZE_ERROR='QR সাইজ ৬৪ থেকে ২০৪৮ পিক্সেলের মধ্যে হতে হবে। যেমন 160 লিখলে QR হবে 160x160।';
// Main design section: Custom size works exactly like the ZIP popup —
// a "Custom…" option in #stSize plus a 64–2048 number input. Returns
// {error} (same message as the ZIP popup) when Custom is invalid, so a
// bad size blocks the generate instead of silently falling back to 1024.
function stDesign(){
  let size;
  if($('#stSize').value==='custom'){
    size=Number($('#stSizeCustom').value);
    if(!Number.isInteger(size)||size<64||size>2048)return {error:ST_SIZE_ERROR};
  }else size=Number($('#stSize').value);
  return {size,dark:$('#stDark').value,light:$('#stLight').value,borderPx:Number($('#stBorder').value)||0,ecc:$('#stEcc').value};
}
function stSyncSizeWrap(){
  $('#stSizeCustomWrap').classList.toggle('hidden',$('#stSize').value!=='custom');
}
function stApplyDesignToPage(d){
  const size=Number(d.size)||1024;
  const sizes=[512,1024,2048];
  if(sizes.includes(size)){$('#stSize').value=String(size);$('#stSizeCustom').value='';}
  else{$('#stSize').value='custom';$('#stSizeCustom').value=size;}
  $('#stDark').value=d.dark||'#000000';
  $('#stLight').value=d.light||'#ffffff';
  $('#stBorder').value=(d.margin!==undefined?d.margin:(d.border||4));
  $('#stEcc').value=d.ecc||'M';
  stSyncSizeWrap();
}
function stSaveDesign(d){
  try{localStorage.setItem(QR_DESIGN_KEY,JSON.stringify(d));}catch{}
}
function stLoadDesign(){
  try{
    const d=JSON.parse(localStorage.getItem(QR_DESIGN_KEY)||'null');
    if(d)stApplyDesignToPage(d);
  }catch{}
}
function stSavePageDesign(){
  const d=stDesign();
  if(d.error)return; // invalid Custom size is never saved
  stSaveDesign({size:d.size,dark:d.dark,light:d.light,border:d.borderPx>0,margin:d.borderPx,ecc:d.ecc});
}
$$('.st-preset').forEach(b=>b.onclick=()=>{
  const p=ST_PRESETS[b.dataset.preset];if(!p)return;
  stApplyDesignToPage({size:p.size,dark:p.dark,light:p.light,margin:p.border,ecc:p.ecc});
  stSaveDesign({size:p.size,dark:p.dark,light:p.light,border:true,margin:p.border,ecc:p.ecc});
  stSchedulePreview();
  toast('প্রিসেট লাগানো হয়েছে: '+b.textContent);
});
['stSize','stSizeCustom','stEcc','stDark','stLight','stBorder'].forEach(id=>{
  const el=document.getElementById(id);
  if(el){el.addEventListener('input',()=>{stSyncSizeWrap();stSavePageDesign();stSchedulePreview();});el.addEventListener('change',()=>{stSyncSizeWrap();stSavePageDesign();stSchedulePreview();});}
});

// ---- Tabs: Single / Bulk / CSV ----
function stShowTab(tab){
  ['Single','Bulk','Csv'].forEach(t=>$('#stTab'+t).classList.toggle('active',t===tab));
  $('#stSecSingle').classList.toggle('hidden',tab!=='Single');
  $('#stSecBulk').classList.toggle('hidden',tab!=='Bulk');
  $('#stSecCsv').classList.toggle('hidden',tab!=='Csv');
}
$('#stTabSingle').onclick=()=>stShowTab('Single');
$('#stTabBulk').onclick=()=>stShowTab('Bulk');
$('#stTabCsv').onclick=()=>stShowTab('Csv');

// ---- Single QR ----
function stSetType(t){
  stType=t;
  $('#stTypeUrl').classList.toggle('active',t==='url');
  $('#stTypeText').classList.toggle('active',t==='text');
  $('#stUrlWrap').classList.toggle('hidden',t!=='url');
  $('#stTextWrap').classList.toggle('hidden',t!=='text');
  stSchedulePreview();
}
$('#stTypeUrl').onclick=()=>stSetType('url');
$('#stTypeText').onclick=()=>stSetType('text');
function stContentValue(){return stType==='url'?$('#stContent').value:$('#stText').value;}
function stSchedulePreview(){
  clearTimeout(stPreviewTimer);
  stPreviewTimer=setTimeout(()=>stPreview(),400);
}
async function stPreview(){
  const content=stContentValue();
  if(!content.trim())return;
  const design=stDesign();
  if(design.error)return; // preview errors stay silent — Generate shows the real error
  try{
    const d=await api('/api/studio/generate',{method:'POST',body:JSON.stringify({type:stType,content,title:$('#stTitle').value,design,preview:true})});
    $('#stPreviewImg').src=d.png;
    $('#stPreviewImg').classList.remove('hidden');
  }catch{/* preview errors stay silent — Generate shows the real error */}
}
['stContent','stText','stTitle'].forEach(id=>{
  const el=document.getElementById(id);
  if(el)el.addEventListener('input',stSchedulePreview);
});
function stFileNameFor(filename, fmt){
  return filename.replace(/\.png$/i,'.'+fmt);
}
function stAddResult(r){
  stResults.push({...r,sel:false});
  renderResults();
}
$('#stGenerateBtn').onclick=async()=>{
  const content=stContentValue();
  if(!content.trim())return showMsg($('#studioMsg'),stType==='url'?'URL লিখুন।':'লেখা লিখুন।','error');
  const design=stDesign();
  if(design.error)return showMsg($('#studioMsg'),design.error,'error');
  try{
    const d=await api('/api/studio/generate',{method:'POST',body:JSON.stringify({type:stType,content,title:$('#stTitle').value,design,preview:false})});
    applyUsage({used:d.used,limit:d.limit,remaining:d.remaining});
    stAddResult({type:stType,content,title:$('#stTitle').value,filename:d.filename,png:d.png,jpg:d.jpg,svg:d.svg});
    $('#stPreviewImg').src=d.png;
    $('#stPreviewImg').classList.remove('hidden');
    showMsg($('#studioMsg'),'QR বানানো হয়েছে! নিচে PNG / JPG / SVG ডাউনলোড করুন।','ok');
    toast('QR বানানো হয়েছে।');
  }catch(err){showMsg($('#studioMsg'),err.message,'error');}
};

// ---- Results list (this page's session only) ----
function renderResults(){
  $('#stResultCount').textContent=stResults.length?`(${stResults.length}টি)`:'';
  $('#stEmptyMsg').classList.toggle('hidden',stResults.length>0);
  $('#stResults').innerHTML=stResults.map((r,i)=>`<article class="studio-card">
    <input type="checkbox" class="st-sel" data-idx="${i}" ${r.sel?'checked':''} aria-label="Select ${esc(r.filename)}">
    <img src="${r.png}" alt="QR code">
    <div class="studio-card-main">
      <div class="studio-card-title">${esc(r.filename)}</div>
      <div class="muted small">${r.type==='url'?'URL':'Text'}${r.title?` · ${esc(r.title)}`:''}</div>
      <div class="actions">
        <button class="btn" data-act="dl" data-fmt="png" data-idx="${i}">PNG</button>
        <button class="btn" data-act="dl" data-fmt="jpg" data-idx="${i}">JPG</button>
        <button class="btn" data-act="dl" data-fmt="svg" data-idx="${i}" ${r.svg?'':'disabled title="Free প্ল্যানে শুধু PNG/JPG — SVG পেতে Premium লাগবে"'}>SVG</button>
      </div>
    </div>
  </article>`).join('');
  const any=stResults.length>0, anySel=stResults.some(r=>r.sel);
  $('#stZipAllPngBtn').disabled=!any;
  $('#stZipAllJpgBtn').disabled=!any;
  $('#stZipAllSvgBtn').disabled=!any||planIsFree();
  $('#stZipSelBtn').disabled=!anySel;
  $('#stManifestBtn').disabled=!any;
  $('#stClearBtn').disabled=!any;
}
$('#stResults').addEventListener('click',e=>{
  const b=e.target.closest('[data-act="dl"]');if(!b)return;
  const r=stResults[Number(b.dataset.idx)];if(!r)return;
  const fmt=b.dataset.fmt;
  const url=fmt==='png'?r.png:fmt==='jpg'?r.jpg:r.svg;
  if(!url)return;
  const a=document.createElement('a');a.href=url;a.download=stFileNameFor(r.filename,fmt);a.click();
});
$('#stResults').addEventListener('change',e=>{
  if(!e.target.classList.contains('st-sel'))return;
  const r=stResults[Number(e.target.dataset.idx)];if(!r)return;
  r.sel=e.target.checked;renderResults();
});
$('#stClearBtn').onclick=()=>{stResults=[];renderResults();hideMsg($('#studioMsg'));toast('ফলাফল মুছে ফেলা হয়েছে।');};
$('#stManifestBtn').onclick=()=>{
  if(!stResults.length)return;
  const q=v=>{v=String(v??'');return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const csv='filename,type,title,content\n'+stResults.map(r=>[r.filename,r.type,r.title,r.content].map(q).join(',')).join('\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  a.download='studio-manifest.csv';a.click();
};

// ---- Bulk QR ----
function stParseBulkLines(){
  const fmt=$('#stBulkFormat').value;
  const type=$('#stBulkType').value;
  const lines=$('#stBulkText').value.split(/\r?\n/).map(l=>l.trim()).filter(l=>l);
  return lines.map(line=>{
    let title='',content=line;
    if(fmt==='pipe'){
      const i=line.indexOf('|');
      if(i>=0){title=line.slice(0,i).trim();content=line.slice(i+1).trim();}
    }else if(fmt==='space'){
      const i=line.search(/\s/);
      if(i>=0){title=line.slice(0,i).trim();content=line.slice(i+1).trim();}
    }
    return {type,title,content};
  });
}
function stUpdateBulkCount(){
  const n=stParseBulkLines().length;
  $('#stBulkCount').textContent=n?`${n}টি সারি পাওয়া গেছে — Bulk QR বানান চাপলে তৈরি হবে।`:'';
}
$('#stBulkText').addEventListener('input',stUpdateBulkCount);
$('#stBulkFormat').addEventListener('change',stUpdateBulkCount);
$('#stBulkClearBtn').onclick=()=>{$('#stBulkText').value='';stUpdateBulkCount();hideMsg($('#studioMsg'));};
$('#stBulkGenerateBtn').onclick=async()=>{
  const items=stParseBulkLines();
  if(!items.length)return showMsg($('#studioMsg'),'কমপক্ষে এক লাইন লিখুন।','error');
  const design=stDesign();
  if(design.error)return showMsg($('#studioMsg'),design.error,'error');
  try{
    const d=await api('/api/studio/bulk',{method:'POST',body:JSON.stringify({items,design})});
    applyUsage({used:d.used,limit:d.limit,remaining:d.remaining});
    d.results.forEach(r=>stAddResult({type:r.type,content:items[r.index].content,title:r.title,filename:r.filename,png:r.png,jpg:r.jpg,svg:r.svg}));
    let html=`<b>${d.created}টি QR বানানো হয়েছে।</b>`;
    if(d.limitSkipped)html+=`<br>দৈনিক লিমিট শেষ হয়ে যাওয়ায় ${d.limitSkipped}টি বাদ গেছে।`;
    if(d.errors&&d.errors.length)html+='<br>ভুল সারি:<br>'+d.errors.map(x=>`সারি ${x.index+1}: ${esc(x.error)}`).join('<br>');
    showMsg($('#studioMsg'),'', 'ok');$('#studioMsg').innerHTML=html;
    toast(d.created+'টি QR বানানো হয়েছে।');
  }catch(err){showMsg($('#studioMsg'),err.message,'error');}
};

// ---- CSV Import ----
// File select ONLY reads the file — it never creates any QR. It decodes
// (UTF-8 / UTF-16, like the server does) and counts title,url rows.
// QRs are created ONLY when Generate from CSV is clicked.
$('#stCsvFile').onchange=async()=>{
  const file=$('#stCsvFile').files[0];
  if(!file)return;
  try{
    const text=decodeCsvBytes(await file.arrayBuffer()).replace(/^\uFEFF/,'');
    const rows=parseTitleUrlRows(text);
    stCsvItems=rows.map(r=>({type:'url',title:r.title,content:r.content}));
    if(!stCsvItems.length)return showMsg($('#stCsvCount'),'ফাইলে কোনো সারি পাওয়া যায়নি! ফরম্যাট: title,url','error');
    showMsg($('#stCsvCount'),`${stCsvItems.length}টি সারি পাওয়া গেছে — Generate from CSV চাপলে QR বানানো হবে।`,'ok');
  }catch{showMsg($('#stCsvCount'),'ফাইলটা পড়া যায়নি, আবার চেষ্টা করুন।','error');}
};
$('#stCsvSampleBtn').onclick=()=>{
  const csv='title,url\nঅধ্যায় ১,https://example.com/book\nChapter 3,https://example.com/page\n';
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  a.download='studio-sample.csv';a.click();
};
$('#stCsvGenerateBtn').onclick=async()=>{
  if(!stCsvItems.length)return showMsg($('#stCsvCount'),'একটা .csv ফাইল সিলেক্ট করুন।','error');
  const design=stDesign();
  if(design.error)return showMsg($('#stCsvCount'),design.error,'error');
  try{
    const d=await api('/api/studio/bulk',{method:'POST',body:JSON.stringify({items:stCsvItems,design})});
    applyUsage({used:d.used,limit:d.limit,remaining:d.remaining});
    d.results.forEach(r=>stAddResult({type:r.type,content:stCsvItems[r.index].content,title:r.title,filename:r.filename,png:r.png,jpg:r.jpg,svg:r.svg}));
    let html=`<b>${d.created}টি QR বানানো হয়েছে।</b>`;
    if(d.limitSkipped)html+=`<br>দৈনিক লিমিট শেষ হয়ে যাওয়ায় ${d.limitSkipped}টি বাদ গেছে।`;
    if(d.errors&&d.errors.length)html+='<br>ভুল সারি:<br>'+d.errors.map(x=>`সারি ${x.index+1}: ${esc(x.error)}`).join('<br>');
    showMsg($('#stCsvCount'),'', 'ok');$('#stCsvCount').innerHTML=html;
    $('#stCsvFile').value='';
    toast(d.created+'টি QR বানানো হয়েছে।');
  }catch(err){showMsg($('#stCsvCount'),err.message,'error');}
};

// ---- ZIP style popup (Studio ZIP) ----
// Opens BEFORE any ZIP downloads: presets, custom size, QR/background
// colour, border, live preview. Only "Download ZIP" builds the ZIP.
// ZIP generation never counts towards the daily limit.
function stZipItems(){
  return stZipScope==='all'?stResults:stResults.filter(r=>r.sel);
}
function stZipReadDesign(){
  let size, margin;
  if($('#stZipSize').value==='custom'){
    size=Number($('#stZipSizeCustom').value);
    if(!Number.isInteger(size)||size<64||size>2048)return {error:'QR সাইজ ৬৪ থেকে ২০৪৮ পিক্সেলের মধ্যে হতে হবে। যেমন 160 লিখলে QR হবে 160x160।'};
  }else size=Number($('#stZipSize').value);
  const border=$('#stZipBorder').checked;
  if(!border)margin=0;
  else if($('#stZipMargin').value==='custom'){
    margin=Number($('#stZipMarginCustom').value);
    if(!Number.isInteger(margin)||margin<0||margin>50)return {error:'বর্ডার ০ থেকে ৫০ পিক্সেলের মধ্যে হতে হবে।'};
    if(2*margin>=size)return {error:'বর্ডার সাইজ QR সাইজের অর্ধেকের চেয়ে ছোট হতে হবে।'};
  }else margin=Number($('#stZipMargin').value);
  return {size,dark:$('#stZipDark').value,light:$('#stZipLight').value,border,margin,ecc:$('#stZipEcc').value};
}
function stZipSyncWraps(){
  $('#stZipSizeCustomWrap').classList.toggle('hidden',$('#stZipSize').value!=='custom');
  $('#stZipMarginCustomWrap').classList.toggle('hidden',$('#stZipMargin').value!=='custom');
  const off=!$('#stZipBorder').checked;
  $('#stZipMargin').disabled=off;$('#stZipMarginCustom').disabled=off;
}
function stZipApplyDesign(d){
  const sizes=[512,1024,2048];
  if(sizes.includes(Number(d.size))){$('#stZipSize').value=String(d.size);$('#stZipSizeCustom').value='';}
  else{$('#stZipSize').value='custom';$('#stZipSizeCustom').value=Number(d.size)||'';}
  $('#stZipDark').value=d.dark||'#000000';$('#stZipLight').value=d.light||'#ffffff';
  $('#stZipBorder').checked=d.border!==false;
  const margins=[0,2,4];
  if(margins.includes(Number(d.margin))){$('#stZipMargin').value=String(d.margin);$('#stZipMarginCustom').value='';}
  else{$('#stZipMargin').value='custom';$('#stZipMarginCustom').value=Number(d.margin)||'';}
  $('#stZipEcc').value=d.ecc||'M';
  stZipSyncWraps();
}
function stZipSchedulePreview(){
  clearTimeout(stZipPreviewTimer);
  stZipPreviewTimer=setTimeout(()=>stZipUpdatePreview(),400);
}
async function stZipUpdatePreview(){
  const items=stZipItems();
  if(!items.length)return;
  const d=stZipReadDesign();
  if(d.error){showMsg($('#stZipMsg'),d.error,'error');return;}
  hideMsg($('#stZipMsg'));
  try{
    const r=await api('/api/studio/generate',{method:'POST',body:JSON.stringify({type:items[0].type,content:items[0].content,design:{size:d.size,dark:d.dark,light:d.light,margin:d.margin,ecc:d.ecc},preview:true})});
    $('#stZipPreview').src=r.png;
  }catch{/* preview errors stay silent — Download shows the real error */}
}
function stZipOnChange(){
  stZipSyncWraps();
  const d=stZipReadDesign();
  if(d.error){showMsg($('#stZipMsg'),d.error,'error');return;}
  hideMsg($('#stZipMsg'));
  stSaveDesign({size:d.size,dark:d.dark,light:d.light,border:d.border,margin:d.margin,ecc:d.ecc});
  stZipSchedulePreview();
}
['stZipSize','stZipSizeCustom','stZipDark','stZipLight','stZipBorder','stZipMargin','stZipMarginCustom','stZipEcc','stZipFormat'].forEach(id=>{
  const el=document.getElementById(id);
  if(el){el.addEventListener('input',stZipOnChange);el.addEventListener('change',stZipOnChange);}
});
$$('.st-zip-preset').forEach(b=>b.onclick=()=>{
  const p=ST_PRESETS[b.dataset.preset];if(!p)return;
  stZipApplyDesign({size:p.size,dark:p.dark,light:p.light,border:true,margin:p.border,ecc:p.ecc});
  stSaveDesign({size:p.size,dark:p.dark,light:p.light,border:true,margin:p.border,ecc:p.ecc});
  stZipSchedulePreview();
});
function openStZip(scope, format){
  const items=scope==='all'?stResults:stResults.filter(r=>r.sel);
  if(!items.length)return alert(scope==='all'?'আগে একটা QR বানান।':'আগে একটা QR সিলেক্ট করুন।');
  if(format==='svg'&&planIsFree())return alert('Free প্ল্যানে শুধু PNG/JPG ZIP করা যায় — SVG পেতে Premium লাগবে।');
  stZipScope=scope;stZipFormat=format;
  $('#stZipFormat').value=format;
  $('#stZipCount').textContent=(scope==='all'?'সব ':'সিলেক্ট করা ')+items.length+'টি QR-এর ZIP '+format.toUpperCase()+' ডাউনলোড হবে।';
  hideMsg($('#stZipMsg'));
  try{
    const d=JSON.parse(localStorage.getItem(QR_DESIGN_KEY)||'null');
    stZipApplyDesign(d||{size:1024,dark:'#000000',light:'#ffffff',border:true,margin:4,ecc:'M'});
  }catch{stZipApplyDesign({size:1024,dark:'#000000',light:'#ffffff',border:true,margin:4,ecc:'M'});}
  stZipUpdatePreview();
  openModal('stZipModal');
}
$('#stZipAllPngBtn').onclick=()=>openStZip('all','png');
$('#stZipAllJpgBtn').onclick=()=>openStZip('all','jpg');
$('#stZipAllSvgBtn').onclick=()=>openStZip('all','svg');
$('#stZipSelBtn').onclick=()=>{
  // Selected ZIP opens the popup with PNG preselected; the format can be
  // changed inside the popup.
  openStZip('selected','png');
};
$('#stZipFormat').addEventListener('change',e=>{
  stZipFormat=e.target.value;
  const items=stZipItems();
  $('#stZipCount').textContent=(stZipScope==='all'?'সব ':'সিলেক্ট করা ')+items.length+'টি QR-এর ZIP '+stZipFormat.toUpperCase()+' ডাউনলোড হবে।';
});
$('#stZipDownload').onclick=async()=>{
  const d=stZipReadDesign();
  if(d.error)return showMsg($('#stZipMsg'),d.error,'error');
  stSaveDesign({size:d.size,dark:d.dark,light:d.light,border:d.border,margin:d.margin,ecc:d.ecc});
  const items=stZipItems().map(r=>({type:r.type,content:r.content,title:r.title}));
  const format=$('#stZipFormat').value;
  try{
    const r=await fetch('/api/studio/zip',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items,format,design:{size:d.size,dark:d.dark,light:d.light,margin:d.margin,ecc:d.ecc}})});
    if(!r.ok){const data=await r.json().catch(()=>({}));throw new Error(data.error||'ZIP হয়নি।');}
    const blob=await r.blob();
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`studio-qr-${format}.zip`;a.click();
    closeModal('stZipModal');toast('QR ZIP ডাউনলোড হচ্ছে।');
  }catch(err){showMsg($('#stZipMsg'),err.message,'error');}
};

renderResults();
init();
