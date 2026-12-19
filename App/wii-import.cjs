// Importa las listas de juegos de Wii exportadas con Wii Backup Manager
// (Herramientas > Exportación de la lista > HTML 3D Covers) desde Datos/Juegos Wii.
// Cada archivo "Juegos Wii <Nombre>.html" es un disco duro: los juegos quedan marcados
// con "Disco <Nombre>" (ubicación + etiqueta). Si un juego está en los dos discos, lleva ambos.
// Se puede volver a ejecutar: actualiza las entradas ya importadas (por ID de WiiTDB) en vez de duplicarlas.
// Uso: node wii-import.cjs            (con SNES_DATA_DIR para usar otra carpeta de datos)
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');

const { DATA_DIR, DEFAULT_PORT } = require('./rutas.cjs');
const LIST_DIR = path.join(DATA_DIR, 'Juegos Wii');
const SOURCE = 'WiiTDB';
const REGIONS = { E: 'NTSC-U', P: 'PAL', J: 'NTSC-J', K: 'NTSC-K' };

function decodeHtml(s) {
  return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).trim();
}

// Devuelve [{ id, title, sizeMB }] a partir del HTML exportado.
function parseList(html) {
  const out = [], seen = new Set();
  const re = /wiitdb\.com\/Game\/([A-Z0-9]{4,6})"[^>]*>([\s\S]*?) - (\d+) MB<\/a>/g;
  let m;
  while ((m = re.exec(html))) { if (!seen.has(m[1])) { seen.add(m[1]); out.push({ id: m[1], title: decodeHtml(m[2]), sizeMB: +m[3] }); } }
  return out;
}

function diskName(file) { return 'Disco ' + path.basename(file, path.extname(file)).replace(/^Juegos\s+Wii\s*/i, '').trim(); }

// Junta varias listas { disk, games } en un mapa id -> { title, sizeMB, disks[] }.
function combine(lists) {
  const byId = new Map();
  for (const { disk, games } of lists) for (const g of games) {
    const cur = byId.get(g.id) || { id: g.id, title: g.title, sizeMB: g.sizeMB, disks: [] };
    if (!cur.disks.includes(disk)) cur.disks.push(disk);
    byId.set(g.id, cur);
  }
  return byId;
}

function applyToCollection(data, byId, allDisks) {
  const games = data.games;
  const existing = new Map(games.filter(g => g.catalogSource === SOURCE && g.platform === 'Nintendo Wii').map(g => [g.catalogId, g]));
  let added = 0, updated = 0, missing = 0;
  for (const w of byId.values()) {
    const location = w.disks.join(' + ');
    const notes = `Disco duro de Wii · ID ${w.id} · ${w.sizeMB} MB · ${w.disks.length > 1 ? 'en los dos discos' : 'solo en ' + w.disks[0]}.`;
    const g = existing.get(w.id);
    if (g) {
      g.location = location;
      g.tags = [...(g.tags || []).filter(t => !allDisks.includes(t) && !/^Disco /.test(t)), ...w.disks];
      if (!g.notes || g.notes.startsWith('Disco duro de Wii')) g.notes = notes;
      updated++;
    } else {
      games.push({ id: crypto.randomUUID(), title: w.title, platform: 'Nintendo Wii', format: 'Digital', edition: '', region: REGIONS[w.id[3]] || '',
        playerMode: '', maxPlayers: null, playSessions: [], playTimerStartedAt: null, physicalAssets: {}, status: 'Pendiente', rating: null,
        genre: '', year: '', releaseDate: '', developer: '', publisher: '', summary: '', catalogId: w.id, catalogTitle: w.title, catalogSource: SOURCE,
        coverUrl: '', notes, location, tags: [...w.disks], addedAt: new Date().toISOString() });
      added++;
    }
  }
  // Juegos importados antes que ya no aparecen en ninguna lista: se dejan, pero se avisa en la ubicación.
  for (const [id, g] of existing) if (!byId.has(id) && !g.location.startsWith('Ya no está')) { g.location = 'Ya no está en los discos (antes: ' + g.location + ')'; missing++; }
  return { added, updated, missing };
}

function configuredPort() {
  return Number(process.env.PORT || DEFAULT_PORT);
}

function ensurePlayroomStopped() {
  return new Promise((resolve, reject) => {
    const req = http.get({ hostname: '127.0.0.1', port: configuredPort(), path: '/api/health', timeout: 1500 }, res => {
      let body = '';
      res.setEncoding('utf8'); res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        try {
          if (res.statusCode === 200 && JSON.parse(body).app === 'SNES Manager') reject(new Error('SNES Manager está ejecutándose. Cierra el servidor antes de importar para evitar sobrescribir cambios recientes.'));
          else resolve();
        } catch (error) { if (error.message.includes('SNES Manager está ejecutándose')) reject(error); else resolve(); }
      });
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('No se pudo comprobar si SNES Manager está ejecutándose.'), { code: 'ETIMEDOUT' })));
    req.on('error', error => {
      if (error.code === 'ECONNREFUSED' || error.code === 'ECONNRESET') resolve();
      else reject(error);
    });
  });
}

async function main() {
  await ensurePlayroomStopped();
  const files = fs.readdirSync(LIST_DIR).filter(f => /\.html?$/i.test(f)).map(f => path.join(LIST_DIR, f));
  if (!files.length) { console.error('No hay listas HTML en ' + LIST_DIR); process.exit(1); }
  const lists = files.map(f => ({ disk: diskName(f), games: parseList(fs.readFileSync(f, 'utf8')) }));
  for (const l of lists) console.log(`${l.disk}: ${l.games.length} juegos`);
  const byId = combine(lists);
  const file = path.join(DATA_DIR, 'collection.json');
  const raw = fs.readFileSync(file, 'utf8');
  const backupDir = path.join(DATA_DIR, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const d = new Date(), p = n => String(n).padStart(2, '0');
  fs.writeFileSync(path.join(backupDir, `collection-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-antes-importar-wii.json`), raw);
  const data = JSON.parse(raw);
  const r = applyToCollection(data, byId, lists.map(l => l.disk));
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
  const both = [...byId.values()].filter(w => w.disks.length > 1).length;
  console.log(`Juegos distintos: ${byId.size} (en los dos discos: ${both}). Nuevos: ${r.added}, actualizados: ${r.updated}, ya no están: ${r.missing}.`);
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { parseList, diskName, combine, applyToCollection, ensurePlayroomStopped };
