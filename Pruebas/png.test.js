// Pruebas del PNG mínimo (png.cjs) y de los derivados ligeros de Aurora servidos por el servidor.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const png = require('../App/png.cjs');

function gradient(w, h) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; data[i] = x * 255 / w; data[i + 1] = y * 255 / h; data[i + 2] = 128; data[i + 3] = 255; }
  return { width: w, height: h, data };
}

test('PNG: codificar y decodificar conserva los píxeles', () => {
  const img = gradient(37, 21), back = png.decodePNG(png.encodePNG(img));
  assert.equal(back.width, 37); assert.equal(back.height, 21);
  assert.ok(back.data.equals(img.data));
});

test('lomo de Aurora: recorta la franja central de la carátula completa', () => {
  const cover = png.encodePNG(gradient(900, 600)), spine = png.decodePNG(png.auroraSpine(cover));
  assert.equal(spine.height, 600);
  assert.equal(spine.width, Math.round(900 * 0.5256) - Math.round(900 * 0.4744));
  assert.equal(spine.data[0], Math.floor(Math.round(900 * 0.4744) * 255 / 900)); // primera columna = columna 427 del original
});

test('miniatura: 200 px de ancho manteniendo la proporción', () => {
  const t = png.decodePNG(png.thumbnail(png.encodePNG(gradient(450, 600))));
  assert.equal(t.width, 200); assert.equal(t.height, 267);
});
