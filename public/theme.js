// public/theme.js — shared site-wide theme helpers, used by index.html
// (app.js) and the standalone QR Studio page (studio.js). The theme is
// loaded from GET /api/settings on every page load (no login needed to
// READ it) and applied as CSS variables, so the admin's theme shows on
// the login page, My links, Trash, Create, Bulk, plan dialog, QR design
// popup, Admin dashboard, user control page and QR Studio — for every
// user. Defaults match the dark-teal look, so nothing changes visually
// until the admin saves a new theme.
let currentTheme = null;
const THEME_DEFAULTS = { accentColor:'#14b8a6', backgroundColor:'#0f1115', cardColor:'#1a1d23', textColor:'#f1f3f5', mutedColor:'#9aa3af', headingFontFamily:'system', headingFontSize:22, headingFontWeight:700, headingFontStyle:'normal', bodyFontFamily:'system', bodyFontSize:15, bodyLineHeight:1.5, buttonBackgroundColor:'#2dd4bf', buttonTextColor:'#062a26', buttonFontSize:14, buttonFontFamily:'system', buttonBorderRadius:10 };
const THEME_FONT_STACKS = { system:'system-ui,-apple-system,"Segoe UI",sans-serif', arial:'Arial,Helvetica,sans-serif', verdana:'Verdana,Geneva,sans-serif', georgia:'Georgia,"Times New Roman",serif', times:'"Times New Roman",Times,serif', courier:'"Courier New",Courier,monospace', tahoma:'Tahoma,Geneva,sans-serif' };
const THEME_FONT_LABELS = { system:'System (ডিফল্ট)', arial:'Arial', verdana:'Verdana', georgia:'Georgia (serif)', times:'Times New Roman (serif)', courier:'Courier New (monospace)', tahoma:'Tahoma' };
function applyTheme(s){
  if(!s) return;
  const r=document.documentElement.style;
  const stack=k=>THEME_FONT_STACKS[k]||THEME_FONT_STACKS.system;
  r.setProperty('--accent', s.accentColor);
  r.setProperty('--accent-bright', s.accentColor);
  r.setProperty('--accent-dark', s.accentColor);
  r.setProperty('--link', s.accentColor);
  r.setProperty('--bg', s.backgroundColor);
  r.setProperty('--surface', s.cardColor);
  r.setProperty('--surface-2', s.cardColor);
  r.setProperty('--text', s.textColor);
  r.setProperty('--muted', s.mutedColor);
  r.setProperty('--heading-font', stack(s.headingFontFamily));
  r.setProperty('--heading-size', s.headingFontSize+'px');
  r.setProperty('--heading-weight', String(s.headingFontWeight));
  r.setProperty('--heading-style', s.headingFontStyle);
  r.setProperty('--body-font', stack(s.bodyFontFamily));
  r.setProperty('--body-size', s.bodyFontSize+'px');
  r.setProperty('--body-line-height', String(s.bodyLineHeight));
  r.setProperty('--btn-bg', s.buttonBackgroundColor);
  r.setProperty('--btn-color', s.buttonTextColor);
  r.setProperty('--btn-font', stack(s.buttonFontFamily));
  r.setProperty('--btn-size', s.buttonFontSize+'px');
  r.setProperty('--btn-radius', s.buttonBorderRadius+'px');
  currentTheme = s;
}
// Fetch the saved theme (public read) and apply it. Resolves with the
// settings (or defaults on any error) so callers can chain off it.
async function loadThemeSettings(){
  try{
    const r=await fetch('/api/settings');
    const d=await r.json();
    if(d.fonts && d.fonts.length && typeof themeFonts!=='undefined') themeFonts=d.fonts;
    applyTheme(d.settings);
    return d.settings;
  }catch{ applyTheme(THEME_DEFAULTS); return THEME_DEFAULTS; }
}
