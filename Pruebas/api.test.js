// Pruebas de la API del servidor. Arrancan server.js en un puerto libre con una carpeta de datos
// temporal (SNES_DATA_DIR), así nunca tocan data/collection.json real.
// Ejecutar: npm test   (o: node --test Pruebas/)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const png = require('../App/png.cjs');

const ROOT = path.join(__dirname, '..', 'App');
let dir, server, base, gametdb;
// GameTDB simulado: solo tiene la carátula completa US de SM2E52 (100×40) y ningún disco; cuenta las peticiones.
const gametdbHits = [];
const fakeFull = png.encodePNG({ width: 100, height: 40, data: Buffer.alloc(100 * 40 * 4, 200) });

const freePort = () => new Promise(res => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); });
async function api(method, url, body, headers = { 'Content-Type': 'application/json' }) {
  const r = await fetch(base + url, { method, headers, body: body === undefined ? undefined : typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body) });
  const type = r.headers.get('content-type') || '';
  return { status: r.status, body: type.includes('json') ? await r.json() : await r.arrayBuffer() };
}
const sampleGame = { title: 'Super Metroid', platform: 'SNES', format: 'Físico' };

before(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'snes-test-'));
  await fs.writeFile(path.join(dir, 'collection.json'), JSON.stringify({ games: [] }));
  gametdb = http.createServer((req, res) => { gametdbHits.push(req.url); if (req.url === '/wii/coverfullHQ/US/SM2E52.png' || req.url === '/wii/coverfullHQ/US/RSBE01.png' || req.url === '/wii/disc/US/RSBE01.png') { res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(fakeFull); } res.writeHead(404); res.end(); }).listen(0, '127.0.0.1');
  await new Promise(r => gametdb.once('listening', r));
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [path.join(ROOT, 'server.js')], { env: { ...process.env, SNES_WII_ART_BASE: `http://127.0.0.1:${gametdb.address().port}/wii`, SNES_WII_ART_AUTO: '0', SNES_WII_ART_PAUSE_MS: '0', PORT: String(port), HOST: '127.0.0.1', SNES_DATA_DIR: dir, IGDB_CLIENT_ID: '', IGDB_CLIENT_SECRET: '', RA_USER: '', RA_API_KEY: '', OPENXBL_KEY: '' }, stdio: 'pipe' });
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/api/health'); return; } catch { await new Promise(r => setTimeout(r, 100)); } }
  throw new Error('El servidor de prueba no arrancó.');
});
after(async () => {
  if (server && server.exitCode === null && server.signalCode === null) {
    const closed = new Promise(resolve => server.once('close', resolve));
    server.kill();
    await closed;
  }
  gametdb?.close();
  if (dir && path.dirname(dir) === path.resolve(os.tmpdir()) && /^snes-test-[a-z0-9]+$/i.test(path.basename(dir))) {
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('health responde con el nombre de la app', async () => {
  const r = await api('GET', '/api/health');
  assert.equal(r.status, 200); assert.equal(r.body.app, 'SNES Manager');
});

test('alta: limpia campos y descarta los que no se permiten', async () => {
  const r = await api('POST', '/api/games', { ...sampleGame, rating: '', maxPlayers: '', coverUrl: 'https://evil.example/x.png', addedAt: '1999', id: 'hack', physicalAssets: '{"front":"printed","bogus":"x"}', tags: 'Favoritos, Favoritos ,  Por reimprimir' });
  assert.equal(r.status, 201);
  assert.notEqual(r.body.id, 'hack');
  assert.equal(r.body.rating, null); assert.equal(r.body.maxPlayers, null);
  assert.equal(r.body.coverUrl, '');
  assert.notEqual(r.body.addedAt, '1999');
  assert.deepEqual(r.body.physicalAssets, { front: 'printed' });
  assert.deepEqual(r.body.tags, ['Favoritos', 'Por reimprimir']);
});

test('alta: exige nombre y consola válida', async () => {
  assert.equal((await api('POST', '/api/games', { title: '', platform: 'SNES' })).status, 400);
  assert.equal((await api('POST', '/api/games', { title: 'X', platform: 'Sega' })).status, 400);
});

test('edición: valida estado, nombre, nota y diseño de impresión', async () => {
  const { body: g } = await api('POST', '/api/games', { ...sampleGame, title: 'Chrono Trigger' });
  assert.equal((await api('PATCH', `/api/games/${g.id}`, { status: 'Raro' })).status, 400);
  assert.equal((await api('PATCH', `/api/games/${g.id}`, { title: '   ' })).status, 400);
  assert.equal((await api('PATCH', '/api/games/no-existe', { rating: 5 })).status, 404);
  await api('PATCH', `/api/games/${g.id}`, { playSessions: [{ startedAt: '2026-01-01T00:00:00Z', endedAt: '2026-01-01T03:00:00Z', minutes: 180 }] });
  const r = await api('PATCH', `/api/games/${g.id}`, { rating: '7', caseType: 'cartucho', caseColor: '#123abc', printDesign: { template: 'dvd', front: { src: 'javascript:alert(1)' }, back: { src: '/api/games/x/material-file?path=a.png' }, width: 9999 } });
  assert.equal(r.status, 200);
  assert.equal(r.body.rating, 7); assert.equal(r.body.caseType, 'cartucho'); assert.equal(r.body.caseColor, '#123abc');
  assert.equal(r.body.printDesign.front.src, '');
  assert.equal(r.body.printDesign.back.src, '/api/games/x/material-file?path=a.png');
  assert.equal(r.body.printDesign.width, 400);
});

test('escaneos: solo rutas dentro de escaneos/ y lados conocidos', async () => {
  const { body: g } = await api('POST', '/api/games', { ...sampleGame, title: 'EarthBound' });
  const r = await api('PATCH', `/api/games/${g.id}`, { scans: { front: { file: 'escaneos/front-1.jpg', source: 'escaneos/fotos/front-1.png', corners: [[0, 0], [1, 0], [1, 1], [0, 1]] }, back: { file: '../collection.json' }, cara: { file: 'escaneos/x.jpg' } } });
  assert.deepEqual(Object.keys(r.body.scans), ['front']);
  assert.equal(r.body.scans.front.source, 'escaneos/fotos/front-1.png');
});

test('ediciones simultáneas no se pierden', async () => {
  const ids = [];
  for (let i = 0; i < 15; i++) ids.push((await api('POST', '/api/games', { ...sampleGame, title: `Juego ${i}` })).body.id);
  await Promise.all(ids.map(id => api('PATCH', `/api/games/${id}`, { notes: 'concurrente' })));
  const { body } = await api('GET', '/api/games');
  assert.equal(body.games.filter(g => g.notes === 'concurrente').length, 15);
});

test('repetidos: misma consola, título y edición', async () => {
  const a = (await api('POST', '/api/games', { ...sampleGame, title: 'Zelda' })).body;
  const b = (await api('POST', '/api/games', { ...sampleGame, title: 'zelda' })).body;
  assert.equal(b.duplicateOf, a.id);
});

test('borrar crea una copia de seguridad antes', async () => {
  const { body: g } = await api('POST', '/api/games', { ...sampleGame, title: 'Para borrar' });
  assert.equal((await api('DELETE', `/api/games/${g.id}`)).status, 200);
  const files = await fs.readdir(path.join(dir, 'backups'));
  assert.ok(files.some(f => f.includes('antes-de-borrar')));
  assert.equal((await api('DELETE', `/api/games/${g.id}`)).status, 404);
});

test('materiales: abrir la ficha no crea carpetas y no se puede salir de la carpeta', async () => {
  const { body: g } = await api('POST', '/api/games', { ...sampleGame, title: 'Sin carpeta' });
  const r = await api('GET', `/api/games/${g.id}/materials`);
  assert.equal(r.status, 200); assert.deepEqual(r.body.files, []);
  await assert.rejects(fs.access(path.join(dir, 'Imagenes Juegos', 'SNES', 'Sin carpeta')));
  assert.equal((await api('GET', `/api/games/${g.id}/material-file?path=${encodeURIComponent('../../../collection.json')}`)).status, 400);
});

test('subidas: originales, escaneos y fotos van a carpetas separadas', async () => {
  const { body: g } = await api('POST', '/api/games', { ...sampleGame, title: 'Subidas' });
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const up = (q, type = 'image/png') => api('POST', `/api/games/${g.id}/materials/upload?${q}`, png, { 'Content-Type': type });
  assert.match((await up('kind=original&name=portada.png')).body.path, /^originales\/\d{8}-\d{6}-portada\.png$/);
  assert.match((await up('kind=scan&side=front')).body.path, /^escaneos\/front-\d{8}-\d{6}\.png$/);
  assert.match((await up('kind=photo&side=back')).body.path, /^escaneos\/fotos\/back-/);
  assert.equal((await up('kind=scan')).status, 400);
  assert.equal((await up('kind=original', 'text/html')).status, 400);
  const list = await api('GET', `/api/games/${g.id}/materials`);
  assert.equal(list.body.files.length, 3);
});

test('ajustes: medidas reales por plantilla', async () => {
  const r = await api('PATCH', '/api/settings', { templateSizes: { snesLabel: { width: 84.5, height: 45, spine: 0 }, 'mal nombre!': { width: 1, height: 1 } } });
  assert.deepEqual(r.body.templateSizes, { snesLabel: { width: 84.5, height: 45, spine: 0 } });
  assert.deepEqual((await api('GET', '/api/settings')).body.templateSizes.snesLabel.width, 84.5);
});

test('proxy de imágenes solo acepta IGDB', async () => {
  assert.equal((await api('GET', `/api/image-proxy?url=${encodeURIComponent('https://evil.example/a.jpg')}`)).status, 400);
});

test('archivos públicos: solo la lista blanca', async () => {
  assert.equal((await api('GET', '/studio.js')).status, 200);
  assert.equal((await api('GET', '/server.js')).status, 404);
  assert.equal((await api('GET', '/.env')).status, 404);
});

test('ajustes: calibración de impresora y hoja combinada se validan', async () => {
  const r = await api('PATCH', '/api/settings', {
    printCalibration: { a4: { portrait: { sx: 1.02, sy: 5, dx: 2, dy: -99 } }, carta: { portrait: { sx: 1 } } },
    printQueue: [{ type: 'label', gameId: 'g1', title: 'X', width: 83, height: 44, src: '/api/games/g1/material-file?path=a.png' }, { type: 'label', src: 'javascript:1' }, { type: 'caja', src: '/api/x' }],
  });
  assert.deepEqual(r.body.printCalibration.a4.portrait, { sx: 1.02, sy: 1.1, dx: 2, dy: -15 });
  assert.equal(r.body.printCalibration.carta, undefined);
  assert.equal(r.body.printQueue.length, 1); assert.ok(r.body.printQueue[0].id);
});

test('calificar y reseñar exige un mínimo de horas jugadas', async () => {
  const { body: g } = await api('POST', '/api/games', { ...sampleGame, title: 'Sin jugar todavía' });
  const r1 = await api('PATCH', `/api/games/${g.id}`, { rating: 8 });
  assert.equal(r1.status, 400); assert.match(r1.body.error, /al menos 2 h/);
  assert.equal((await api('PATCH', `/api/games/${g.id}`, { review: 'Genial' })).status, 400);
  assert.equal((await api('PATCH', `/api/games/${g.id}`, { notes: 'otra cosa', rating: null })).status, 200); // sin calificar sí se puede editar
  await api('PATCH', `/api/games/${g.id}`, { playSessions: [{ startedAt: '2026-01-01T00:00:00Z', endedAt: '2026-01-01T02:30:00Z', minutes: 150 }] });
  const r2 = await api('PATCH', `/api/games/${g.id}`, { rating: 8, review: 'Genial' });
  assert.equal(r2.status, 200); assert.equal(r2.body.rating, 8); assert.equal(r2.body.review, 'Genial'); assert.ok(r2.body.reviewedAt);
  await api('PATCH', '/api/settings', { reviewMinHours: 10 });
  assert.equal((await api('PATCH', `/api/games/${g.id}`, { rating: 8, title: 'Sin jugar todavía' })).status, 200); // misma nota: no se bloquea
  assert.equal((await api('PATCH', `/api/games/${g.id}`, { rating: 9 })).status, 400);
  await api('PATCH', '/api/settings', { reviewMinHours: 2 });
});

test('calificación por criterios y «parecido a» se guardan limpios y respetan el mínimo de horas', async () => {
  const { body: g } = await api('POST', '/api/games', { ...sampleGame, title: 'Criterios de prueba' });
  const crit = [{ name: 'Historia', score: 9 }, { name: 'historia', score: 3 }, { name: 'Música', score: 11 }, { name: '', score: 5 }];
  assert.equal((await api('PATCH', `/api/games/${g.id}`, { ratingCriteria: crit })).status, 400); // sin horas no se califica
  const r0 = await api('PATCH', `/api/games/${g.id}`, { similarTo: ['Zelda', 'zelda', '', 'Metroid'] });
  assert.equal(r0.status, 200); assert.deepEqual(r0.body.similarTo, ['Zelda', 'Metroid']); // «parecido a» no exige horas
  await api('PATCH', `/api/games/${g.id}`, { playSessions: [{ startedAt: '2026-01-01T00:00:00Z', endedAt: '2026-01-01T03:00:00Z', minutes: 180 }] });
  const r1 = await api('PATCH', `/api/games/${g.id}`, { ratingCriteria: crit });
  assert.equal(r1.status, 200);
  assert.deepEqual(r1.body.ratingCriteria, [{ name: 'Historia', score: 9 }, { name: 'Música', score: 10 }]);
  assert.ok(r1.body.reviewedAt);
});

test('ficha ampliada y manuales responden con error claro sin conexión a IGDB', async () => {
  const { body: g } = await api('POST', '/api/games', { ...sampleGame, title: 'Ficha' });
  const r = await api('POST', `/api/games/${g.id}/enrich`, {});
  assert.equal(r.status, 503); assert.match(r.body.error, /IGDB/);
  assert.equal((await api('GET', '/api/manuals/search?q=')).status, 400);
});

test('otras fuentes: juego inexistente da 404', async () => {
  assert.equal((await api('POST', '/api/games/no-existe/external', {})).status, 404);
});

test('fusionar repetidos suma sesiones, etiquetas y materiales y borra la copia', async () => {
  const a = (await api('POST', '/api/games', { ...sampleGame, title: 'Fusion', tags: 'A' })).body;
  const b = (await api('POST', '/api/games', { ...sampleGame, title: 'Fusion', tags: 'B', physicalAssets: '{"front":"printed"}' })).body;
  await api('PATCH', `/api/games/${b.id}`, { playSessions: [{ startedAt: '2026-01-01T00:00:00Z', endedAt: '2026-01-01T01:00:00Z', minutes: 60 }] });
  const r = await api('POST', `/api/games/${b.id}/merge`, { into: a.id });
  assert.equal(r.status, 200); assert.deepEqual(r.body.tags, ['A', 'B']); assert.equal(r.body.physicalAssets.front, 'printed'); assert.equal(r.body.playSessions.length, 1);
  const all = (await api('GET', '/api/games')).body.games;
  assert.ok(!all.some(g => g.id === b.id));
  assert.equal((await api('POST', `/api/games/${a.id}/merge`, { into: a.id })).status, 400);
});

test('logros: se guardan limpios, se marcan y RetroAchievements avisa si falta la clave', async () => {
  const { body: g } = await api('POST', '/api/games', { ...sampleGame, title: 'Logros de prueba' });
  const r = await api('PATCH', `/api/games/${g.id}`, { achievements: { source: 'raro', list: [
    { id: 'a1', title: 'Primer jefe', points: 5000, badge: '12345', unlocked: true },
    { id: 'a2', title: '', points: 5 },
    { id: 'a3', title: 'Secreto', badge: '../x', custom: true },
  ] } });
  assert.equal(r.status, 200);
  const a = r.body.achievements;
  assert.equal(a.source, 'manual'); assert.equal(a.list.length, 2);
  assert.equal(a.list[0].points, 1000); assert.ok(a.list[0].unlockedAt); assert.equal(a.list[1].badge, ''); assert.equal(a.list[1].custom, true);
  const st = await api('GET', '/api/achievements/status');
  assert.equal(st.body.retroachievements, false); assert.ok(st.body.consoles.includes('SNES')); assert.ok(!st.body.consoles.includes('Xbox 360'));
  assert.equal((await api('GET', `/api/games/${g.id}/achievements/search`)).status, 503);
  assert.equal((await api('POST', `/api/games/${g.id}/achievements/import`, { raGameId: 1 })).status, 503);
});

test('logros de Xbox: avisa si falta la clave y solo acepta imágenes de Xbox Live', async () => {
  const { body: g } = await api('POST', '/api/games', { title: 'Halo Prueba', platform: 'Xbox 360', format: 'Digital' });
  assert.equal((await api('POST', `/api/games/${g.id}/achievements/xbox`, {})).status, 503);
  const st = await api('GET', '/api/achievements/status');
  assert.equal(st.body.xbox, false); assert.deepEqual(st.body.xboxConsoles, ['Xbox 360']);
  const r = await api('PATCH', `/api/games/${g.id}`, { achievements: { source: 'xbox', list: [
    { id: 'x1', title: 'Bueno', image: 'https://images-eds-ssl.xboxlive.com/image?url=abc' },
    { id: 'x2', title: 'Malo', image: 'https://evil.example/x.png' },
    { id: 'x3', title: 'Medalla 360', image: '/api/xbox-ach-image/4D5307E6/2' },
    { id: 'x4', title: 'Ruta rara', image: '/api/xbox-ach-image/../../x' },
  ] } });
  assert.equal(r.body.achievements.source, 'xbox');
  assert.ok(r.body.achievements.list[0].image.startsWith('https://images-eds-ssl.xboxlive.com/'));
  assert.equal(r.body.achievements.list[1].image, '');
  assert.equal(r.body.achievements.list[2].image, '/api/xbox-ach-image/4D5307E6/2'); assert.equal(r.body.achievements.list[3].image, '');
});

test('carátulas 3D de Wii: se enlazan a los juegos importados y se sirven', async () => {
  const covers = path.join(dir, 'Juegos Wii', 'Juegos Wii Gym-resources', 'covers', '3d');
  await fs.mkdir(covers, { recursive: true });
  const bytes = Buffer.from('89504e470d0a1a0a', 'hex');
  await fs.writeFile(path.join(covers, 'SM2E52.png'), bytes);
  const r = await api('POST', '/api/games', { title: '10 Minute Solution', platform: 'Nintendo Wii', format: 'Digital', catalogId: 'SM2E52', catalogSource: 'WiiTDB' });
  assert.equal(r.status, 201);
  const games = (await api('GET', '/api/games')).body.games;
  assert.equal(games.find(g => g.catalogId === 'SM2E52').wiiCover, '/api/wii-covers/SM2E52.png');
  const img = await api('GET', '/api/wii-covers/SM2E52.png', undefined, {});
  assert.equal(img.status, 200);
  assert.deepEqual(Buffer.from(img.body), bytes);
  assert.equal((await api('GET', '/api/wii-covers/ZZZE99.png', undefined, {})).status, 404);
  assert.equal((await api('GET', '/api/wii-covers/..%2F..%2Fx.png', undefined, {})).status, 404);
});

test('arte de Wii de GameTDB: carátula completa, lomo y disco se bajan una vez y quedan guardados', async () => {
  let games = (await api('GET', '/api/games')).body.games;
  const wii = games.find(g => g.catalogId === 'SM2E52');
  assert.equal(wii.wiiArt.full, '/api/wii-art/SM2E52/coverfull.png');
  assert.equal(wii.wiiArt.disc, '/api/wii-art/SM2E52/disc.png');
  assert.equal(wii.wiiArt.spine, ''); // aún no está descargada: la estantería no la pide
  const full = await api('GET', '/api/wii-art/SM2E52/coverfull.png', undefined, {});
  assert.equal(full.status, 200);
  assert.deepEqual(Buffer.from(full.body), fakeFull);
  await fs.access(path.join(dir, 'Imagenes Juegos', 'Wii', '_GameTDB', 'SM2E52', 'coverfull.png'));
  const spine = await api('GET', '/api/wii-art/SM2E52/spine.png', undefined, {});
  assert.equal(spine.status, 200);
  assert.equal(png.decodePNG(Buffer.from(spine.body)).width, 6); // lomo del 47,4 % al 52,6 % de 100 px (47 a 53)
  games = (await api('GET', '/api/games')).body.games;
  assert.equal(games.find(g => g.catalogId === 'SM2E52').wiiArt.spine, '/api/wii-art/SM2E52/spine.png');
  assert.equal(games.find(g => g.catalogId === 'SM2E52').wiiArt.front, '/api/wii-art/SM2E52/front.png');
  const front = await api('GET', '/api/wii-art/SM2E52/front.png', undefined, {});
  assert.equal(front.status, 200);
  assert.equal(png.decodePNG(Buffer.from(front.body)).width, 47); // portada plana: del 52,6 % al final (53 a 100)
  const before = gametdbHits.length;
  assert.equal((await api('GET', '/api/wii-art/SM2E52/coverfull.png', undefined, {})).status, 200);
  assert.equal(gametdbHits.length, before); // ya no vuelve a GameTDB
  assert.equal((await api('GET', '/api/wii-art/SM2E52/disc.png', undefined, {})).status, 404);
  const afterDisc = gametdbHits.length;
  assert.ok(gametdbHits.includes('/wii/disc/US/SM2E52.png'));
  assert.equal((await api('GET', '/api/wii-art/SM2E52/disc.png', undefined, {})).status, 404);
  assert.equal(gametdbHits.length, afterDisc); // lo que no existe no se vuelve a pedir enseguida
  assert.equal((await api('GET', '/api/wii-art/..%2F..%2Fx/disc.png', undefined, {})).status, 404);
  assert.equal((await api('GET', '/api/wii-art/SM2E52/manual.png', undefined, {})).status, 404);
});

test('descarga en lote de Wii: baja lo que falta y marca portada, lomo, contraportada y disco en la colección', async () => {
  const r = await api('POST', '/api/games', { title: 'Super Smash Bros. Brawl', platform: 'Nintendo Wii', format: 'Digital', catalogId: 'RSBE01', catalogSource: 'WiiTDB', physicalAssets: '{"front":"printed"}' });
  assert.equal(r.status, 201);
  assert.equal((await api('POST', '/api/wii-art/download-all', {})).status, 202);
  let st;
  for (let i = 0; i < 50; i++) { st = (await api('GET', '/api/wii-art/status')).body; if (!st.running) break; await new Promise(res => setTimeout(res, 100)); }
  assert.equal(st.running, false); assert.equal(st.total, 2);
  await new Promise(res => setTimeout(res, 200));
  const games = (await api('GET', '/api/games')).body.games, pa = g => typeof g.physicalAssets === 'string' ? JSON.parse(g.physicalAssets) : g.physicalAssets;
  const brawl = games.find(g => g.catalogId === 'RSBE01'), sm2 = games.find(g => g.catalogId === 'SM2E52');
  assert.deepEqual(pa(brawl), { front: 'printed', spine: 'saved', back: 'saved', wrap: 'saved', disc: 'saved' }); // lo impreso no se toca
  assert.deepEqual(pa(sm2), { front: 'saved', spine: 'saved', back: 'saved', wrap: 'saved' }); // sin disco en GameTDB
  assert.deepEqual(brawl.wiiArt.has, { full: true, disc: true });
  await fs.access(path.join(dir, 'Imagenes Juegos', 'Wii', '_GameTDB', 'RSBE01', 'spine.png'));
  await fs.access(path.join(dir, 'Imagenes Juegos', 'Wii', '_GameTDB', 'SM2E52', 'disc.none'));
});

// Materiales de copias distintas con los mismos datos descriptivos.
const gamePath = g => '/api/games/'+g.id;
const listFiles = async g => (await api('GET',gamePath(g)+'/materials')).body;
async function sendScan(g,side,bytes=fakeFull,kind='scan'){
  const r=await api('POST',gamePath(g)+'/materials/upload?kind='+kind+'&side='+side,bytes,{'Content-Type':'image/png'});
  assert.equal(r.status,201);
  return r.body;
}
async function makeCopy(title,catalogId){
  const r=await api('POST','/api/games',{...sampleGame,title,year:'1999',edition:'Especial',catalogId});
  assert.equal(r.status,201);return r.body;
}

test('dos códigos, o dos ejemplares del mismo código, aíslan la lista y la lectura directa',async()=>{
  const a=await makeCopy('Gemelos','A'), b=await makeCopy('Gemelos','B'), c=await makeCopy('Gemelos','A');
  const front=await sendScan(a,'front');
  for(const other of [b,c]){
    const list=await listFiles(other);
    assert.deepEqual(list.files,[]);
    assert.notEqual(list.folder,(await listFiles(a)).folder);
    const cross=front.url.replace(a.id,other.id);
    assert.equal((await api('GET',cross)).status,404);
    assert.equal((await fetch(base+cross,{method:'HEAD'})).status,404);
  }
  const photo=await sendScan(b,'back',fakeFull,'photo');
  const art=await sendScan(c,'media',fakeFull,'original');
  assert.equal((await api('GET',photo.url.replace(b.id,a.id))).status,404);
  assert.equal((await api('GET',art.url.replace(c.id,b.id))).status,404);
  const folder=(await listFiles(a)).folder;
  await api('PATCH',gamePath(a),{title:'Corregido',edition:'Otra',year:'2003',platform:'PS2',catalogId:'C'});
  assert.equal((await listFiles(a)).folder,folder);
  assert.deepEqual(Buffer.from((await api('GET',front.url)).body),fakeFull);
});

test('subidas simultáneas del mismo lado no sobrescriben una foto anterior',async()=>{
  const g=await makeCopy('Ráfaga','R');
  const photos=await Promise.all([1,2,3].map(n=>sendScan(g,'front',Buffer.from([n]),'photo')));
  assert.equal(new Set(photos.map(p=>p.path)).size,3);
  for(const [i,p] of photos.entries())assert.deepEqual(Buffer.from((await api('GET',p.url)).body),Buffer.from([i+1]));
});

test('una fusión explícita conserva escaneo, foto, original y diseño en la copia de destino',async()=>{
  const a=await makeCopy('Combinación','A'), b=await makeCopy('Combinación','B');
  const front=await sendScan(a,'front'), photo=await sendScan(a,'front',fakeFull,'photo'), art=await sendScan(a,'front',fakeFull,'original');
  await sendScan(b,'back');
  await api('PATCH',gamePath(a),{scans:{front:{file:front.path,source:photo.path}},printDesign:{front:{src:art.url}}});
  const r=await api('POST',gamePath(a)+'/merge',{into:b.id});
  assert.equal(r.status,200);
  assert.equal((await listFiles(b)).files.length,4);
  for(const file of [r.body.scans.front.file,r.body.scans.front.source]){
    assert.equal((await api('GET',gamePath(b)+'/material-file?path='+encodeURIComponent(file))).status,200);
  }
  assert.equal((await api('GET',r.body.printDesign.front.src)).status,200);
});

test('material anterior inequívoco sigue visible al renombrar, el ambiguo permanece sin asignar',async()=>{
  // Simula tres fichas de la versión anterior dentro del temporal exclusivo del ensayo.
  const file=path.join(dir,'collection.json'), data=JSON.parse(await fs.readFile(file,'utf8'));
  const add=(id,title)=>({...sampleGame,id,title,catalogId:id});
  const a=add('anterior1','Con legado'), b=add('anterior2','Ambiguo'), c=add('anterior3','Ambiguo');
  data.games.push(a,b,c);
  await fs.writeFile(file,JSON.stringify(data));
  for(const g of [a,b]){
    const old=path.join(dir,'Imagenes Juegos',g.platform,g.title,'Standard','escaneos');
    await fs.mkdir(old,{recursive:true});await fs.writeFile(path.join(old,'old.png'),fakeFull);
  }
  const rel='/material-file?path=escaneos%2Fold.png';
  assert.equal((await listFiles(a)).files.length,1);
  await api('PATCH',gamePath(a),{title:'Nombre corregido'});
  assert.equal((await api('GET',gamePath(a)+rel)).status,200);
  for(const g of [b,c]){
    assert.equal((await listFiles(g)).files.length,0);
    assert.equal((await api('GET',gamePath(g)+rel)).status,404);
  }
  await api('DELETE',gamePath(c));
  assert.equal((await api('GET',gamePath(b)+rel)).status,404);
  await sendScan(b,'front');
  assert.equal((await listFiles(b)).files.length,1);
});


test('dos fusiones rápidas respaldan los dos estados anteriores, también en lote', async () => {
  const folder = path.join(dir,'backups');
  const old = new Set(await fs.readdir(folder));
  const ids = [];
  for (let i=0;i<4;i++) ids.push((await api('POST','/api/games',{...sampleGame,title:'Serie de muestra'})).body.id);
  const [into,first,...sources] = ids;
  const states = [await fs.readFile(path.join(dir,'collection.json'),'utf8')];
  assert.equal((await api('POST','/api/games/'+first+'/merge',{into})).status,200);
  states.push(await fs.readFile(path.join(dir,'collection.json'),'utf8'));
  assert.equal((await api('POST','/api/games/merge-batch',{into,sources})).status,200);
  const backups = (await fs.readdir(folder)).filter(n=>!old.has(n)&&n.endsWith('-antes-de-fusionar.json'));
  assert.equal(backups.length,2);
  const contents = await Promise.all(backups.map(n=>fs.readFile(path.join(folder,n),'utf8')));
  for (const raw of states) assert.ok(contents.includes(raw));
});

test('dos borrados consecutivos conservan cada versión completa del catálogo', async () => {
  const folder = path.join(dir,'backups');
  const old = new Set(await fs.readdir(folder));
  const ids = [];
  for(let i=0;i<2;i++) ids.push((await api('POST','/api/games',{...sampleGame,title:'Borrado '+i})).body.id);
  const states = [];
  for (const id of ids) {
    states.push(await fs.readFile(path.join(dir,'collection.json'),'utf8'));
    assert.equal((await api('DELETE','/api/games/'+id)).status,200);
  }
  const backups = (await fs.readdir(folder)).filter(n=>!old.has(n)&&n.endsWith('-antes-de-borrar.json'));
  assert.equal(backups.length,2);
  const contents = await Promise.all(backups.map(n=>fs.readFile(path.join(folder,n),'utf8')));
  for (const raw of states) assert.ok(contents.includes(raw));
});

test('si no se puede respaldar, ni el borrado ni la fusión cambian el catálogo', async () => {
  const folder = path.join(dir,'backups');
  const create = async () => (await api('POST','/api/games',{...sampleGame,title:'Sin respaldo'})).body.id;
  const into = await create(), id = await create();
  const before = await fs.readFile(path.join(dir,'collection.json'),'utf8');
  await fs.rename(folder,folder+'.apartado');
  try {
    await fs.writeFile(folder,'archivo de ensayo',{flag:'wx'});
    assert.equal((await api('DELETE','/api/games/'+id)).status,500);
    assert.equal((await api('POST','/api/games/'+id+'/merge',{into})).status,500);
    assert.equal(await fs.readFile(path.join(dir,'collection.json'),'utf8'),before);
  } finally {
    await fs.unlink(folder);
    await fs.rename(folder+'.apartado',folder);
  }
});
