'use strict';
// PNG mínimo sin dependencias: decodifica PNG de 8 bits (RGB/RGBA, sin entrelazado), recorta,
// reduce con promedio de área y codifica con filtros adaptativos (archivos bastante más pequeños).
// Se usa para crear las miniaturas y los lomos ligeros de las carátulas de Aurora.
const zlib = require('node:zlib');

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const t = Buffer.from(type, 'ascii'), len = Buffer.alloc(4), crc = Buffer.alloc(4);
  len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };

function decodePNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('No es un PNG.');
  let off = 8, width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0; const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('ascii', off + 4, off + 8), data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); bitDepth = data[8]; colorType = data[9]; interlace = data[12]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2) || interlace) throw new Error('Formato PNG no soportado.');
  const bpp = colorType === 6 ? 4 : 3, stride = width * bpp, raw = zlib.inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(stride * height), rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[dst + x - bpp] : 0, b = y ? px[dst - stride + x] : 0, c = x >= bpp && y ? px[dst - stride + x - bpp] : 0, v = raw[src + x];
      px[dst + x] = (f === 0 ? v : f === 1 ? v + a : f === 2 ? v + b : f === 3 ? v + ((a + b) >> 1) : v + paeth(a, b, c)) & 255;
    }
  }
  for (let i = 0, j = 0; i < width * height; i++, j += bpp) { rgba[i * 4] = px[j]; rgba[i * 4 + 1] = px[j + 1]; rgba[i * 4 + 2] = px[j + 2]; rgba[i * 4 + 3] = bpp === 4 ? px[j + 3] : 255; }
  return { width, height, data: rgba };
}

// Codifica en RGB (sin canal alfa) eligiendo por fila el filtro que menos ocupa.
function encodePNG({ width, height, data }) {
  const bpp = 3, stride = width * bpp, rgb = Buffer.alloc(stride * height);
  for (let i = 0; i < width * height; i++) { rgb[i * 3] = data[i * 4]; rgb[i * 3 + 1] = data[i * 4 + 1]; rgb[i * 3 + 2] = data[i * 4 + 2]; }
  const out = Buffer.alloc((stride + 1) * height), row = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    let best = 0, bestSum = Infinity, bestRow = null; const cur = y * stride;
    for (let f = 0; f <= 4; f++) {
      let sum = 0;
      for (let x = 0; x < stride; x++) {
        const v = rgb[cur + x], a = x >= bpp ? rgb[cur + x - bpp] : 0, b = y ? rgb[cur - stride + x] : 0, c = x >= bpp && y ? rgb[cur - stride + x - bpp] : 0;
        const r = (f === 0 ? v : f === 1 ? v - a : f === 2 ? v - b : f === 3 ? v - ((a + b) >> 1) : v - paeth(a, b, c)) & 255;
        row[x] = r; sum += r < 128 ? r : 256 - r;
      }
      if (sum < bestSum) { bestSum = sum; best = f; bestRow = Buffer.from(row); }
    }
    out[y * (stride + 1)] = best; bestRow.copy(out, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(out, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function crop(img, x0, y0, w, h) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) img.data.copy(data, y * w * 4, ((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4);
  return { width: w, height: h, data };
}
// Reducción por promedio de área (buena calidad al achicar).
function resize(img, w, h) {
  if (w >= img.width && h >= img.height) return img;
  const data = Buffer.alloc(w * h * 4), sx = img.width / w, sy = img.height / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const xa = Math.floor(x * sx), xb = Math.max(xa + 1, Math.floor((x + 1) * sx)), ya = Math.floor(y * sy), yb = Math.max(ya + 1, Math.floor((y + 1) * sy));
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let yy = ya; yy < yb; yy++) for (let xx = xa; xx < xb; xx++) { const i = (yy * img.width + xx) * 4; r += img.data[i]; g += img.data[i + 1]; b += img.data[i + 2]; a += img.data[i + 3]; n++; }
    const o = (y * w + x) * 4; data[o] = r / n; data[o + 1] = g / n; data[o + 2] = b / n; data[o + 3] = a / n;
  }
  return { width: w, height: h, data };
}

// Derivados ligeros de una carátula de Aurora: lomo real (entre el 47,4 % y el 52,6 % de la carátula
// completa) y miniatura de la portada de 200 px de ancho.
const AURORA_SPINE = { from: 0.4744, to: 0.5256 };
function auroraSpine(coverBuf) {
  const img = decodePNG(coverBuf), x0 = Math.round(img.width * AURORA_SPINE.from), x1 = Math.round(img.width * AURORA_SPINE.to);
  return encodePNG(crop(img, x0, 0, x1 - x0, img.height));
}
// Portada recortada de una carátula completa (contraportada | lomo | portada), reducida a `width` px de ancho.
function wrapFront(coverBuf, width = 320) {
  const img = decodePNG(coverBuf), x0 = Math.round(img.width * AURORA_SPINE.to), part = crop(img, x0, 0, img.width - x0, img.height);
  return encodePNG(width < part.width ? resize(part, width, Math.round(part.height * width / part.width)) : part);
}
function thumbnail(buf, width = 200) {
  const img = decodePNG(buf), h = Math.round(img.height * width / img.width);
  return encodePNG(resize(img, width, h));
}

module.exports = { decodePNG, encodePNG, crop, resize, auroraSpine, wrapFront, thumbnail, AURORA_SPINE };
