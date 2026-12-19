const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const tls = require('node:tls');
// En Windows, respetar también las autoridades instaladas en el sistema (por ejemplo,
// el certificado del antivirus), sin desactivar la validación de TLS.
if (process.platform === 'win32') {
  tls.setDefaultCACertificates([...new Set([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])]);
}
const png = require('./png.cjs');
const CONSOLE_ARTWORK = require('./console-art.js');

const APP_NAME = 'SNES Manager';
const ROOT = __dirname;
// SNES_DATA_DIR permite a las pruebas automáticas usar una copia de los datos en una carpeta temporal.
const { DATA_DIR, DEFAULT_PORT } = require('./rutas.cjs');
const DATA_FILE = path.join(DATA_DIR, 'collection.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const BACKUP_KEEP = 60;
const BACKUP_MIN_INTERVAL_MS = 15 * 60 * 1000;
const CONSOLE_ART_DIR = path.join(DATA_DIR, 'Pngs Consolas');
const CONSOLE_ART_FILES = new Set(Object.values(CONSOLE_ARTWORK));
const AURORA_EXPORT_DIR = path.join(DATA_DIR, 'Imagenes Juegos', 'Xbox360', '_PLAYROOM');
const AURORA_MANIFEST_FILE = path.join(AURORA_EXPORT_DIR, 'manifest.json');
// Carátulas 3D de Wii que trae la exportación de Wii Backup Manager: Datos/Juegos Wii/<lista>-resources/covers/3d/<ID>.png
const WII_LIST_DIR = path.join(DATA_DIR, 'Juegos Wii');
// Arte completo de Wii desde GameTDB (carátula completa contraportada|lomo|portada 1024×680 y disco), descargado
// solo la primera vez que se pide y guardado en Datos/Imagenes Juegos/Wii/_GameTDB/<ID>/.
const WII_ART_DIR = path.join(DATA_DIR, 'Imagenes Juegos', 'Wii', '_GameTDB');
const WII_ART_BASE = process.env.SNES_WII_ART_BASE || 'https://art.gametdb.com/wii';
const WII_INDEX_TTL_MS = 30_000;
const PORT = Number(process.env.PORT || DEFAULT_PORT);
const BUILD = 'snes-manager-v48-2.0-pre.2';
const HOST = process.env.HOST || '127.0.0.1';
const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8', '.webmanifest':'application/manifest+json; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.webp':'image/webp', '.gif':'image/gif', '.pdf':'application/pdf' };
const PUBLIC_FILES = new Map([['/', 'index.html'], ['/index.html', 'index.html'], ['/console-art.js', 'console-art.js'], ['/app.js', 'app.js'], ['/studio.js', 'studio.js'], ['/coleccion.js', 'coleccion.js'], ['/vitrina.js', 'vitrina.js'], ['/vitrina.css', 'vitrina.css'], ['/impresion.js', 'impresion.js'], ['/descubrir.js', 'descubrir.js'], ['/ficha.js', 'ficha.js'], ['/jugando.js', 'jugando.js'], ['/repetidos.js', 'repetidos.js'], ['/trofeos.js', 'trofeos.js'],['/studio.css', 'studio.css'],['/styles.css', 'styles.css'], ['/manifest.webmanifest', 'manifest.webmanifest'], ['/service-worker.js', 'service-worker.js'], ['/icons/playroom-192.png', 'icons/playroom-192.png'], ['/icons/playroom-512.png', 'icons/playroom-512.png'], ['/icons/apple-touch-icon.png', 'icons/apple-touch-icon.png']]);
const platforms = Object.keys(CONSOLE_ARTWORK);
const STATUSES = ['Pendiente','Jugando','Terminado','En pausa'];
const PART_KEYS = ['front','spine','back','wrap','disc','cartridge','cassette','manual','inserts'];
const PART_STATES = ['pending','unavailable','saved','partial','printed'];

let igdbToken = '';
let igdbTokenExpiry = 0;

// ---------- IGDB ----------
async function getIGDBToken() {
  const clientId = process.env.IGDB_CLIENT_ID;
  const clientSecret = process.env.IGDB_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  if (igdbToken && Date.now() < igdbTokenExpiry - 60_000) return igdbToken;
  const body = new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: 'client_credentials' });
  const response = await fetch('https://id.twitch.tv/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  if (!response.ok) throw new Error(`IGDB OAuth respondió ${response.status}. Revisa las credenciales.`);
  const result = await response.json();
  igdbToken = result.access_token;
  igdbTokenExpiry = Date.now() + (result.expires_in || 3600) * 1000;
  return igdbToken;
}

async function searchIGDB(query) {
  const token = await getIGDBToken();
  if (!token) return null;
  const safeQuery = query.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]/g, ' ');
  const igdbQuery = `search "${safeQuery}"; fields id,name,summary,first_release_date,cover.image_id,genres.name,platforms.name,involved_companies.company.name,involved_companies.developer,involved_companies.publisher; limit 20;`;
  const response = await fetch('https://api.igdb.com/v4/games', { method: 'POST', headers: { 'Client-ID': process.env.IGDB_CLIENT_ID, Authorization: `Bearer ${token}`, Accept: 'application/json' }, body: igdbQuery });
  if (!response.ok) throw new Error(`IGDB respondió ${response.status}. Intenta de nuevo más tarde.`);
  const results = await response.json();
  return results.map(g => ({
    id: g.id, title: g.name, summary: g.summary || '', year: g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : '', releaseDate: g.first_release_date ? new Date(g.first_release_date * 1000).toISOString().slice(0, 10) : '',
    platforms: (g.platforms || []).map(p => p.name), genres: (g.genres || []).map(x => x.name),
    developers: (g.involved_companies || []).filter(x => x.developer).map(x => x.company?.name).filter(Boolean),
    publishers: (g.involved_companies || []).filter(x => x.publisher).map(x => x.company?.name).filter(Boolean),
    cover: g.cover?.image_id ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${g.cover.image_id}.jpg` : ''
  }));
}

// Imágenes adicionales de un juego de IGDB (portada, capturas y arte) en alta resolución.
async function imagesIGDB(id) {
  const token = await getIGDBToken();
  if (!token) return null;
  const response = await fetch('https://api.igdb.com/v4/games', { method: 'POST', headers: { 'Client-ID': process.env.IGDB_CLIENT_ID, Authorization: `Bearer ${token}`, Accept: 'application/json' }, body: `fields cover.image_id,screenshots.image_id,artworks.image_id; where id = ${id};` });
  if (!response.ok) throw new Error(`IGDB respondió ${response.status}. Intenta de nuevo más tarde.`);
  const [g] = await response.json();
  const url = imageId => `https://images.igdb.com/igdb/image/upload/t_1080p/${imageId}.jpg`;
  return {
    cover: g?.cover?.image_id ? url(g.cover.image_id) : '',
    artworks: (g?.artworks || []).map(a => url(a.image_id)),
    screenshots: (g?.screenshots || []).map(s => url(s.image_id)),
  };
}

// ---------- Ficha ampliada de IGDB ----------
async function igdb(endpoint, body) {
  const token = await getIGDBToken();
  if (!token) throw Object.assign(new Error('IGDB no está configurado.'), { status: 503 });
  const response = await fetch(`https://api.igdb.com/v4/${endpoint}`, { method: 'POST', headers: { 'Client-ID': process.env.IGDB_CLIENT_ID, Authorization: `Bearer ${token}`, Accept: 'application/json' }, body });
  if (!response.ok) throw Object.assign(new Error(`IGDB respondió ${response.status}. Intenta de nuevo más tarde.`), { status: 502 });
  return response.json();
}
// Identificadores de plataforma en IGDB, para buscar la ficha correcta de cada consola.
const IGDB_PLATFORMS = { 'Family': 99, 'NES': 18, 'SNES': 19, 'Nintendo 64': 4, 'PS1': 7, 'PS2': 8, 'PS3': 9, 'PS4': 48, 'Xbox': 11, 'Xbox 360': 12, 'Nintendo Wii': 5, 'Nintendo Wii U': 41, 'GameCube': 21, 'Game Boy Advance': 24, 'PS Vita': 46 };
const igdbEscape = s => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]/g, ' ').slice(0, 100);
// Elige la ficha más probable: nombre idéntico primero, luego juegos principales (no packs ni ediciones),
// luego el nombre más parecido en largo y el más votado.
function pickIGDBMatch(title, found) {
  const n = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const want = n(title), isMain = g => (g.game_type ?? g.category ?? 0) === 0;
  const score = g => (n(g.name) === want ? 0 : 100) + (isMain(g) ? 0 : 50) + (/\+| bundle| pack| collection/i.test(g.name) ? 30 : 0) + Math.abs(n(g.name).length - want.length) - Math.min(9, (g.total_rating_count || 0) / 50);
  return [...(found || [])].sort((a, b) => score(a) - score(b))[0] || null;
}
async function matchIGDB(title, platform) {
  const pid = IGDB_PLATFORMS[platform];
  const where = pid ? ` where platforms = (${pid});` : '';
  const found = await igdb('games', `search "${igdbEscape(title)}"; fields id,name,category,game_type,total_rating_count;${where} limit 10;`);
  return pickIGDBMatch(title, found)?.id || null;
}
// Toda la información útil de un juego en IGDB, en un formato compacto que se guarda en la ficha.
async function detailsIGDB(id) {
  const fields = 'name,url,summary,storyline,first_release_date,aggregated_rating,aggregated_rating_count,rating,rating_count,total_rating,total_rating_count,'
    + 'genres.name,themes.name,game_modes.name,player_perspectives.name,franchises.name,collection.name,keywords.name,'
    + 'involved_companies.company.name,involved_companies.developer,involved_companies.publisher,platforms.name,'
    + 'cover.image_id,artworks.image_id,screenshots.image_id,videos.video_id,videos.name,websites.url,websites.category,similar_games.name,alternative_names.name';
  const [g] = await igdb('games', `fields ${fields}; where id = ${Number(id)};`);
  if (!g) return null;
  let ttb = null;
  try { [ttb] = await igdb('game_time_to_beats', `fields hastily,normally,completely,count; where game_id = ${Number(id)};`); } catch {}
  const img = (size, imageId) => `https://images.igdb.com/igdb/image/upload/${size}/${imageId}.jpg`;
  const names = list => (list || []).map(x => x.name).filter(Boolean);
  const round = n => (Number.isFinite(n) ? Math.round(n) : null);
  return {
    id: g.id, name: g.name, url: g.url || '', summary: g.summary || '', storyline: g.storyline || '',
    releaseDate: g.first_release_date ? new Date(g.first_release_date * 1000).toISOString().slice(0, 10) : '',
    critics: { score: round(g.aggregated_rating), count: g.aggregated_rating_count || 0 },
    users: { score: round(g.rating), count: g.rating_count || 0 },
    total: { score: round(g.total_rating), count: g.total_rating_count || 0 },
    timeToBeat: ttb ? { hastily: ttb.hastily || 0, normally: ttb.normally || 0, completely: ttb.completely || 0, count: ttb.count || 0 } : null,
    genres: names(g.genres), themes: names(g.themes), modes: names(g.game_modes), perspectives: names(g.player_perspectives),
    franchises: names(g.franchises), series: g.collection?.name || '', keywords: names(g.keywords).slice(0, 15), platforms: names(g.platforms),
    alternativeNames: names(g.alternative_names).slice(0, 6),
    developers: (g.involved_companies || []).filter(c => c.developer).map(c => c.company?.name).filter(Boolean),
    publishers: (g.involved_companies || []).filter(c => c.publisher).map(c => c.company?.name).filter(Boolean),
    cover: g.cover?.image_id ? img('t_1080p', g.cover.image_id) : '',
    artworks: (g.artworks || []).map(a => img('t_1080p', a.image_id)),
    screenshots: (g.screenshots || []).map(s => img('t_1080p', s.image_id)),
    videos: (g.videos || []).filter(v => /^[\w-]{6,20}$/.test(v.video_id || '')).slice(0, 6).map(v => ({ id: v.video_id, name: v.name || 'Video' })),
    websites: (g.websites || []).filter(w => /^https:\/\//.test(w.url || '')).slice(0, 10).map(w => w.url),
    similar: names(g.similar_games).slice(0, 10),
    fetchedAt: new Date().toISOString(),
  };
}
// Manuales escaneados en Internet Archive (búsqueda pública, sin clave).
async function searchManuals(title, platform) {
  const terms = igdbEscape(title).replace(/[^\p{L}\p{N} ]+/gu, ' ').trim();
  const q = `title:(${terms}) AND (manual OR instruction OR booklet) AND mediatype:texts`;
  const url = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}&fl[]=identifier&fl[]=title&rows=10&output=json`;
  const r = await fetch(url, { headers: { 'User-Agent': 'SNES-Manager/1.0 (app local personal)' } });
  if (!r.ok) throw Object.assign(new Error('Internet Archive no respondió.'), { status: 502 });
  const docs = (await r.json()).response?.docs || [];
  const p = String(platform || '').toLowerCase();
  return docs.map(d => ({ title: String(d.title || d.identifier).slice(0, 200), url: `https://archive.org/details/${encodeURIComponent(d.identifier)}`, likely: p && String(d.title || '').toLowerCase().includes(p.replace('nintendo ', '')) }))
    .sort((a, b) => Number(b.likely) - Number(a.likely));
}
// ---------- Otras fuentes abiertas: Wikidata (notas de la prensa y enlaces) y Wikipedia (resumen y recepción) ----------
// Seguridad: solo se consultan estos hosts fijos, nunca una URL que venga del navegador; todo se guarda como
// texto plano (Wikipedia en formato explaintext) y la interfaz lo escapa al mostrarlo.
const OPEN_UA = { 'User-Agent': 'SNES-Manager/1.0 (app local personal)', Accept: 'application/json' };
// Las consultas a Wikimedia van en fila, espaciadas, y reintentan si piden esperar (429), para respetar sus límites.
let wikimediaQueue = Promise.resolve(), wikimediaLast = 0;
function openJson(url) {
  const host = new URL(url).hostname;
  if (!['www.wikidata.org', 'es.wikipedia.org', 'en.wikipedia.org'].includes(host)) return Promise.reject(new Error('Host no permitido.'));
  const run = wikimediaQueue.then(async () => {
    for (let attempt = 0; ; attempt++) {
      const wait = Math.max(0, wikimediaLast + 350 - Date.now()); if (wait) await new Promise(r => setTimeout(r, wait));
      wikimediaLast = Date.now();
      const r = await fetch(url, { headers: OPEN_UA, signal: AbortSignal.timeout(12000) });
      if (r.ok) return r.json();
      if ((r.status === 429 || r.status >= 500) && attempt < 3) { const ra = Number(r.headers.get('retry-after')); await new Promise(res => setTimeout(res, Math.min(15000, (ra > 0 ? ra * 1000 : 1500 * 2 ** attempt)))); continue; }
      throw Object.assign(new Error(r.status === 429 ? `${host} pidió esperar un momento; inténtalo de nuevo en unos segundos.` : `${host} respondió ${r.status}.`), { status: 502 });
    }
  });
  wikimediaQueue = run.catch(() => {});
  return run;
}
const WD_PLATFORMS = { 'Family': 'Q172742', 'NES': 'Q172742', 'SNES': 'Q183259', 'Nintendo 64': 'Q184839', 'PS1': 'Q10677', 'PS2': 'Q10680', 'PS3': 'Q10683', 'PS4': 'Q5014725', 'Xbox': 'Q132020', 'Xbox 360': 'Q48263', 'Nintendo Wii': 'Q8079', 'Nintendo Wii U': 'Q56942', 'GameCube': 'Q182172', 'Game Boy Advance': 'Q188642', 'PS Vita': 'Q188808' };
const WD_LINKS = { P1712: ['Metacritic', 'https://www.metacritic.com/$1'], P2816: ['HowLongToBeat', 'https://howlongtobeat.com/game/$1'], P1933: ['MobyGames', 'https://www.mobygames.com/game/$1'], P1733: ['Steam', 'https://store.steampowered.com/app/$1'], P2725: ['GOG', 'https://www.gog.com/game/$1'] };
const wdUrl = params => `https://www.wikidata.org/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
const claimValues = (e, p) => (e.claims?.[p] || []).map(c => c.mainsnak?.datavalue?.value).filter(v => v != null);
async function findWikidata(game) {
  // 1) Por el identificador de IGDB guardado en Wikidata (P5794), que es exacto.
  const slug = (game.igdb?.url || '').match(/\/games\/([a-z0-9-]+)/)?.[1];
  if (slug) { const r = await openJson(wdUrl({ action: 'query', list: 'search', srsearch: `haswbstatement:P5794=${slug}`, srlimit: '1' })); if (r.query?.search?.[0]) return r.query.search[0].title; }
  // 2) Por nombre: entre los videojuegos (Q7889) encontrados, el que tenga la consola de la copia.
  const name = (game.igdb?.name || game.title).slice(0, 100);
  const s = await openJson(wdUrl({ action: 'wbsearchentities', search: name, language: 'en', type: 'item', limit: '7' }));
  const ids = (s.search || []).map(x => x.id).filter(id => /^Q\d+$/.test(id)); if (!ids.length) return null;
  const ents = (await openJson(wdUrl({ action: 'wbgetentities', ids: ids.join('|'), props: 'claims' }))).entities || {};
  const games = ids.map(id => ents[id]).filter(e => claimValues(e, 'P31').some(v => v.id === 'Q7889'));
  const pq = WD_PLATFORMS[game.platform];
  return (games.find(e => claimValues(e, 'P400').some(v => v.id === pq)) || games[0])?.id || null;
}
// Recorta en el último punto antes del límite para no dejar frases a medias.
function cutSentence(t, max) { if (t.length <= max) return t; const cut = t.slice(0, max), i = cut.lastIndexOf('. '); return `${i > max * 0.5 ? cut.slice(0, i + 1) : cut} …`; }
function receptionSection(text) {
  const m = String(text || '').match(/\n==\s*(Recepción|Reception|Crítica)\s*==\n([\s\S]*?)(?=\n==\s[^=]|$)/);
  return m ? cutSentence(m[2].replace(/\n={3,}\s*([^=]+?)\s*={3,}\n/g, '\n$1: ').replace(/\n{2,}/g, '\n').trim(), 1800) : '';
}
async function externalInfo(game) {
  const qid = await findWikidata(game);
  if (!qid) return { wikidataId: '', scores: [], links: [], wikipedia: null, fetchedAt: new Date().toISOString() };
  const e = (await openJson(wdUrl({ action: 'wbgetentities', ids: qid, props: 'claims|sitelinks' }))).entities?.[qid] || {};
  // Notas de la prensa (P444) con quién las dio (P447).
  const raw = (e.claims?.P444 || []).map(c => ({ score: String(c.mainsnak?.datavalue?.value || '').slice(0, 20), by: c.qualifiers?.P447?.[0]?.datavalue?.value?.id || c.references?.[0]?.snaks?.P248?.[0]?.datavalue?.value?.id, platformId: c.qualifiers?.P400?.[0]?.datavalue?.value?.id })).filter(x => x.score);
  const who = [...new Set(raw.map(x => x.by).filter(id => /^Q\d+$/.test(id || '')))].slice(0, 45);
  const labels = who.length ? (await openJson(wdUrl({ action: 'wbgetentities', ids: who.join('|'), props: 'labels', languages: 'es|en|mul' }))).entities || {} : {};
  const label = id => labels[id]?.labels?.es?.value || labels[id]?.labels?.en?.value || labels[id]?.labels?.mul?.value || '';
  const pq = WD_PLATFORMS[game.platform], forPlatform = raw.filter(x => !x.platformId || x.platformId === pq);
  if (forPlatform.length) raw.splice(0, raw.length, ...forPlatform);
  const seen = new Set(), scores = [];
  for (const x of raw) { const source = label(x.by) || 'Otra publicación'; const key = `${source}|${x.score}`; if (!seen.has(key)) { seen.add(key); scores.push({ source: source.slice(0, 80), score: x.score }); } }
  const links = Object.entries(WD_LINKS).flatMap(([p, [name, fmt]]) => claimValues(e, p).slice(0, 1).filter(v => typeof v === 'string' && /^[\w./:-]{1,120}$/.test(v)).map(v => ({ name, url: fmt.replace('$1', v) })));
  // Wikipedia: primero en español; resumen y sección de recepción como texto plano.
  let wikipedia = null;
  for (const lang of ['es', 'en']) {
    const title = e.sitelinks?.[`${lang}wiki`]?.title; if (!title) continue;
    const page = (await openJson(`https://${lang}.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', prop: 'extracts', explaintext: '1', exsectionformat: 'wiki', titles: title, format: 'json', formatversion: '2' })}`)).query?.pages?.[0];
    const text = page?.extract || '';
    wikipedia = { lang, title: title.slice(0, 200), url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`, summary: cutSentence(text.split(/\n==/)[0].trim(), 1500), reception: receptionSection(text) };
    break;
  }
  return { wikidataId: qid, scores: scores.slice(0, 20), links, wikipedia, fetchedAt: new Date().toISOString() };
}
function minutesPlayed(g) {
  const logged = (g.playSessions || []).reduce((n, s) => n + (Number(s.minutes) || 0), 0);
  return logged + (g.playTimerStartedAt ? Math.max(0, Math.floor((Date.now() - new Date(g.playTimerStartedAt).getTime()) / 60000)) : 0);
}

// ---------- Datos: lectura, copias de seguridad y escritura serializada ----------
async function readCollection() {
  try {
    const d = JSON.parse(await fs.readFile(DATA_FILE, 'utf8'));
    if (!Array.isArray(d.games)) return { games: [] };
    for (const game of d.games) if (game.rating === '') game.rating = null;
    return d;
  }
  catch (e) { if (e.code === 'ENOENT') return { games: [] }; throw e; }
}

let lastBackupAt = 0;
function backupStamp(date = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}
// Copia collection.json a data/backups (como máximo cada 15 min, salvo force) y conserva las 60 más recientes.
async function backupCollection(reason, force = false) {
  if (!force && Date.now() - lastBackupAt < BACKUP_MIN_INTERVAL_MS) return;
  try { await fs.access(DATA_FILE); } catch { return; }
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  await fs.copyFile(DATA_FILE, path.join(BACKUP_DIR, `collection-${backupStamp()}-${reason}.json`));
  lastBackupAt = Date.now();
  const files = (await fs.readdir(BACKUP_DIR)).filter(f => /^collection-\d{8}-\d{6}-.+\.json$/.test(f)).sort();
  for (const old of files.slice(0, Math.max(0, files.length - BACKUP_KEEP))) await fs.unlink(path.join(BACKUP_DIR, old)).catch(() => {});
}

async function writeCollection(data) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await backupCollection('auto');
  const temp = DATA_FILE + '.tmp';
  await fs.writeFile(temp, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(temp, DATA_FILE);
}

// Toda modificación lee, cambia y guarda dentro de la misma cola, para que dos
// ediciones simultáneas (PC y móvil) no se pisen.
let mutationQueue = Promise.resolve();
function mutateCollection(change) {
  const run = mutationQueue.then(async () => {
    const data = await readCollection();
    const result = await change(data);
    if (result?.save !== false) await writeCollection(data);
    return result;
  });
  mutationQueue = run.catch(() => {});
  return run;
}

// Ajustes generales (por ahora, medidas reales de cada plantilla).
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
async function readSettings() {
  try { const s = JSON.parse(await fs.readFile(SETTINGS_FILE, 'utf8')); return { templateSizes: {}, ...s }; }
  catch (e) { if (e.code === 'ENOENT') return { templateSizes: {} }; throw e; }
}
let settingsQueue = Promise.resolve();
function mutateSettings(change) {
  const run = settingsQueue.then(async () => {
    const s = await readSettings(); await change(s);
    const temp = SETTINGS_FILE + '.tmp';
    await fs.writeFile(temp, JSON.stringify(s, null, 2), 'utf8'); await fs.rename(temp, SETTINGS_FILE);
    return s;
  });
  settingsQueue = run.catch(() => {});
  return run;
}

// ---------- Validación de campos ----------
const text = (max) => (v) => String(v ?? '').trim().slice(0, max);
function intOrNull(min, max) {
  return (v) => { if (v === '' || v == null) return null; const n = Number(v); return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : null; };
}
function isoOrNull(v) { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d.toISOString(); }
function safeIGDBCover(value = '') {
  try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'images.igdb.com' ? url.href : ''; }
  catch { return ''; }
}
function cleanPhysical(v) {
  let o = v;
  if (typeof o === 'string') { try { o = JSON.parse(o || '{}'); } catch { o = {}; } }
  if (!o || typeof o !== 'object') return {};
  const out = {};
  for (const key of PART_KEYS) if (PART_STATES.includes(o[key])) out[key] = o[key];
  return out;
}
function cleanSessions(v) {
  if (!Array.isArray(v)) return [];
  return v.slice(-5000).map(s => ({ startedAt: isoOrNull(s?.startedAt), endedAt: isoOrNull(s?.endedAt), minutes: intOrNull(0, 100000)(s?.minutes) || 0, note: text(200)(s?.note) })).filter(s => s.minutes > 0);
}
// Diseño del estudio de impresión. Solo se aceptan imágenes de IGDB o servidas por esta app.
function safeImageSrc(v) {
  const s = String(v || '').trim().slice(0, 600);
  if (s.startsWith('/api/') && !s.includes('..')) return s;
  return safeIGDBCover(s);
}
function cleanPrintDesign(v) {
  if (!v || typeof v !== 'object') return undefined;
  const num = (x, min, max, def) => { const n = Number(x); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def; };
  const color = x => (/^#[0-9a-f]{6}$/i.test(String(x || '')) ? String(x) : '');
  const slot = s => ({ src: safeImageSrc(s?.src), fit: s?.fit === 'contain' ? 'contain' : 'cover', x: num(s?.x, 0, 100, 50), y: num(s?.y, 0, 100, 50) });
  return {
    template: text(20)(v.template), paper: v.paper === 'letter' ? 'letter' : 'a4',
    width: num(v.width, 10, 400, 273), height: num(v.height, 10, 400, 183), spine: num(v.spine, 0, 60, 14),
    label: slot(v.label), labelText: text(120)(v.labelText), copies: Math.round(num(v.copies, 1, 60, 1)),
    bleed: num(v.bleed, 0, 5, 3), marks: v.marks !== false,
    wrap: slot(v.wrap), front: slot(v.front), back: slot(v.back), spineImage: slot(v.spineImage), interior: slot(v.interior),
    interiorRotate: Boolean(v.interiorRotate), printInterior: v.printInterior !== false,
    spineText: text(120)(v.spineText), spineBg: color(v.spineBg), spineColor: color(v.spineColor),
    disc: slot(v.disc), discText: text(120)(v.discText),
    updatedAt: new Date().toISOString(),
  };
}
// Colección física: tipo de caja, etiquetas personales y escaneos de la copia (estado "impreso y escaneado").
const CASE_TYPES = ['dvd', 'bluray', 'carton', 'steelbook', 'slipcover', 'cartucho', 'otro'];
const SCAN_SIDES = ['front', 'spine', 'back', 'interior', 'media', 'manual'];
function cleanTags(v) {
  const list = Array.isArray(v) ? v : String(v || '').split(',');
  return [...new Set(list.map(t => String(t).trim().replace(/\s+/g, ' ').slice(0, 30)).filter(Boolean))].slice(0, 20);
}
function safeRel(v, prefix) { const s = String(v || ''); return s.startsWith(prefix) && !s.includes('..') && !s.includes('\\') && s.length < 300 ? s : ''; }
function cleanScans(v) {
  if (!v || typeof v !== 'object') return {};
  const out = {};
  for (const side of SCAN_SIDES) {
    const s = v[side]; if (!s || typeof s !== 'object') continue;
    const file = safeRel(s.file, 'escaneos/'); if (!file) continue;
    const corners = Array.isArray(s.corners) && s.corners.length === 4 && s.corners.every(p => Array.isArray(p) && p.length === 2 && p.every(n => Number.isFinite(Number(n))))
      ? s.corners.map(p => p.map(n => Math.max(0, Math.min(1, Number(n))))) : null;
    out[side] = { file, source: safeRel(s.source, 'escaneos/fotos/'), corners, updatedAt: isoOrNull(s.updatedAt) || new Date().toISOString() };
  }
  return out;
}
function cleanQueueItem(v) {
  if (!v || typeof v !== 'object' || !['label', 'disc'].includes(v.type)) return null;
  const num = (x, min, max, def) => { const n = Number(x); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def; };
  const src = safeImageSrc(v.src); if (!src) return null;
  return { id: text(40)(v.id) || crypto.randomUUID(), gameId: text(60)(v.gameId), title: text(200)(v.title), type: v.type, width: num(v.width, 10, 200, 80), height: num(v.height, 10, 200, 50), hole: num(v.hole, 0, 60, 0), src, fit: v.fit === 'contain' ? 'contain' : 'cover', x: num(v.x, 0, 100, 50), y: num(v.y, 0, 100, 50), text: text(120)(v.text) };
}
// Logros y trofeos por juego: importados de RetroAchievements (logros de la comunidad para clásicos)
// o creados por el usuario. Se pueden marcar como conseguidos a mano (p. ej. jugando en la consola real).
function cleanAchievements(v) {
  if (!v || typeof v !== 'object') return undefined;
  const list = (Array.isArray(v.list) ? v.list : []).slice(0, 600).map(a => ({
    id: text(40)(a?.id) || crypto.randomUUID(), title: text(120)(a?.title), description: text(400)(a?.description),
    points: intOrNull(0, 1000)(a?.points) ?? 0, badge: /^\d{1,8}$/.test(String(a?.badge || '')) ? String(a.badge) : '',
    unlocked: Boolean(a?.unlocked), unlockedAt: a?.unlocked ? (isoOrNull(a?.unlockedAt) || new Date().toISOString()) : null,
    custom: Boolean(a?.custom), image: safeXboxImage(a?.image),
  })).filter(a => a.title);
  return { source: ['retroachievements', 'xbox', 'manual'].includes(v.source) ? v.source : 'manual', raGameId: intOrNull(1, 99999999)(v.raGameId), raTitle: text(200)(v.raTitle), list };
}
// ---------- OpenXBL (logros oficiales de Xbox) ----------
// Requiere OPENXBL_KEY en .env (cuenta gratuita en xbl.io con tu cuenta de Microsoft). Solo se consulta xbl.io.
const xblReady = () => Boolean(process.env.OPENXBL_KEY);
function safeXboxImage(v) {
  if (/^\/api\/xbox-ach-image\/[0-9A-F]{8}\/[0-9a-f]{1,12}$/.test(String(v || ''))) return String(v);
  try { const u = new URL(String(v || '')); return u.protocol === 'https:' && /(^|\.)xboxlive\.com$/.test(u.hostname) ? u.href.slice(0, 500) : ''; } catch { return ''; }
}
async function xbl(pathname) {
  const r = await fetch(`https://xbl.io/api/v2/${pathname}`, { headers: { 'X-Authorization': process.env.OPENXBL_KEY, Accept: 'application/json', 'Accept-Language': 'es-ES' }, signal: AbortSignal.timeout(15000) });
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error('OpenXBL rechazó la clave. Revisa OPENXBL_KEY en .env.'), { status: 502 });
  if (r.status === 429) throw Object.assign(new Error('OpenXBL pidió esperar: el plan gratuito permite unas 150 consultas por hora. Vuelve a intentarlo más tarde.'), { status: 429 });
  if (!r.ok) throw Object.assign(new Error(`OpenXBL respondió ${r.status}.`), { status: 502 });
  const j = await r.json();
  return j && typeof j === 'object' && 'content' in j ? j.content : j;
}
let xblXuid = '';
async function xblMe() {
  if (xblXuid) return xblXuid;
  const a = await xbl('account');
  xblXuid = String(a?.profileUsers?.[0]?.id || a?.xuid || '');
  if (!/^\d{5,20}$/.test(xblXuid)) throw Object.assign(new Error('OpenXBL no devolvió tu perfil de Xbox.'), { status: 502 });
  return xblXuid;
}
// Convierte la respuesta (formato de Xbox 360 o de Xbox One) a la lista común de logros.
function xblList(data, titleHex = '') {
  const raw = Array.isArray(data?.achievements) ? data.achievements : Array.isArray(data) ? data : [];
  return raw.map(a => ({
    id: `xbl-${a.id ?? a.achievementId ?? a.name}`,
    title: a.name || a.title || '', description: (a.unlocked || a.progressState === 'Achieved') ? (a.description || a.lockedDescription || '') : (a.lockedDescription || a.description || ''),
    points: Number(a.gamerscore ?? (a.rewards || []).find(x => /gamerscore/i.test(x.type || ''))?.value ?? 0) || 0,
    unlocked: Boolean(a.unlocked || a.unlockedOnline || a.progressState === 'Achieved'),
    unlockedAt: !(a.unlocked || a.unlockedOnline || a.progressState === 'Achieved') ? null : a.timeUnlocked && !String(a.timeUnlocked).startsWith('0001') ? a.timeUnlocked : (a.progression?.timeUnlocked && !String(a.progression.timeUnlocked).startsWith('0001') ? a.progression.timeUnlocked : null),
    image: (a.mediaAssets || []).find(m => m.url)?.url || (a.imageId && /^[0-9a-f]{8}$/i.test(titleHex) ? `/api/xbox-ach-image/${titleHex.toUpperCase()}/${Number(a.imageId).toString(16)}` : ''),
  })).filter(a => a.title);
}
async function xblAchievements(titleIdHex) {
  const xuid = await xblMe(), titleId = parseInt(titleIdHex, 16);
  // Xbox 360 usa su propio servicio de logros; si no responde con datos, se prueba el de Xbox One/Series.
  for (const p of [`achievements/player/${xuid}/title/${titleId}`, `achievements/x360/${xuid}/title/${titleId}`]) {
    try { const list = xblList(await xbl(p), titleIdHex); if (list.length) return list; } catch (e) { if (e.status === 429 || /clave/.test(e.message)) throw e; }
  }
  return [];
}
// ---------- RetroAchievements ----------
// Requiere RA_USER y RA_API_KEY en .env (cuenta gratuita). Solo se consulta retroachievements.org.
const RA_CONSOLES = { 'SNES': 3, 'NES': 7, 'Family': 7, 'Nintendo 64': 2, 'Game Boy Advance': 5, 'PS1': 12, 'PS2': 21, 'GameCube': 16, 'Nintendo Wii': 19, 'PS Vita': 0, 'Xbox': 0, 'Xbox 360': 0, 'PS3': 0, 'PS4': 0, 'Nintendo Wii U': 0 };
const raReady = () => Boolean(process.env.RA_USER && process.env.RA_API_KEY);
async function raApi(endpoint, params) {
  const url = `https://retroachievements.org/API/${endpoint}?${new URLSearchParams({ y: process.env.RA_API_KEY, z: process.env.RA_USER, ...params })}`;
  const r = await fetch(url, { headers: { 'User-Agent': 'SNES-Manager/1.0 (app local personal)' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Object.assign(new Error(r.status === 401 ? 'RetroAchievements rechazó la clave. Revisa RA_USER y RA_API_KEY en .env.' : `RetroAchievements respondió ${r.status}.`), { status: 502 });
  return r.json();
}
const raLists = new Map(); // consola → lista de juegos con logros (se guarda en memoria durante la sesión)
async function raGameList(consoleId) {
  if (!raLists.has(consoleId)) raLists.set(consoleId, (await raApi('API_GetGameList.php', { i: String(consoleId), f: '1' })).map(g => ({ id: g.ID, title: g.Title, count: g.NumAchievements })));
  return raLists.get(consoleId);
}
function raMatches(title, list) {
  const n = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\(.*?\)|\[.*?\]|~.*?~/g, ' ').replace(/^the\s+|,\s*the\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  const want = n(title), words = new Set(want.split(' '));
  return list.map(g => { const name = n(g.title), shared = name.split(' ').filter(w => words.has(w)).length; return { ...g, score: name === want ? 1000 : shared * 10 - Math.abs(name.length - want.length) / 5 }; })
    .filter(g => g.score > 5).sort((a, b) => b.score - a.score).slice(0, 8);
}
async function raAchievements(gameId) {
  const p = await raApi('API_GetGameInfoAndUserProgress.php', { g: String(gameId), u: process.env.RA_USER });
  const list = Object.values(p.Achievements || {}).sort((a, b) => (a.DisplayOrder || 0) - (b.DisplayOrder || 0)).map(a => ({
    id: `ra-${a.ID}`, title: a.Title, description: a.Description, points: a.Points, badge: String(a.BadgeName || ''),
    unlocked: Boolean(a.DateEarned || a.DateEarnedHardcore), unlockedAt: a.DateEarned || a.DateEarnedHardcore || null,
  }));
  return { title: p.Title || '', list };
}
// Calificación por criterios (historia, gráficos…; se pueden añadir propios) y juegos a los que se parece.
function cleanCriteria(v) {
  if (!Array.isArray(v)) return [];
  const seen = new Set(), out = [];
  for (const c of v.slice(0, 15)) {
    const name = text(40)(c?.name); const key = normalize(name);
    if (!name || seen.has(key)) continue; seen.add(key);
    out.push({ name, score: intOrNull(1, 10)(c?.score) });
  }
  return out;
}
function cleanSimilar(v) {
  if (!Array.isArray(v)) return [];
  const seen = new Set();
  return v.map(t => text(200)(t)).filter(t => t && !seen.has(normalize(t)) && seen.add(normalize(t))).slice(0, 12);
}
const FIELD_CLEANERS = {
  title: text(200),
  platform: v => (platforms.includes(v) ? v : undefined),
  format: v => (v === 'Digital' ? 'Digital' : 'Físico'),
  edition: text(120), region: text(60), playerMode: text(60),
  maxPlayers: intOrNull(1, 999),
  status: v => (STATUSES.includes(v) ? v : undefined),
  rating: intOrNull(1, 10),
  genre: text(200),
  year: v => { const s = text(4)(v); return /^\d{4}$/.test(s) ? s : ''; },
  releaseDate: v => { const s = text(10)(v); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; },
  developer: text(300), publisher: text(300), summary: text(4000),
  catalogId: text(40), catalogTitle: text(200), catalogSource: text(40),
  coverUrl: v => safeIGDBCover(v || ''),
  notes: text(2000), location: text(1000),
  review: text(3000),
  ratingCriteria: cleanCriteria,
  achievements: cleanAchievements,
  similarTo: cleanSimilar,
  physicalAssets: cleanPhysical,
  printDesign: cleanPrintDesign,
  caseType: v => (CASE_TYPES.includes(v) ? v : ''),
  caseColor: v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v) : ''),
  tags: cleanTags,
  scans: cleanScans,
  playSessions: cleanSessions,
  playTimerStartedAt: isoOrNull,
};
// Devuelve solo los campos conocidos y ya limpios; ignora cualquier otro (id, addedAt, duplicateOf…).
function cleanFields(input = {}) {
  const out = {};
  for (const [key, clean] of Object.entries(FIELD_CLEANERS)) {
    if (!(key in input)) continue;
    const value = clean(input[key]);
    if (value !== undefined) out[key] = value;
  }
  return out;
}
const NEW_GAME_DEFAULTS = { edition: '', region: '', playerMode: '', maxPlayers: null, playSessions: [], playTimerStartedAt: null, physicalAssets: {}, status: 'Pendiente', rating: null, genre: '', year: '', releaseDate: '', developer: '', publisher: '', summary: '', catalogId: '', catalogTitle: '', catalogSource: '', coverUrl: '', notes: '', location: '' };

function normalize(value = '') { return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
function fingerprint(g) {
  return [g.title, g.platform, g.edition, g.region, g.catalogId].map(normalize).join('|');
}
function markDuplicates(games) {
  const seen = new Map();
  for (const g of games) { const key = fingerprint(g); g.duplicateOf = seen.has(key) ? seen.get(key) : null; if (!seen.has(key)) seen.set(key, g.id); }
}

async function mergeGameRecords(data, srcId, dstId) {
  const src = data.games.find(g => g.id === srcId), dst = data.games.find(g => g.id === dstId);
  if (!src || !dst || src.id === dst.id) throw new HttpError(400, 'Elige dos copias distintas para fusionar.');
  await materials.combine(data.games, src, dst);
  const rank = ['pending', 'unavailable', 'saved', 'partial', 'printed'], pa = { ...(dst.physicalAssets || {}) };
  for (const [k, v] of Object.entries(src.physicalAssets || {})) if (rank.indexOf(v) > rank.indexOf(pa[k] || 'pending')) pa[k] = v;
  const seen = new Set((dst.playSessions || []).map(x => `${x.startedAt}|${x.minutes}`));
  Object.assign(dst, {
    playSessions: [...(dst.playSessions || []), ...(src.playSessions || []).filter(x => !seen.has(`${x.startedAt}|${x.minutes}`))],
    tags: [...new Set([...(dst.tags || []), ...(src.tags || [])])],
    scans: { ...(src.scans || {}), ...(dst.scans || {}) },
    physicalAssets: pa,
    rating: dst.rating ?? src.rating ?? null, review: dst.review || src.review || '',
    ratingCriteria: dst.ratingCriteria?.length ? dst.ratingCriteria : (src.ratingCriteria || []),
    similarTo: cleanSimilar([...(dst.similarTo || []), ...(src.similarTo || [])]),
    notes: [dst.notes, src.notes].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · ').slice(0, 2000),
    location: dst.location || src.location || '',
    igdb: dst.igdb || src.igdb, igdbId: dst.igdbId || src.igdbId, external: dst.external || src.external, printDesign: dst.printDesign || src.printDesign,
    playTimerStartedAt: dst.playTimerStartedAt || src.playTimerStartedAt || null,
  });
  data.games = data.games.filter(g => g.id !== src.id);
  return dst;
}

// ---------- Aurora y materiales ----------
// ID de Wii (6 letras/números) -> ruta del PNG 3D. Si el mismo juego está en las dos listas, vale cualquiera.
let wiiCoverIndexCache = null, wiiCoverIndexExpiresAt = 0, wiiCoverIndexPending = null;
async function wiiCoverIndex() {
  if (wiiCoverIndexCache && Date.now() < wiiCoverIndexExpiresAt) return wiiCoverIndexCache;
  if (wiiCoverIndexPending) return wiiCoverIndexPending;
  wiiCoverIndexPending = (async () => {
    const index = new Map();
    let lists = [];
    try { lists = (await fs.readdir(WII_LIST_DIR, { withFileTypes: true })).filter(d => d.isDirectory() && /-resources$/i.test(d.name)); } catch {}
    for (const d of lists) {
      const dir = path.join(WII_LIST_DIR, d.name, 'covers', '3d');
      let files = [];
      try { files = await fs.readdir(dir); } catch { continue; }
      for (const f of files) { const m = f.match(/^([A-Z0-9]{4,6})\.png$/i); if (m && !index.has(m[1].toUpperCase())) index.set(m[1].toUpperCase(), path.join(dir, f)); }
    }
    wiiCoverIndexCache = index;
    wiiCoverIndexExpiresAt = Date.now() + WII_INDEX_TTL_MS;
    return index;
  })().finally(() => { wiiCoverIndexPending = null; });
  return wiiCoverIndexPending;
}
// Regiones de GameTDB a probar según la 4.ª letra del ID (E = América, P = Europa, J = Japón...).
function wiiArtRegions(id) {
  const r = id[3];
  const first = r === 'E' || r === 'N' ? ['US'] : r === 'P' || r === 'X' || r === 'Y' || r === 'Z' ? ['ES', 'EN', 'FR', 'DE', 'IT', 'NL', 'PT', 'AU'] : r === 'J' ? ['JA'] : r === 'K' ? ['KO'] : r === 'W' ? ['ZH'] : r === 'S' ? ['ES'] : r === 'F' ? ['FR'] : r === 'D' ? ['DE'] : r === 'I' ? ['IT'] : [];
  return [...new Set([...first, 'US', 'EN'])];
}
const WII_ART_KINDS = { coverfull: ['coverfullHQ', 'coverfull'], disc: ['disc', 'disccustom'] };
const wiiArtPending = new Map(); // descargas en curso, para no pedir dos veces la misma imagen
const wiiArtMissing = new Map(); // "ID/tipo" -> momento en que GameTDB no la tenía (se reintenta tras 1 día)
let wiiArtQueue = Promise.resolve();
let wiiArtCachedIndex = null, wiiArtCachedExpiresAt = 0, wiiArtCachedPending = null, wiiArtCachedGeneration = 0;
function invalidateWiiArtCached() { wiiArtCachedGeneration++; wiiArtCachedIndex = null; wiiArtCachedExpiresAt = 0; }
async function fetchWiiArt(id, kind) {
  const key = `${id}/${kind}`;
  if (wiiArtPending.has(key)) return wiiArtPending.get(key);
  const job = (wiiArtQueue = wiiArtQueue.catch(() => {}).then(async () => {
    for (const folder of WII_ART_KINDS[kind]) for (const region of wiiArtRegions(id)) {
      let r;
      try { r = await fetch(`${WII_ART_BASE}/${folder}/${region}/${id}.png`, { headers: { 'User-Agent': 'SNES-Manager/1.0 (app local personal)' }, signal: AbortSignal.timeout(15000) }); }
      catch { return null; } // sin conexión: no se marca como inexistente
      if (!r.ok) continue;
      const bytes = Buffer.from(await r.arrayBuffer());
      if (bytes.length < 8 || bytes.readUInt32BE(0) !== 0x89504e47) continue;
      await fs.mkdir(path.join(WII_ART_DIR, id), { recursive: true });
      await fs.writeFile(path.join(WII_ART_DIR, id, `${kind}.png`), bytes);
      invalidateWiiArtCached();
      return bytes;
    }
    wiiArtMissing.set(key, Date.now());
    try { await fs.mkdir(path.join(WII_ART_DIR, id), { recursive: true }); await fs.writeFile(path.join(WII_ART_DIR, id, `${kind}.none`), new Date().toISOString()); } catch {}
    return null;
  }));
  wiiArtPending.set(key, job);
  try { return await job; } finally { wiiArtPending.delete(key); }
}
async function wiiArt(id, kind) {
  const file = path.join(WII_ART_DIR, id, `${kind}.png`);
  try { return await fs.readFile(file); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (kind === 'spine' || kind === 'front') {
    const full = await wiiArt(id, 'coverfull');
    if (!full) return null;
    // Misma proporción de caja DVD que Aurora (lomo del 47,4 % al 52,6 %); front = portada plana de 320 px para tarjetas.
    const bytes = kind === 'spine' ? png.auroraSpine(full) : png.wrapFront(full);
    await fs.writeFile(file, bytes);
    invalidateWiiArtCached();
    return bytes;
  }
  if (Date.now() - (wiiArtMissing.get(`${id}/${kind}`) || 0) < 86400000) return null;
  // Lo que GameTDB no tenía (marca <tipo>.none) no se vuelve a pedir en 7 días.
  try { if (Date.now() - (await fs.stat(path.join(WII_ART_DIR, id, `${kind}.none`))).mtimeMs < 7 * 86400000) return null; } catch {}
  const bytes = await fetchWiiArt(id, kind);
  if (bytes) scheduleWiiMarks();
  return bytes;
}
// ID -> { full, disc }: qué imágenes de GameTDB ya están descargadas. Solo los que tienen la carátula
// llevan lomo real en la estantería.
async function wiiArtCached() {
  if (wiiArtCachedIndex && Date.now() < wiiArtCachedExpiresAt) return wiiArtCachedIndex;
  if (wiiArtCachedPending) return wiiArtCachedPending;
  const generation = wiiArtCachedGeneration;
  wiiArtCachedPending = (async () => {
    const ids = new Map();
    let dirs = [];
    try { dirs = await fs.readdir(WII_ART_DIR, { withFileTypes: true }); } catch {}
    await Promise.all(dirs.filter(d => d.isDirectory()).map(async d => {
      let files = [];
      try { files = await fs.readdir(path.join(WII_ART_DIR, d.name)); } catch { return; }
      ids.set(d.name.toUpperCase(), { full: files.includes('coverfull.png'), disc: files.includes('disc.png') });
    }));
    if (generation === wiiArtCachedGeneration) {
      wiiArtCachedIndex = ids;
      wiiArtCachedExpiresAt = Date.now() + WII_INDEX_TTL_MS;
    }
    return ids;
  })().finally(() => { wiiArtCachedPending = null; });
  return wiiArtCachedPending;
}
// Marca en la colección las piezas que ya están guardadas gracias a GameTDB: portada, lomo, contraportada y
// carátula desplegada (carátula completa) y etiqueta de disco. Solo cambia lo que estaba por conseguir.
const WII_BOX_PARTS = ['front', 'spine', 'back', 'wrap'];
async function markWiiAssets() {
  const cached = await wiiArtCached();
  if (!cached.size) return 0;
  return mutateCollection(data => {
    let changed = 0;
    for (const g of data.games) {
      if (g.platform !== 'Nintendo Wii' || g.catalogSource !== 'WiiTDB') continue;
      const has = cached.get(String(g.catalogId || '').toUpperCase());
      if (!has) continue;
      let pa = g.physicalAssets;
      if (typeof pa === 'string') { try { pa = JSON.parse(pa); } catch { pa = {}; } }
      pa = { ...(pa || {}) };
      const parts = [...(has.full ? WII_BOX_PARTS : []), ...(has.disc ? ['disc'] : [])];
      let touched = false;
      for (const k of parts) if (!pa[k] || pa[k] === 'pending' || pa[k] === 'unavailable') { pa[k] = 'saved'; touched = true; }
      if (touched) { g.physicalAssets = pa; changed++; }
    }
    return changed ? { changed } : { changed, save: false };
  }).then(r => r.changed);
}
let wiiMarkTimer = null;
function scheduleWiiMarks() { clearTimeout(wiiMarkTimer); wiiMarkTimer = setTimeout(() => markWiiAssets().catch(e => console.error('Wii: no se pudieron marcar las piezas:', e.message)), 3000); }
// Descarga en lote: carátula completa, lomo y disco de todos los juegos de Wii, de uno en uno con una pausa,
// saltando lo ya descargado y lo que GameTDB no tiene. Se lanza sola al arrancar y con POST /api/wii-art/download-all.
const wiiBatch = { running: false, total: 0, done: 0, full: 0, disc: 0, missing: 0, startedAt: null, finishedAt: null, error: '' };
async function downloadAllWiiArt() {
  if (wiiBatch.running) return wiiBatch;
  const ids = [...new Set((await readCollection()).games.filter(g => g.platform === 'Nintendo Wii' && g.catalogSource === 'WiiTDB').map(g => String(g.catalogId || '').toUpperCase()).filter(id => /^[A-Z0-9]{6}$/.test(id)))];
  Object.assign(wiiBatch, { running: true, total: ids.length, done: 0, full: 0, disc: 0, missing: 0, startedAt: new Date().toISOString(), finishedAt: null, error: '' });
  (async () => {
    let sinceMark = 0;
    for (const id of ids) {
      let files = [];
      try { files = await fs.readdir(path.join(WII_ART_DIR, id)); } catch {}
      const cachedBefore = { full: files.includes('coverfull.png') || files.includes('coverfull.none'), disc: files.includes('disc.png') || files.includes('disc.none') };
      try {
        const full = await wiiArt(id, 'coverfull'); if (full) { wiiBatch.full++; await wiiArt(id, 'spine'); } else wiiBatch.missing++;
        if (await wiiArt(id, 'disc')) wiiBatch.disc++;
      } catch (e) { wiiBatch.error = `${id}: ${e.message}`; }
      wiiBatch.done++;
      if (!cachedBefore.full || !cachedBefore.disc) { sinceMark++; await new Promise(r => setTimeout(r, WII_ART_PAUSE_MS)); }
      if (sinceMark >= 40) { sinceMark = 0; await markWiiAssets().catch(() => {}); }
    }
    await markWiiAssets().catch(e => { wiiBatch.error = e.message; });
  })().finally(() => { wiiBatch.running = false; wiiBatch.finishedAt = new Date().toISOString(); console.log(`Wii (GameTDB): ${wiiBatch.full} carátulas y ${wiiBatch.disc} discos de ${wiiBatch.total} juegos.`); });
  return wiiBatch;
}
const WII_ART_PAUSE_MS = Number(process.env.SNES_WII_ART_PAUSE_MS ?? 400);
async function withAuroraAssets(data) {
  let manifest = { games: {} };
  try { manifest = JSON.parse(await fs.readFile(AURORA_MANIFEST_FILE, 'utf8')); } catch {}
  const hasWii = data.games.some(g => g.platform === 'Nintendo Wii' && g.catalogSource === 'WiiTDB');
  const [wiiCovers, wiiCached] = hasWii ? await Promise.all([wiiCoverIndex(), wiiArtCached()]) : [new Map(), new Map()];
  const games = data.games.map(game => {
    if (game.platform === 'Nintendo Wii' && game.catalogSource === 'WiiTDB') {
      const id = String(game.catalogId || '').toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(id)) return game;
      const has = wiiCached.get(id) || {};
      const art = { full: `/api/wii-art/${id}/coverfull.png`, disc: `/api/wii-art/${id}/disc.png`, spine: has.full ? `/api/wii-art/${id}/spine.png` : '', front: has.full ? `/api/wii-art/${id}/front.png` : '', has: { full: Boolean(has.full), disc: Boolean(has.disc) } };
      return { ...game, wiiArt: art, ...(wiiCovers.has(id) ? { wiiCover: `/api/wii-covers/${id}.png` } : {}) };
    }
    if (game.platform !== 'Xbox 360' || !/^[0-9a-f]{8}$/i.test(String(game.catalogId || ''))) return game;
    const titleId = String(game.catalogId).toUpperCase();
    const listed = manifest.games?.[titleId]?.assets;
    if (!listed) return { ...game, auroraAssets: null };
    const withUrls = kind => (listed[kind] || []).map(asset => ({ ...asset, url: `/api/aurora-assets/${titleId}/${encodeURIComponent(asset.file)}` }));
    const covers = withUrls('cover');
    return { ...game, auroraAssets: {
      titleId, cover: covers[0] || null, covers, front: withUrls('front'),
      background: withUrls('background'), icon: withUrls('icon'), banner: withUrls('banner'),
      slot: withUrls('slot'), screenshots: withUrls('screenshots'),
      spine: covers.length ? `/api/aurora-assets/${titleId}/spine.png` : '',
      thumb: (listed.front || []).length ? `/api/aurora-assets/${titleId}/thumb.png` : '',
    } };
  });
  return { ...data, games };
}
// Raíces independientes de los datos descriptivos de la ficha.
const materials = require('./materiales.cjs');
const { folderPart, materialFolder } = materials;

// ---------- HTTP ----------
function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}
function sendFile(res, req, content, type, cache) {
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
  if (req.method === 'HEAD') return res.end();
  return res.end(content);
}
async function bodyJson(req) {
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 1_000_000) throw new Error('El formulario es demasiado grande.'); }
  return raw ? JSON.parse(raw) : {};
}
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

// Una instalación sin recursos privados también debe poder instalar la interfaz.
async function serveArtwork(res, req, file, label, cache) {
  try {
    const content = await fs.readFile(file);
    return sendFile(res, req, content, MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', cache);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const name = label.replace(/[^A-Za-z0-9 ._-]/g, '').slice(0, 28);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 200" width="600" height="200"><rect x="8" y="12" width="584" height="176" rx="28" fill="#25263e" stroke="#716591" stroke-width="4"/><text x="300" y="113" fill="#f3f1fc" font-size="36" text-anchor="middle" font-family="sans-serif">' + name + '</text></svg>';
    return sendFile(res, req, Buffer.from(svg), 'image/svg+xml', 'no-store');
  }
}

const manejador = async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const isRead = req.method === 'GET' || req.method === 'HEAD';
  try {
    if (url.pathname === '/api/health') return send(res, 200, { ok: true, app: APP_NAME, port: PORT, build: BUILD });
    if (url.pathname === '/api/platforms') return send(res, 200, { platforms });
    if (url.pathname === '/api/catalog/status') return send(res, 200, { igdb: Boolean(process.env.IGDB_CLIENT_ID && process.env.IGDB_CLIENT_SECRET), screenscraper: false });
    if (url.pathname === '/api/catalog/search' && req.method === 'GET') {
      const query = (url.searchParams.get('q') || '').trim().slice(0, 100);
      if (query.length < 2) return send(res, 400, { error: 'Escribe al menos dos caracteres.' });
      try {
        const results = await searchIGDB(query);
        if (!results) return send(res, 503, { error: 'IGDB aún no está configurado. Añade IGDB_CLIENT_ID e IGDB_CLIENT_SECRET al entorno del servidor.' });
        return send(res, 200, { provider: 'IGDB', results });
      } catch (error) { return send(res, 502, { error: error.message || 'No se pudo consultar IGDB.' }); }
    }

    if (url.pathname === '/api/catalog/images' && req.method === 'GET') {
      const id = Number(url.searchParams.get('id'));
      if (!Number.isInteger(id) || id < 1) return send(res, 400, { error: 'Referencia de IGDB no válida.' });
      try {
        const images = await imagesIGDB(id);
        if (!images) return send(res, 503, { error: 'IGDB no está configurado.' });
        return send(res, 200, images);
      } catch (error) { return send(res, 502, { error: error.message || 'No se pudo consultar IGDB.' }); }
    }

    if (url.pathname === '/api/settings' && req.method === 'GET') return send(res, 200, await readSettings());
    if (url.pathname === '/api/settings' && req.method === 'PATCH') {
      const input = await bodyJson(req);
      const settings = await mutateSettings(s => {
        if (input.templateSizes && typeof input.templateSizes === 'object') {
          for (const [key, v] of Object.entries(input.templateSizes)) {
            if (!/^[a-zA-Z0-9]{1,20}$/.test(key)) continue;
            if (v === null) { delete s.templateSizes[key]; continue; }
            const n = (x, min, max) => { const y = Number(x); return Number.isFinite(y) ? Math.max(min, Math.min(max, y)) : null; };
            const size = { width: n(v.width, 10, 400), height: n(v.height, 10, 400), spine: n(v.spine, 0, 60) ?? 0 };
            if (size.width && size.height) s.templateSizes[key] = size;
          }
        }
        // Calibración de la impresora por tamaño de papel: escala real medida y desfase del reverso (doble cara).
        if (input.printCalibration && typeof input.printCalibration === 'object') {
          s.printCalibration ||= {};
          for (const paper of ['a4', 'letter']) {
            const c = input.printCalibration[paper]; if (c === undefined) continue;
            if (c === null) { delete s.printCalibration[paper]; continue; }
            const n = (x, min, max, def) => { const y = Number(x); return Number.isFinite(y) ? Math.max(min, Math.min(max, y)) : def; };
            const one = o => ({ sx: n(o?.sx, 0.9, 1.1, 1), sy: n(o?.sy, 0.9, 1.1, 1), dx: n(o?.dx, -15, 15, 0), dy: n(o?.dy, -15, 15, 0) });
            s.printCalibration[paper] = { portrait: one(c.portrait), landscape: one(c.landscape) };
          }
        }
        // Hoja combinada: piezas pequeñas (etiquetas, discos) de varios juegos para imprimir juntas.
        if ('reviewMinHours' in input) { const h = Number(input.reviewMinHours); if (Number.isFinite(h)) s.reviewMinHours = Math.max(0, Math.min(200, h)); }
        if (Array.isArray(input.printQueue)) s.printQueue = input.printQueue.slice(0, 120).map(cleanQueueItem).filter(Boolean);
      });
      return send(res, 200, settings);
    }

    // Subir una imagen propia a la carpeta de materiales del juego.
    if (url.pathname === '/api/achievements/status' && req.method === 'GET') return send(res, 200, { xbox: xblReady(), xboxConsoles: ['Xbox 360'], retroachievements: raReady(), consoles: Object.entries(RA_CONSOLES).filter(([, id]) => id).map(([p]) => p) });
    const raSearchMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/achievements\/search$/);
    if (raSearchMatch && req.method === 'GET') {
      if (!raReady()) return send(res, 503, { error: 'Falta configurar RetroAchievements (RA_USER y RA_API_KEY en .env).' });
      const game = (await readCollection()).games.find(g => g.id === raSearchMatch[1]);
      if (!game) return send(res, 404, { error: 'Juego no encontrado.' });
      const cid = RA_CONSOLES[game.platform]; if (!cid) return send(res, 400, { error: `RetroAchievements no tiene logros para ${game.platform}.` });
      try { return send(res, 200, { results: raMatches(url.searchParams.get('q') || game.title, await raGameList(cid)) }); }
      catch (error) { return send(res, error.status || 502, { error: error.message }); }
    }
    const raImportMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/achievements\/import$/);
    if (raImportMatch && req.method === 'POST') {
      if (!raReady()) return send(res, 503, { error: 'Falta configurar RetroAchievements (RA_USER y RA_API_KEY en .env).' });
      const { raGameId } = await bodyJson(req);
      if (!Number.isInteger(Number(raGameId)) || Number(raGameId) < 1) return send(res, 400, { error: 'Elige un juego de RetroAchievements.' });
      try {
        const ra = await raAchievements(Number(raGameId));
        const updated = await mutateCollection(data => {
          const g = data.games.find(x => x.id === raImportMatch[1]); if (!g) throw new HttpError(404, 'Juego no encontrado.');
          // Se conservan los logros propios y lo que ya marcaste a mano como conseguido.
          const prev = new Map((g.achievements?.list || []).map(a => [a.id, a]));
          const list = ra.list.map(a => (prev.get(a.id)?.unlocked && !a.unlocked ? { ...a, unlocked: true, unlockedAt: prev.get(a.id).unlockedAt } : a));
          g.achievements = cleanAchievements({ source: 'retroachievements', raGameId: Number(raGameId), raTitle: ra.title, list: [...list, ...(g.achievements?.list || []).filter(a => a.custom)] });
          return g;
        });
        return send(res, 200, updated);
      } catch (error) { if (error instanceof HttpError) throw error; return send(res, error.status || 502, { error: error.message }); }
    }
    const xboxImg = url.pathname.match(/^\/api\/xbox-ach-image\/([0-9A-F]{8})\/([0-9a-f]{1,12})$/);
    if (xboxImg && isRead) {
      const r = await fetch(`http://image.xboxlive.com/global/t.${xboxImg[1].toLowerCase()}/ach/0/${xboxImg[2]}`, { signal: AbortSignal.timeout(10000) });
      if (!r.ok) return send(res, 404, { error: 'Medalla no encontrada.' });
      return sendFile(res, req, Buffer.from(await r.arrayBuffer()), r.headers.get('content-type') || 'image/png', 'public, max-age=604800');
    }
    const xblImportMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/achievements\/xbox$/);
    if (xblImportMatch && req.method === 'POST') {
      if (!xblReady()) return send(res, 503, { error: 'Falta configurar OpenXBL (OPENXBL_KEY en .env).' });
      const game = (await readCollection()).games.find(g => g.id === xblImportMatch[1]);
      if (!game) return send(res, 404, { error: 'Juego no encontrado.' });
      if (game.platform !== 'Xbox 360' || !/^[0-9a-f]{8}$/i.test(game.catalogId || '')) return send(res, 400, { error: 'Solo los juegos de Xbox 360 con Title ID de Aurora pueden traer los logros oficiales.' });
      try {
        const list = await xblAchievements(game.catalogId);
        if (!list.length) return send(res, 404, { error: 'Xbox Live no devolvió logros para este juego.' });
        const updated = await mutateCollection(data => {
          const g = data.games.find(x => x.id === game.id); if (!g) throw new HttpError(404, 'Juego no encontrado.');
          const prev = new Map((g.achievements?.list || []).map(a => [a.id, a]));
          const merged = list.map(a => (prev.get(a.id)?.unlocked && !a.unlocked ? { ...a, unlocked: true, unlockedAt: prev.get(a.id).unlockedAt } : a));
          g.achievements = cleanAchievements({ source: 'xbox', raTitle: 'Xbox Live', list: [...merged, ...(g.achievements?.list || []).filter(a => a.custom)] });
          return g;
        });
        return send(res, 200, updated);
      } catch (error) { if (error instanceof HttpError) throw error; return send(res, error.status || 502, { error: error.message }); }
    }
    if (url.pathname === '/api/manuals/search' && req.method === 'GET') {
      const q = (url.searchParams.get('q') || '').trim();
      if (q.length < 2) return send(res, 400, { error: 'Falta el título.' });
      try { return send(res, 200, { results: await searchManuals(q, url.searchParams.get('platform') || '') }); }
      catch (error) { return send(res, error.status || 502, { error: error.message || 'No se pudo buscar en Internet Archive.' }); }
    }
    const externalMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/external$/);
    if (externalMatch && req.method === 'POST') {
      const game = (await readCollection()).games.find(g => g.id === externalMatch[1]);
      if (!game) return send(res, 404, { error: 'Juego no encontrado.' });
      try {
        const info = await externalInfo(game);
        const updated = await mutateCollection(data => { const g = data.games.find(x => x.id === game.id); if (!g) throw new HttpError(404, 'Juego no encontrado.'); g.external = info; return g; });
        return send(res, 200, updated);
      } catch (error) { if (error instanceof HttpError) throw error; return send(res, error.status || 502, { error: error.message || 'No se pudieron consultar otras fuentes.' }); }
    }
    // Completa la ficha con IGDB: usa el igdbId elegido, el de la ficha, o busca por título y consola.
    const enrichMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/enrich$/);
    if (enrichMatch && req.method === 'POST') {
      const input = await bodyJson(req);
      const game = (await readCollection()).games.find(g => g.id === enrichMatch[1]);
      if (!game) return send(res, 404, { error: 'Juego no encontrado.' });
      try {
        const chosen = Number(input.igdbId) || Number(game.igdbId) || (game.catalogSource === 'IGDB' && /^\d+$/.test(game.catalogId || '') ? Number(game.catalogId) : 0) || await matchIGDB(game.title, game.platform);
        if (!chosen) return send(res, 404, { error: 'No encontré este juego en IGDB. Búscalo por otro nombre.' });
        const details = await detailsIGDB(chosen);
        if (!details) return send(res, 404, { error: 'IGDB no devolvió la ficha.' });
        const updated = await mutateCollection(data => { const g = data.games.find(x => x.id === game.id); if (!g) throw new HttpError(404, 'Juego no encontrado.'); g.igdbId = chosen; g.igdb = details; return g; });
        return send(res, 200, updated);
      } catch (error) { if (error instanceof HttpError) throw error; return send(res, error.status || 502, { error: error.message || 'No se pudo consultar IGDB.' }); }
    }

    const uploadMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/materials\/upload$/);
    if (uploadMatch && req.method === 'POST') {
      const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[String(req.headers['content-type'] || '').split(';')[0]];
      if (!ext) return send(res, 400, { error: 'Solo se aceptan imágenes PNG, JPG o WebP.' });
      const chunks = []; let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > 40 * 1024 * 1024) return send(res, 413, { error: 'La imagen supera 40 MB.' }); chunks.push(chunk); }
      // kind=original → originales/ (imágenes para imprimir); kind=scan → escaneos/<lado>-… (copia impresa,
      // ya recortada); kind=photo → escaneos/fotos/<lado>-… (foto sin recortar, para volver a recortar).
      const kind = url.searchParams.get('kind') || 'original';
      const side = SCAN_SIDES.includes(url.searchParams.get('side')) ? url.searchParams.get('side') : '';
      if ((kind === 'scan' || kind === 'photo') && !side) return send(res, 400, { error: 'Falta el lado escaneado.' });
      const subdir = kind === 'scan' ? 'escaneos' : kind === 'photo' ? 'escaneos/fotos' : 'originales';
      const base = side || folderPart(path.parse(url.searchParams.get('name') || 'imagen').name).slice(0, 60) || 'imagen';
      const stem = kind === 'original' ? `${backupStamp()}-${base}` : `${base}-${backupStamp()}`;
      const bytes = Buffer.concat(chunks);
      // Serializar con las fusiones y bajas sin reescribir la colección al subir un archivo.
      const uploaded = await mutateCollection(async ({games}) => {
        const game = games.find(g => g.id === uploadMatch[1]);
        if (!game) throw new HttpError(404, 'Juego no encontrado.');
        const paths = await materials.roots(games,game);
        const rel = await materials.store(paths, `${subdir}/${stem}.${ext}`, file => fs.writeFile(file,bytes,{flag:'wx'}));
        return { save:false, file: { name:path.basename(rel), path:rel, type:'image', url:`/api/games/${encodeURIComponent(game.id)}/material-file?path=${encodeURIComponent(rel)}` } };
      });
      return send(res, 201, uploaded.file);
    }

    // Proxy de portadas de IGDB para que el visor 3D pueda grabar la animación (canvas sin restricciones de origen).
    if (url.pathname === '/api/image-proxy' && req.method === 'GET') {
      const target = safeIGDBCover(url.searchParams.get('url') || '');
      if (!target) return send(res, 400, { error: 'Solo se permiten imágenes de IGDB.' });
      const upstream = await fetch(target);
      if (!upstream.ok) return send(res, 502, { error: 'IGDB no devolvió la imagen.' });
      return sendFile(res, req, Buffer.from(await upstream.arrayBuffer()), upstream.headers.get('content-type') || 'image/jpeg', 'public, max-age=604800');
    }

    const wiiCoverMatch = url.pathname.match(/^\/api\/wii-covers\/([A-Z0-9]{4,6})\.png$/i);
    if (wiiCoverMatch && isRead) {
      const file = (await wiiCoverIndex()).get(wiiCoverMatch[1].toUpperCase());
      if (!file) return send(res, 404, { error: 'Carátula de Wii no encontrada.' });
      return sendFile(res, req, await fs.readFile(file), 'image/png', 'public, max-age=604800');
    }

    if (url.pathname === '/api/wii-art/status' && isRead) return send(res, 200, wiiBatch);
    if (url.pathname === '/api/wii-art/download-all' && req.method === 'POST') return send(res, 202, await downloadAllWiiArt());

    const wiiArtMatch = url.pathname.match(/^\/api\/wii-art\/([A-Z0-9]{6})\/(coverfull|disc|spine|front)\.png$/i);
    if (wiiArtMatch && isRead) {
      const bytes = await wiiArt(wiiArtMatch[1].toUpperCase(), wiiArtMatch[2].toLowerCase());
      if (!bytes) return send(res, 404, { error: 'GameTDB no tiene esta imagen de Wii (o no hay conexión).' });
      return sendFile(res, req, bytes, 'image/png', 'public, max-age=604800');
    }

    const auroraFileMatch = url.pathname.match(/^\/api\/aurora-assets\/([0-9A-Fa-f]{8})\/([a-z0-9-]+\.png)$/i);
    if (auroraFileMatch && isRead) {
      const [, titleId, filename] = auroraFileMatch;
      if (!/^(?:cover(?:-\d{2})?|front(?:-\d{2})?|background(?:-\d{2})?|icon(?:-\d{2})?|banner(?:-\d{2})?|slot(?:-\d{2})?|screenshot-\d{2,}|spine|thumb)\.png$/i.test(filename)) return send(res, 404, { error: 'Imagen Aurora no encontrada.' });
      const dir = path.join(AURORA_EXPORT_DIR, titleId.toUpperCase()), file = path.join(dir, filename.toLowerCase());
      // spine.png (lomo recortado) y thumb.png (portada de 200 px) son derivados ligeros:
      // se crean la primera vez que se piden y quedan guardados junto a los originales.
      if (/^(spine|thumb)\.png$/i.test(filename)) {
        try { return sendFile(res, req, await fs.readFile(file), 'image/png', 'public, max-age=604800'); }
        catch (e) { if (e.code !== 'ENOENT') throw e; }
        const bytes = /^spine/i.test(filename) ? png.auroraSpine(await fs.readFile(path.join(dir, 'cover.png'))) : png.thumbnail(await fs.readFile(path.join(dir, 'front.png')));
        await fs.writeFile(file, bytes);
        return sendFile(res, req, bytes, 'image/png', 'public, max-age=604800');
      }
      const content = await fs.readFile(path.join(dir, filename));
      return sendFile(res, req, content, 'image/png', 'public, max-age=86400');
    }

    if (url.pathname === '/api/games' && req.method === 'GET') return send(res, 200, await withAuroraAssets(await readCollection()));

    const materialMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/materials$/);
    if (materialMatch && req.method === 'GET') {
      const { games } = await readCollection();
      const game = games.find(g => g.id === materialMatch[1]);
      if (!game) return send(res, 404, { error: 'Juego no encontrado.' });
      const folder = materialFolder(game);
      const files = await materials.listFiles(await materials.roots(games,game));
      return send(res, 200, { folder: path.relative(DATA_DIR, folder).split(path.sep).join('/'), files: files.map(f => ({ ...f, url: `/api/games/${encodeURIComponent(game.id)}/material-file?path=${encodeURIComponent(f.path)}` })) });
    }

    const materialFileMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/material-file$/);
    if (materialFileMatch && isRead) {
      const { games } = await readCollection();
      const game = games.find(g => g.id === materialFileMatch[1]);
      if (!game) return send(res, 404, { error: 'Juego no encontrado.' });
      const rel = url.searchParams.get('path') || '';
      if (!materials.validFile(rel)) return send(res, 400, { error:'Ruta de material no válida.' });
      const file = await materials.findFile(await materials.roots(games,game),rel);
      if (!file) return send(res, 404, { error:'Archivo no encontrado.' });
      return sendFile(res, req, await fs.readFile(file), MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'no-cache');
    }

    if (url.pathname === '/api/games' && req.method === 'POST') {
      const input = await bodyJson(req);
      const fields = cleanFields(input);
      if (!fields.title || !fields.platform) return send(res, 400, { error: 'Nombre y consola son obligatorios.' });
      const item = await mutateCollection(data => {
        const item = { id: crypto.randomUUID(), legacyMaterials: null, ...NEW_GAME_DEFAULTS, format: 'Físico', ...fields, addedAt: new Date().toISOString() };
        item.duplicateOf = data.games.find(g => fingerprint(g) === fingerprint(item))?.id || null;
        data.games.unshift(item);
        return item;
      });
      return send(res, 201, item);
    }

    const gameMatch = url.pathname.match(/^\/api\/games\/([^/]+)$/);
    if (gameMatch && req.method === 'PATCH') {
      const input = await bodyJson(req);
      const patch = cleanFields(input);
      if ('title' in input && !patch.title) return send(res, 400, { error: 'El nombre del juego no puede quedar vacío.' });
      if ('platform' in input && !patch.platform) return send(res, 400, { error: 'Consola no válida.' });
      if ('status' in input && !patch.status) return send(res, 400, { error: 'Estado no válido.' });
      const minHours = (await readSettings()).reviewMinHours ?? 2;
      const updated = await mutateCollection(data => {
        const i = data.games.findIndex(g => g.id === gameMatch[1]);
        if (i < 0) throw new HttpError(404, 'Juego no encontrado.');
        // Calificar o reseñar exige un mínimo de horas jugadas (en cualquier copia del mismo título).
        const cur = data.games[i];
        const newRating = 'rating' in patch && patch.rating != null && patch.rating !== cur.rating;
        const newReview = ('review' in patch && patch.review && patch.review !== (cur.review || ''))
          || ('ratingCriteria' in patch && patch.ratingCriteria.some(c => c.score != null) && JSON.stringify(patch.ratingCriteria) !== JSON.stringify(cur.ratingCriteria || []));
        if (newRating || newReview) {
          const key = normalize(cur.title), minutes = data.games.filter(g => normalize(g.title) === key).reduce((n, g) => n + minutesPlayed(g), 0);
          if (minutes < minHours * 60) throw new HttpError(400, `Para calificar o reseñar necesitas al menos ${minHours} h jugadas (llevas ${Math.floor(minutes / 60)} h ${minutes % 60} min).`);
          if (newReview || newRating) patch.reviewedAt = new Date().toISOString();
        }
        if (['title','year','edition','region','platform'].some(k => k in patch && patch[k] !== cur[k])) {
          materials.pinLegacy(data.games, cur);
        }
        data.games[i] = { ...cur, ...patch };
        markDuplicates(data.games);
        return data.games[i];
      });
      return send(res, 200, updated);
    }
    // Fusionar una copia repetida en otra: se suman sesiones, etiquetas, escaneos y materiales, y se borra la repetida.
    if (url.pathname === '/api/games/merge-batch' && req.method === 'POST') {
      const { into, sources } = await bodyJson(req);
      const ids = [...new Set((Array.isArray(sources) ? sources : []).filter(id => typeof id === 'string' && id && id !== into))];
      if (!into || !ids.length) throw new HttpError(400, 'Elige la copia que conservarás y al menos una copia para fusionar.');
      const merged = await mutateCollection(async data => {
        if (!data.games.some(g => g.id === into) || ids.some(id => !data.games.some(g => g.id === id))) throw new HttpError(404, 'Una o más copias ya no existen.');
        await backupCollection('antes-de-fusionar', true);
        let result;
        for (const id of ids) result = await mergeGameRecords(data, id, into);
        markDuplicates(data.games);
        return result;
      });
      return send(res, 200, merged);
    }
    const mergeMatch = url.pathname.match(/^\/api\/games\/([^/]+)\/merge$/);
    if (mergeMatch && req.method === 'POST') {
      const { into } = await bodyJson(req);
      const merged = await mutateCollection(async data => {
        if (!data.games.some(g => g.id === mergeMatch[1]) || !data.games.some(g => g.id === into) || mergeMatch[1] === into) throw new HttpError(400, 'Elige dos copias distintas para fusionar.');
        await backupCollection('antes-de-fusionar', true);
        const dst = await mergeGameRecords(data, mergeMatch[1], into);
        markDuplicates(data.games);
        return dst;
      });
      return send(res, 200, merged);
    }
    if (gameMatch && req.method === 'DELETE') {
      await mutateCollection(async data => {
        const before = data.games.length;
        const removed = data.games.find(g => g.id === gameMatch[1]);
        if (removed) materials.pinLegacy(data.games, removed);
        data.games = data.games.filter(g => g.id !== gameMatch[1]);
        if (before === data.games.length) throw new HttpError(404, 'Juego no encontrado.');
        await backupCollection('antes-de-borrar', true);
        markDuplicates(data.games);
      });
      return send(res, 200, { ok: true });
    }

    if (url.pathname === '/api/export' && req.method === 'GET') return send(res, 200, await readCollection());
    if (!isRead) return send(res, 405, { error: 'Método no permitido.' });

    if (url.pathname.startsWith('/console-art/')) {
      let name;
      try { name = decodeURIComponent(url.pathname.slice('/console-art/'.length)); } catch { return send(res, 400, { error: 'Nombre de imagen no válido.' }); }
      if (!CONSOLE_ART_FILES.has(name)) return send(res, 404, { error: 'Imagen de consola no encontrada.' });
      // Versión reducida para la web (Datos/Pngs Consolas/web); si falta, se usa el original.
      const webFile = path.join(CONSOLE_ART_DIR, 'web', name);
      const file = await fs.access(webFile).then(() => webFile, () => path.join(CONSOLE_ART_DIR, name));
      return await serveArtwork(res, req, file, platforms.find(p => CONSOLE_ARTWORK[p] === name) || 'Consola', 'public, max-age=86400');
    }
    if (url.pathname.startsWith('/logos/')) {
      let name;
      try { name = decodeURIComponent(url.pathname.slice('/logos/'.length)); } catch { return send(res, 400, { error: 'Nombre de logo no válido.' }); }
      if (!name || name !== path.basename(name) || !/^[-\w .()]+\.(png|jpe?g|webp|svg)$/i.test(name)) return send(res, 404, { error: 'Logo no encontrado.' });
      const file = path.join(DATA_DIR, 'logos consolas', name);
      return await serveArtwork(res, req, file, path.parse(name).name, 'no-cache');
    }
    const requested = PUBLIC_FILES.get(url.pathname);
    if (!requested) return send(res, 404, { error: 'No encontrado.' });
    const file = path.join(ROOT, requested);
    return sendFile(res, req, await fs.readFile(file), MIME[path.extname(file)] || 'application/octet-stream', 'no-cache');
  } catch (error) {
    if (error instanceof HttpError) return send(res, error.status, { error: error.message });
    if (error.code === 'ENOENT') return send(res, 404, { error: 'Archivo no encontrado.' });
    console.error(error);
    if (!res.headersSent) send(res, error instanceof SyntaxError ? 400 : 500, { error: error instanceof SyntaxError ? 'Datos enviados no válidos.' : 'Error interno del servidor.' });
    else res.end();
  }
};

const server = http.createServer(manejador);

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`El puerto ${PORT} ya está ocupado. No se inició otra instancia de ${APP_NAME}.`);
    console.error(`Si ${APP_NAME} ya está abierto, visita http://localhost:${PORT}.`);
    process.exitCode = 1;
    return;
  }
  console.error(`No se pudo iniciar ${APP_NAME}:`, error.message);
  process.exitCode = 1;
});

backupCollection('inicio', true)
  .catch(error => console.error('No se pudo crear la copia de seguridad inicial:', error.message))
  .finally(() => server.listen(PORT, HOST, () => {
    console.log(`${APP_NAME} disponible en http://localhost:${PORT}`);
    console.log('Para otros dispositivos en tu red local, usa la dirección IP de este PC en el mismo puerto.');
    console.log(`Copias de seguridad automáticas en ${path.relative(ROOT, BACKUP_DIR)}`);
    // HTTPS es opcional y requiere un certificado configurado localmente.
    try {
      const fsSync = require('node:fs');
      const https = require('node:https');
      const tlsDir = path.join(DATA_DIR, 'local-tls');
      const certFile = path.join(tlsDir, 'server-cert.pem');
      const keyFile = path.join(tlsDir, 'server-key.pem');
      if (fsSync.existsSync(certFile) && fsSync.existsSync(keyFile)) {
        const HTTPS_PORT = Number(process.env.SNES_HTTPS_PORT || (DEFAULT_PORT + 1));
        https.createServer({ cert: fsSync.readFileSync(certFile), key: fsSync.readFileSync(keyFile) }, manejador)
          .on('error', error => console.error(`HTTPS ${HTTPS_PORT}:`, error.message))
          .listen(HTTPS_PORT, HOST, () => console.log(`${APP_NAME} por HTTPS en el puerto ${HTTPS_PORT}`));
      }
    } catch (error) { console.error('HTTPS no disponible:', error.message); }
    // La descarga de arte de Wii al iniciar es opcional.
    if (process.env.SNES_WII_ART_AUTO === '1') setTimeout(() => downloadAllWiiArt().catch(e => console.error('Wii (GameTDB):', e.message)), 5000);
  }));
