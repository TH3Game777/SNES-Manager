'use strict';
// Crea de una vez los derivados ligeros de todas las carátulas de Aurora (lomo y miniatura).
// El servidor también los crea solos la primera vez que se piden; este script solo adelanta el trabajo.
// Uso: node aurora-derivados.cjs   (añade --forzar para regenerarlos)
const fs = require('node:fs/promises');
const path = require('node:path');
const png = require('./png.cjs');

const { DATA_DIR } = require('./rutas.cjs');
const DIR = path.join(DATA_DIR, 'Imagenes Juegos', 'Xbox360', '_PLAYROOM');
const force = process.argv.includes('--forzar');
(async () => {
  const ids = (await fs.readdir(DIR, { withFileTypes: true })).filter(d => d.isDirectory() && /^[0-9A-F]{8}$/i.test(d.name)).map(d => d.name);
  let made = 0, skipped = 0, failed = 0, bytes = 0;
  for (const id of ids) {
    for (const [out, src, make] of [['spine.png', 'cover.png', png.auroraSpine], ['thumb.png', 'front.png', b => png.thumbnail(b)]]) {
      const target = path.join(DIR, id, out);
      if (!force) { try { await fs.access(target); skipped++; continue; } catch {} }
      try { const data = make(await fs.readFile(path.join(DIR, id, src))); await fs.writeFile(target, data); made++; bytes += data.length; }
      catch (e) { if (e.code !== 'ENOENT') { failed++; console.error(id, out, e.message); } }
    }
  }
  console.log(JSON.stringify({ juegos: ids.length, creados: made, yaExistian: skipped, errores: failed, mb: +(bytes / 1048576).toFixed(1) }));
})();
