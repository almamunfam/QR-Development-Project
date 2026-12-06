// src/qr.js — QR generation only. No routing, no plan logic here
// (plan gating for SVG lives in routes/qr.js, which asks src/plans.js).
// Design options (all optional; omitting them keeps the old output):
//   size: PNG width/height in px (default 512)
//   dark: foreground colour, hex (default '#000000')
//   light: background colour, hex (default '#FFFFFF')
//   ecc: error correction level L/M/Q/H (default 'M')
//   borderPx: quiet-zone / border thickness in PIXELS (0-50). When set,
//     the border is exactly that many px: the QR itself is rendered with
//     margin 0 at (size - 2*borderPx) px and centred on a size x size
//     canvas filled with the background colour. This compositing step is
//     needed because the `qrcode` library's `margin` option is in
//     *modules*, not px — e.g. margin 4 at 512 px would be a ~55 px
//     border (4 modules x ~14 px/module), not 4 px — so a px border
//     cannot be expressed through `margin` at all, and at large sizes a
//     small px border would round to 0 modules and vanish.
//   margin: LEGACY quiet-zone in modules (default 2). Only used when
//     borderPx is not given, so old callers / no-design requests
//     reproduce the old output exactly.
const QRCode = require('qrcode');
const { PNG } = require('pngjs');

function hexRgb(hex) {
  const h = String(hex || '#000000').replace('#', '');
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}

function designOpts(opts) {
  const d = opts || {};
  return {
    size: d.size || 512,
    dark: d.dark || '#000000',
    light: d.light || '#FFFFFF',
    ecc: d.ecc || 'M',
    // Explicit px border from the QR design popup; null = legacy margin.
    borderPx: (d.borderPx === undefined || d.borderPx === null) ? null : d.borderPx,
    // Legacy margin in modules, only used when borderPx is null.
    margin: d.margin === undefined ? 2 : d.margin,
  };
}

// PNG with an exact px border: render the QR margin-free at
// (size - 2*borderPx), then paste it centred on a size x size canvas
// filled with the background colour. Total output is exactly size x size
// and the frame is exactly borderPx on every side (the library renders
// the requested width exactly, verified for 64-2048 px).
async function pngBufferWithPxBorder(url, d) {
  const inner = d.size - 2 * d.borderPx;
  if (inner <= 0) throw new Error('বর্ডার সাইজ QR সাইজের অর্ধেকের চেয়ে ছোট হতে হবে।');
  const innerBuf = await QRCode.toBuffer(url, {
    width: inner, margin: 0,
    color: { dark: d.dark, light: d.light },
    errorCorrectionLevel: d.ecc,
  });
  const qr = PNG.sync.read(innerBuf);
  const out = new PNG({ width: d.size, height: d.size });
  const bg = hexRgb(d.light);
  for (let i = 0; i < out.data.length; i += 4) {
    out.data[i] = bg.r; out.data[i + 1] = bg.g; out.data[i + 2] = bg.b; out.data[i + 3] = 255;
  }
  // Centre defensively: the library renders the exact requested width,
  // so ox/oy are normally exactly borderPx; if it ever differed by a
  // pixel the QR still lands centred and the frame stays even.
  const ox = Math.round((d.size - qr.width) / 2);
  const oy = Math.round((d.size - qr.height) / 2);
  for (let y = 0; y < qr.height; y++) {
    const srcStart = y * qr.width * 4;
    const dstStart = ((oy + y) * d.size + ox) * 4;
    qr.data.copy(out.data, dstStart, srcStart, srcStart + qr.width * 4);
  }
  return PNG.sync.write(out);
}

async function pngBuffer(url, opts) {
  const d = designOpts(opts);
  if (d.borderPx === null) {
    return QRCode.toBuffer(url, {
      width: d.size, margin: d.margin,
      color: { dark: d.dark, light: d.light },
      errorCorrectionLevel: d.ecc,
    });
  }
  return pngBufferWithPxBorder(url, d);
}

// SVG with an exact px border: render margin-free, then wrap the module
// paths in a <g> scaled/translated so the QR sits at (borderPx,borderPx)
// inside a size x size viewBox over a background rect. The library's
// SVG coordinates are in module units (viewBox "0 0 <count> <count>"),
// so scale = (size - 2*borderPx) / count gives an exact px frame.
async function svgString(url, opts) {
  const d = designOpts(opts);
  if (d.borderPx === null) {
    return QRCode.toString(url, {
      type: 'svg', margin: d.margin,
      color: { dark: d.dark, light: d.light },
      errorCorrectionLevel: d.ecc,
    });
  }
  const inner = d.size - 2 * d.borderPx;
  if (inner <= 0) throw new Error('বর্ডার সাইজ QR সাইজের অর্ধেকের চেয়ে ছোট হতে হবে।');
  const created = QRCode.create(url, { errorCorrectionLevel: d.ecc });
  const count = created.modules.size;
  const innerSvg = await QRCode.toString(url, {
    type: 'svg', margin: 0,
    color: { dark: d.dark, light: d.light },
    errorCorrectionLevel: d.ecc,
  });
  const innerMarkup = innerSvg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const scale = inner / count;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${d.size}" height="${d.size}" viewBox="0 0 ${d.size} ${d.size}" shape-rendering="crispEdges"><rect width="${d.size}" height="${d.size}" fill="${d.light}"/><g transform="translate(${d.borderPx} ${d.borderPx}) scale(${scale})">${innerMarkup}</g></svg>`;
}

async function dataUrl(url, opts) {
  const buf = await pngBuffer(url, opts);
  return 'data:image/png;base64,' + buf.toString('base64');
}
module.exports = { pngBuffer, svgString, dataUrl, designOpts };
