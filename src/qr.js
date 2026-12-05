// src/qr.js — QR generation only. No routing, no plan logic here
// (plan gating for SVG lives in routes/qr.js, which asks src/plans.js).
const QRCode = require('qrcode');
async function pngBuffer(url) {
  return QRCode.toBuffer(url, { width: 512, margin: 2 });
}
async function svgString(url) {
  return QRCode.toString(url, { type: 'svg', margin: 2 });
}
async function dataUrl(url) {
  return QRCode.toDataURL(url, { width: 512, margin: 2 });
}
module.exports = { pngBuffer, svgString, dataUrl };
