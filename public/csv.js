// public/csv.js — shared CSV helpers for the Dynamic Bulk page (index.html)
// and the QR Studio page (studio.html). ONE parser, used by both pages:
// BOM-aware decoding (UTF-8 / UTF-16LE / UTF-16BE — Excel often saves
// CSVs as UTF-16LE, especially with Bengali titles), header skipping and
// quoted-comma rows. Mirrors the server decoder in src/routes/bulk.js
// (decodeCsvBuffer) so client and server read the same file the same way.
function decodeCsvBytes(buf){
  const b=new Uint8Array(buf);
  if(b[0]===0xFF&&b[1]===0xFE)return new TextDecoder('utf-16le').decode(buf.slice(2));
  if(b[0]===0xFE&&b[1]===0xFF)return new TextDecoder('utf-16be').decode(buf.slice(2));
  if(b[0]===0xEF&&b[1]===0xBB&&b[2]===0xBF)return new TextDecoder('utf-8').decode(buf.slice(3));
  return new TextDecoder('utf-8').decode(buf);
}
// Split one CSV line on commas, honouring "quoted, commas" ("" = a quote).
function parseCsvLine(line){
  const out=[];let cur='',quoted=false;
  for(let i=0;i<line.length;i++){
    const ch=line[i];
    if(quoted){
      if(ch==='"'){
        if(line[i+1]==='"'){cur+='"';i++;}
        else quoted=false;
      }else cur+=ch;
    }else if(ch==='"')quoted=true;
    else if(ch===','){out.push(cur);cur='';}
    else cur+=ch;
  }
  out.push(cur);
  return out.map(s=>s.trim());
}
function splitCsvLines(text){
  return String(text||'').replace(/^\uFEFF/,'').split(/\r?\n/);
}
// Count usable rows (blank lines and a header row do not count). The
// header is a first line whose first cell is "title" or "label".
function countCsvRows(text){
  const lines=splitCsvLines(text).map(l=>l.trim()).filter(l=>l);
  if(lines.length&&/^(title|label)([,\t|]|$)/i.test(lines[0]))lines.shift();
  return lines.length;
}
// Studio CSV rows: Col1 = title, Col2 = URL (header row skipped).
// A line with only one cell is a URL with no title. Returns
// [{title, content}] — ready to send to POST /api/studio/bulk as items.
function parseTitleUrlRows(text){
  const lines=splitCsvLines(text).map(l=>l.trim()).filter(l=>l);
  if(lines.length){
    const first=parseCsvLine(lines[0]);
    if(first.length&&/^title$/i.test(first[0]))lines.shift();
  }
  return lines.map(line=>{
    const cells=parseCsvLine(line);
    if(cells.length>=2)return {title:cells[0],content:cells.slice(1).join(',')};
    return {title:'',content:cells[0]||''};
  });
}
