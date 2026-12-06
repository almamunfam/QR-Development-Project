// src/qr.js — QR generation only. No routing, no plan logic here
// (plan gating for SVG lives in routes/qr.js, which asks src/plans.js).
// Design options (all optional; omitting them keeps the old output):
//   size: PNG width/height in px (default 512)
//   dark: foreground colour, hex (default '#000000')
//   light: background colour, hex (default '#FFFFFF')
//   margin: quiet-zone / border in modules (default 2)
//   ecc: error correction level L/M/Q/H (default 'M')
const QRCode = require('qrcode');

function designOpts(opts) {
  const d = opts || {};
  return {
    width: d.size || 512,
    margin: d.margin === undefined ? 2 : d.margin,
    color: { dark: d.dark || '#000000', light: d.light || '#FFFFFF' },
    errorCorrectionLevel: d.ecc || 'M',
  };
}
async function pngBuffer(url, opts) {
  return QRCode.toBuffer(url, designOpts(opts));
}
async function svgString(url, opts) {
  const o = designOpts(opts);
  return QRCode.toString(url, { type: 'svg', margin: o.margin, color: o.color, errorCorrectionLevel: o.errorCorrectionLevel });
}
async function dataUrl(url, opts) {
  return QRCode.toDataURL(url, designOpts(opts));
}
module.exports = { pngBuffer, svgString, dataUrl, designOpts };
