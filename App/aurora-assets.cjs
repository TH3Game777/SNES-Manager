'use strict';

// Extract dashboard artwork from Aurora RXEA assets for PLAYROOM.
// Source assets remain untouched; PNGs and a small manifest are written under
// Datos/Imagenes Juegos/Xbox360/_PLAYROOM.
const fs = require('node:fs/promises');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const ROOT = __dirname;
const { DATA_DIR } = require('./rutas.cjs');
const SOURCE = path.join(DATA_DIR, 'Imagenes Juegos', 'Xbox360');
const OUTPUT = path.join(SOURCE, '_PLAYROOM');
const MANIFEST = path.join(OUTPUT, 'manifest.json');
const HEADER_SIZE = 0x800;
const TYPES = new Map([
  [0, 'icon'], [1, 'banner'], [2, 'cover'], [3, 'slot'], [4, 'background'],
]);

function readU32(buffer, offset) {
  if (offset + 4 > buffer.length) throw new Error('Cabecera Aurora incompleta.');
  return buffer.readUInt32BE(offset);
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4); checksum.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])));
  return Buffer.concat([length, typeBytes, data, checksum]);
}

function encodePng(width, height, rgba) {
  const scanlines = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const dst = y * (width * 4 + 1);
    scanlines[dst] = 0;
    rgba.copy(scanlines, dst + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(scanlines)), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function endianFix(data, endian) {
  const out = Buffer.from(data);
  if (endian === 1) {
    for (let i = 0; i + 1 < out.length; i += 2) [out[i], out[i + 1]] = [out[i + 1], out[i]];
  } else if (endian === 2) {
    for (let i = 0; i + 3 < out.length; i += 4) [out[i], out[i + 1], out[i + 2], out[i + 3]] = [out[i + 3], out[i + 2], out[i + 1], out[i]];
  } else if (endian === 3) {
    for (let i = 0; i + 3 < out.length; i += 4) [out[i], out[i + 1], out[i + 2], out[i + 3]] = [out[i + 2], out[i + 3], out[i], out[i + 1]];
  } else if (endian !== 0) throw new Error(`Endian de textura Aurora no reconocido: ${endian}.`);
  return out;
}

function expand5(value) { return (value << 3) | (value >>> 2); }
function expand6(value) { return (value << 2) | (value >>> 4); }

function decodeBC3(data, width, height, paddedWidth, paddedHeight) {
  if (paddedWidth % 4 || paddedHeight % 4) throw new Error('La imagen Aurora no está alineada en bloques BC3.');
  const blocksPerRow = paddedWidth / 4;
  const expectedLength = blocksPerRow * (paddedHeight / 4) * 16;
  if (data.length !== expectedLength) throw new Error(`Tamaño BC3 inesperado: ${data.length}, se esperaba ${expectedLength}.`);
  const rgba = Buffer.alloc(width * height * 4);
  for (let by = 0; by < paddedHeight / 4; by++) {
    for (let bx = 0; bx < blocksPerRow; bx++) {
      const offset = (by * blocksPerRow + bx) * 16;
      const alpha0 = data[offset], alpha1 = data[offset + 1];
      const alphaPalette = [alpha0, alpha1];
      if (alpha0 > alpha1) {
        for (let i = 1; i <= 6; i++) alphaPalette.push(Math.floor(((7 - i) * alpha0 + i * alpha1) / 7));
      } else {
        for (let i = 1; i <= 4; i++) alphaPalette.push(Math.floor(((5 - i) * alpha0 + i * alpha1) / 5));
        alphaPalette.push(0, 255);
      }
      let alphaBits = 0;
      for (let i = 0; i < 6; i++) alphaBits += data[offset + 2 + i] * (2 ** (i * 8));
      const color0 = data.readUInt16LE(offset + 8), color1 = data.readUInt16LE(offset + 10);
      const r0 = expand5((color0 >>> 11) & 31), g0 = expand6((color0 >>> 5) & 63), b0 = expand5(color0 & 31);
      const r1 = expand5((color1 >>> 11) & 31), g1 = expand6((color1 >>> 5) & 63), b1 = expand5(color1 & 31);
      const red = [r0, r1, Math.round((2 * r0 + r1) / 3), Math.round((r0 + 2 * r1) / 3)];
      const green = [g0, g1, Math.round((2 * g0 + g1) / 3), Math.round((g0 + 2 * g1) / 3)];
      const blue = [b0, b1, Math.round((2 * b0 + b1) / 3), Math.round((b0 + 2 * b1) / 3)];
      const colorBits = data.readUInt32LE(offset + 12);
      for (let pixel = 0; pixel < 16; pixel++) {
        const x = bx * 4 + (pixel & 3), y = by * 4 + (pixel >>> 2);
        if (x >= width || y >= height) continue;
        const ci = (colorBits >>> (pixel * 2)) & 3;
        const ai = Math.floor(alphaBits / (2 ** (pixel * 3))) & 7;
        const dst = (y * width + x) * 4;
        rgba[dst] = red[ci]; rgba[dst + 1] = green[ci]; rgba[dst + 2] = blue[ci]; rgba[dst + 3] = alphaPalette[ai];
      }
    }
  }
  return rgba;
}

function decodeEntry(asset, index) {
  const entry = 0x14 + index * 0x40;
  const imageIndex = readU32(asset, entry);
  const imageLength = readU32(asset, entry + 4);
  const refCount = readU32(asset, entry + 0x10);
  if (!refCount || !imageLength) return null;
  const c0 = readU32(asset, entry + 0x28);
  const c1 = readU32(asset, entry + 0x2c);
  const c2 = readU32(asset, entry + 0x30);
  const c3 = readU32(asset, entry + 0x34);
  const format = c1 & 0x3f;
  if (format !== 0x14) throw new Error(`Formato de imagen Aurora no soportado: ${format}.`);
  if ((c0 >>> 31) !== 0) throw new Error('Textura Aurora tiled no soportada por este exportador.');
  const width = (c2 & 0x1fff) + 1;
  const height = ((c2 >>> 13) & 0x1fff) + 1;
  const pitch = (c0 >>> 22) & 0x1ff;
  const paddedWidth = pitch * 32;
  if (!paddedWidth || width > paddedWidth || imageIndex + imageLength > asset.readUInt32BE(8)) throw new Error('Dimensiones o límites de imagen Aurora no válidos.');
  if (imageLength % paddedWidth) throw new Error('El tamaño de la imagen no coincide con su pitch Aurora.');
  const paddedHeight = imageLength / paddedWidth;
  const raw = asset.subarray(HEADER_SIZE + imageIndex, HEADER_SIZE + imageIndex + imageLength);
  const fixed = endianFix(raw, (c1 >>> 6) & 3);
  let rgba = decodeBC3(fixed, width, height, paddedWidth, paddedHeight);
  const swizzle = [(c3 >>> 1) & 7, (c3 >>> 4) & 7, (c3 >>> 7) & 7, (c3 >>> 10) & 7];
  if (swizzle.some((v, i) => v !== i)) {
    const reordered = Buffer.alloc(rgba.length);
    for (let i = 0; i < rgba.length; i += 4) for (let ch = 0; ch < 4; ch++) reordered[i + ch] = rgba[i + (swizzle[ch] < 4 ? swizzle[ch] : ch)];
    rgba = reordered;
  }
  return { png: encodePng(width, height, rgba), rgba, width, height };
}

function cropFront(image) {
  // Aurora's 900×600 Xbox 360 boxart is a complete back-spine-front wrap.
  // The front panel starts just past the spine at roughly 52.5% of the width.
  const left = Math.round(image.width * 0.525);
  const width = image.width - left;
  const rgba = Buffer.alloc(width * image.height * 4);
  for (let y = 0; y < image.height; y++) {
    const sourceStart = (y * image.width + left) * 4;
    rgba.set(image.rgba.subarray(sourceStart, sourceStart + width * 4), y * width * 4);
  }
  return { png: encodePng(width, image.height, rgba), width, height: image.height, cropLeft: left };
}

function imageKind(index) {
  if (TYPES.has(index)) return TYPES.get(index);
  if (index >= 5 && index <= 24) return 'screenshots';
  return null;
}

async function main() {
  const filterArg = process.argv.find(arg => arg.startsWith('--titleid='));
  const filterTitleId = filterArg ? filterArg.slice('--titleid='.length).toUpperCase() : null;
  if (filterTitleId && !/^[0-9A-F]{8}$/.test(filterTitleId)) throw new Error('Usa --titleid=XXXXXXXX con un Title ID hexadecimal de 8 caracteres.');
  const folders = (await fs.readdir(SOURCE, { withFileTypes: true }))
    .filter(entry => entry.isDirectory() && /^[0-9A-F]{8}_[0-9A-F]{8}$/i.test(entry.name))
    .map(entry => entry.name).sort();
  const grouped = new Map();
  for (const folder of folders) {
    const titleId = folder.slice(0, 8).toUpperCase();
    if (filterTitleId && titleId !== filterTitleId) continue;
    if (!grouped.has(titleId)) grouped.set(titleId, []);
    grouped.get(titleId).push(folder);
  }

  const oldManifest = !filterTitleId ? null : await fs.readFile(MANIFEST, 'utf8').then(JSON.parse).catch(() => null);
  const manifest = oldManifest || { schemaVersion: 1, source: 'Aurora GameData RXEA', games: {} };
  let exported = 0, skipped = 0, errors = [];
  for (const [titleId, sourceFolders] of grouped) {
    const outDir = path.join(OUTPUT, titleId);
    await fs.mkdir(outDir, { recursive: true });
    const assets = { cover: [], front: [], background: [], icon: [], banner: [], slot: [], screenshots: [] };
    const seen = new Set();
    for (const folder of sourceFolders) {
      const dir = path.join(SOURCE, folder);
      const assetFiles = (await fs.readdir(dir)).filter(name => name.endsWith('.asset')).sort();
      for (const filename of assetFiles) {
        let asset;
        try { asset = await fs.readFile(path.join(dir, filename)); }
        catch (error) { errors.push({ titleId, file: filename, error: error.message }); continue; }
        if (asset.length < HEADER_SIZE || asset.toString('ascii', 0, 4) !== 'RXEA') continue;
        const flags = readU32(asset, 0x0c);
        for (let index = 0; index < 25; index++) {
          if (!(flags & (1 << index))) continue;
          const kind = imageKind(index);
          if (!kind) continue;
          try {
            const decoded = decodeEntry(asset, index);
            if (!decoded) continue;
            const hash = crypto.createHash('sha256').update(decoded.png).digest('hex');
            const dedupeKey = `${kind}:${hash}`;
            if (seen.has(dedupeKey)) { skipped++; continue; }
            seen.add(dedupeKey);
            const items = assets[kind];
            const ordinal = items.length + 1;
            const baseName = kind === 'screenshots'
              ? `screenshot-${String(ordinal).padStart(2, '0')}.png`
              : `${kind}${ordinal > 1 ? `-${String(ordinal).padStart(2, '0')}` : ''}.png`;
            await fs.writeFile(path.join(outDir, baseName), decoded.png);
            items.push({ file: baseName, width: decoded.width, height: decoded.height, sourceFolder: folder, sourceAsset: filename, sourceIndex: index });
            if (kind === 'cover') {
              const front = cropFront(decoded);
              const frontName = `front${ordinal > 1 ? `-${String(ordinal).padStart(2, '0')}` : ''}.png`;
              await fs.writeFile(path.join(outDir, frontName), front.png);
              assets.front.push({ file: frontName, width: front.width, height: front.height, cropLeft: front.cropLeft, sourceFolder: folder, sourceAsset: filename, sourceIndex: index });
            }
            exported++;
          } catch (error) {
            errors.push({ titleId, file: `${folder}/${filename}#${index}`, error: error.message });
          }
        }
      }
    }
    manifest.games[titleId] = { sourceFolders, assets };
  }
  manifest.generatedAt = new Date().toISOString();
  await fs.mkdir(OUTPUT, { recursive: true });
  await fs.writeFile(MANIFEST, JSON.stringify(manifest, null, 2), 'utf8');
  const totals = {};
  for (const item of Object.values(manifest.games)) for (const [kind, files] of Object.entries(item.assets)) totals[kind] = (totals[kind] || 0) + files.length;
  console.log(JSON.stringify({ titleIds: grouped.size, exported, duplicatesSkipped: skipped, totals, errors: errors.slice(0, 20), errorCount: errors.length, manifest: path.relative(ROOT, MANIFEST) }, null, 2));
}

main().catch(error => { console.error(error.stack || error.message); process.exitCode = 1; });
