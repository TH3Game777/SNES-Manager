'use strict';
// Las subidas nuevas pertenecen al ID interno. La ruta por título solo sirve para leer archivos anteriores.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { DATA_DIR } = require('./rutas.cjs');
const types = /\.(png|jpe?g|webp|gif|pdf)$/i;

function folderPart(value = '') {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9 ._-]+/g, ' ').trim().replace(/\s+/g, ' ');
}
function materialFolder(game) {
  const id = String(game.id);
  // Los ID importados también deben ser distintos en sistemas que ignoran las mayúsculas.
  const key = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)
    ? id : 'id-' + crypto.createHash('sha256').update(id).digest('hex');
  return path.join(DATA_DIR, 'Materiales por copia', key);
}
function legacyKey(game) {
  const title = folderPart(game.title) + (game.year ? ` (${folderPart(game.year)})` : '');
  const parts = Object.hasOwn(game, 'legacyMaterials') ? game.legacyMaterials
    : [folderPart(game.platform), title, folderPart(game.edition || game.region || 'Standard')];
  if (!Array.isArray(parts) || parts.length !== 3 || parts.some(s => typeof s !== 'string' ||
    !/^[A-Za-z0-9 ()._-]+$/.test(s) || /[. ]$/.test(s) || /^_(playroom|gametdb)$/i.test(s))) return null;
  return parts.join('/');
}
function sameLegacy(games, key) {
  return games.filter(g => legacyKey(g)?.toLowerCase() === key.toLowerCase());
}
// Antes de cambiar la identidad descriptiva o quitar una ficha, fija su procedencia.
// Una carpeta antigua ambigua no pasa a ser propiedad de la última copia restante.
function pinLegacy(games, game) {
  const key = legacyKey(game);
  if (!key) return;
  const matches = sameLegacy(games, key);
  for (const g of matches) g.legacyMaterials = matches.length === 1 ? key.split('/') : null;
}
async function roots(games, game) {
  const paths = [materialFolder(game)];
  const key = legacyKey(game);
  if (key) {
    const old = path.join(DATA_DIR, 'Imagenes Juegos', ...key.split('/'));
    if (await exists(old) && sameLegacy(games, key).length === 1) paths.push(old);
  }
  return paths;
}
// Nunca seguir enlaces de una copia a otra, ni salir de la raíz de datos.
async function exists(target) {
  const rel = path.relative(DATA_DIR, target);
  if (path.isAbsolute(rel) || rel.split(path.sep).includes('..')) return false;
  let current = DATA_DIR;
  try {
    for (const segment of rel.split(path.sep)) {
      current = path.join(current, segment);
      if ((await fs.lstat(current)).isSymbolicLink()) throw new Error('Enlace de materiales no permitido.');
    }
    return true;
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return false;
    throw e;
  }
}
function validFile(rel) {
  return types.test(rel) && !rel.split('/').some(s => !s || /[\\:\0]|[. ]$/.test(s));
}
async function findFile(paths, rel) {
  if (!validFile(rel)) return null;
  for (const root of paths) {
    const file = path.join(root, rel);
    if (await exists(file) && (await fs.stat(file)).isFile()) return file;
  }
  return null;
}
async function listFiles(paths, limit = 300) {
  const found = new Map();
  async function visit(dir, prefix) {
    for (const item of await fs.readdir(dir, { withFileTypes: true })) {
      if (found.size >= limit) return;
      const rel = prefix + item.name;
      if (item.isDirectory()) await visit(path.join(dir, item.name), rel + '/');
      if (!item.isFile() || !validFile(rel) || found.has(rel.toLowerCase())) continue;
      found.set(rel.toLowerCase(), { name:item.name, path:rel, type:/\.pdf$/i.test(rel) ? 'pdf' : 'image' });
    }
  }
  for (const root of paths) if (await exists(root)) await visit(root, '');
  return [...found.values()];
}
// La reserva exclusiva impide que dos fotos tomadas en el mismo segundo se sobrescriban.
async function store(paths, rel, write) {
  if (!validFile(rel)) throw new Error('Ruta de material no válida.');
  const dir = path.dirname(path.join(paths[0], rel));
  if (!await exists(dir)) await fs.mkdir(dir, { recursive:true });
  const ext = path.extname(rel);
  for (let candidate = rel; ; candidate = rel.slice(0,-ext.length) + '-' + crypto.randomUUID() + ext) {
    if (await findFile(paths.slice(1), candidate)) continue;
    try {
      await write(path.join(paths[0],candidate));
      return candidate;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
}
// Solo una fusión solicitada explícitamente reúne materiales. Se conservan los archivos fuente.
async function combine(games, src, dst) {
  const from = await roots(games, src), into = await roots(games, dst);
  const moved = new Map();
  for (const file of await listFiles(from, Infinity)) {
    const source = await findFile(from, file.path);
    if (!source) throw new Error('El material de origen cambió durante la fusión.');
    const next = await store(into, file.path, target => fs.copyFile(source, target, fs.constants.COPYFILE_EXCL));
    moved.set(file.path, next);
  }
  for (const scan of Object.values(src.scans || {})) {
    for (const field of ['file','source']) if (moved.has(scan?.[field])) scan[field] = moved.get(scan[field]);
  }
  const prefix = '/api/games/' + encodeURIComponent(src.id) + '/material-file?';
  for (const slot of Object.values(src.printDesign || {})) {
    if (typeof slot?.src !== 'string' || !slot.src.startsWith(prefix)) continue;
    const query = new URLSearchParams(slot.src.slice(prefix.length));
    const next = moved.get(query.get('path'));
    if (next) {
      query.set('path', next);
      slot.src = '/api/games/' + encodeURIComponent(dst.id) + '/material-file?' + query;
    }
  }
  pinLegacy(games,src);
}
module.exports = { folderPart, materialFolder, pinLegacy, roots, validFile, findFile, listFiles, store, combine };
