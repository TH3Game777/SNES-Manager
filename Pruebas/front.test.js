// Pruebas de la lógica del navegador (estudio, escaneo) cargando los scripts en un contexto aislado
// con un DOM mínimo simulado: medidas de las hojas, imposición del manual, etiquetas por hoja y enderezado.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadBrowserScripts(files) {
  const el = () => new Proxy({ addEventListener() {}, classList: { add() {}, remove() {}, toggle() {} }, style: {}, dataset: {}, querySelectorAll: () => [], appendChild() {}, innerHTML: '' }, { get: (t, k) => (k in t ? t[k] : undefined), set: (t, k, v) => { t[k] = v; return true; } });
  const ctx = {
    console, setTimeout, clearTimeout, Promise, Math, Number, String, JSON, Object, Array, Map, Set, Error, Date, URL, encodeURIComponent, parseInt,
    document: { addEventListener() {}, createElement: el, querySelector: el, querySelectorAll: () => [], body: el() },
    window: { addEventListener() {}, devicePixelRatio: 1, innerHeight: 800, scrollTo() {} },
    MutationObserver: class { observe() {} },
    requestAnimationFrame() {}, cancelAnimationFrame() {}, performance: { now: () => 0 },
    games: [], activeView: 'collection', activePlatform: '', setView(v) { ctx.lastView = v; },
    $: el, esc: (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    api: () => Promise.resolve({}), toast() {}, patchGame: async () => ({}), showGameDetails() {}, readPhysicalAssets: () => ({}), gameCoverUrl: () => '', playMinutes: () => 0, formatPlaytime: m => `${m} min`, gameThumbnailUrl: () => '',
  };
  vm.createContext(ctx);
  // Las declaraciones const/let de nivel superior se comparten entre scripts igual que en el navegador.
  const src = files.map(f => fs.readFileSync(path.join(__dirname, '..', 'App', f), 'utf8')).join('\n;\n')
    + '\n;globalThis.__t = { STUDIO_TEMPLATES, studioSheets, studioPage, labelGrid, bookletSheets, studioTemplateFor, squareToQuad, caseDims, packQueue, wheelWinner, spineFace, discSource, fullWrap, interiorSource, frontImage, openPlatformShelf, showcase, setStudio: v => { studio = v; } };';
  vm.runInContext(src, ctx);
  ctx.__t.ctx = ctx;
  return ctx.__t;
}
// Los objetos del contexto aislado son de otro "realm": se copian para compararlos.
const plain = v => JSON.parse(JSON.stringify(v));
const T = loadBrowserScripts(['studio.js', 'coleccion.js', 'vitrina.js', 'impresion.js', 'descubrir.js', 'ficha.js']);
const slot = (src = '') => ({ src, fit: 'cover', x: 50, y: 50 });
const design = over => ({ template: 'dvd', paper: 'a4', width: 273, height: 183, spine: 14, bleed: 3, marks: true, wrap: slot(), front: slot('/f.png'), back: slot('/b.png'), spineImage: slot(), interior: slot('/i.png'), interiorRotate: false, printInterior: true, spineText: 'Halo', spineBg: '#2d8a2d', spineColor: '#ffffff', disc: slot(), discText: '', label: slot('/l.png'), labelText: '', copies: 1, ...over });

test('caja DVD: A4 apaisado, cara exterior + interior y medidas en mm', () => {
  const d = design();
  assert.deepEqual(plain(T.studioPage(d)), { w: 297, h: 210 });
  const sheets = T.studioSheets(d, true);
  assert.equal(sheets.length, 2);
  assert.match(sheets[0], /width:279mm;height:189mm/); // 273 + 2×3 de sangrado
  assert.match(sheets[0], /width:14mm/); // lomo
});

test('sin imagen interior solo se imprime la cara exterior', () => {
  assert.equal(T.studioSheets(design({ interior: slot('') }), true).length, 1);
});

test('etiquetas de cartucho: cuántas caben en A4', () => {
  const page = { w: 210, h: 297 };
  const g = T.labelGrid(design({ template: 'snesLabel', width: 83, height: 44, copies: 50 }), page);
  assert.equal(g.cols, 2); assert.equal(g.fits, 2 * 5); assert.equal(g.n, 10);
});

test('manual en folleto: imposición correcta para grapar al centro', () => {
  const pages = Array.from({ length: 6 }, (_, i) => ({ group: 'Tus originales para imprimir', label: `originales/x-manual-${String(i + 1).padStart(2, '0')}.png`, url: `/p${i + 1}.png` }));
  T.setStudio({ sources: pages.reverse() });
  const sheet = (inner, label) => label;
  const labels = T.bookletSheets(design({ template: 'booklet', width: 130, height: 183, marks: false }), { w: 297, h: 210 }, sheet, false);
  assert.deepEqual(plain(labels), ['Pliego 1 · cara A (páginas 8 y 1)', 'Pliego 1 · cara B (páginas 2 y 7)', 'Pliego 2 · cara A (páginas 6 y 3)', 'Pliego 2 · cara B (páginas 4 y 5)']);
});

test('plantilla según el tipo de caja', () => {
  assert.equal(T.studioTemplateFor({ platform: 'PS3' }), 'bluray');
  assert.equal(T.studioTemplateFor({ platform: 'SNES', caseType: 'carton' }), 'snesBox');
  assert.equal(T.studioTemplateFor({ platform: 'Nintendo 64', caseType: 'cartucho' }), 'n64Label');
  assert.equal(T.studioTemplateFor({ platform: 'Xbox 360', caseType: 'steelbook' }), 'bluray');
});

test('enderezado: la homografía lleva las esquinas del cuadrado a las de la foto', () => {
  const quad = [[10, 20], [200, 5], [220, 300], [0, 280]];
  const m = T.squareToQuad(quad);
  const map = (u, v) => { const den = m.g * u + m.h * v + 1; return [(m.a * u + m.b * v + m.c) / den, (m.d * u + m.e * v + m.f) / den]; };
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => {
    const [x, y] = map(u, v);
    assert.ok(Math.abs(x - quad[i][0]) < 1e-6 && Math.abs(y - quad[i][1]) < 1e-6, `esquina ${i}`);
  });
});

test('visor 3D: proporciones de la caja según su tipo', () => {
  assert.deepEqual(plain(T.caseDims({ platform: 'SNES', caseType: 'cartucho' })), { w: 128, h: 88, d: 20 });
  const dvd = T.caseDims({ platform: 'Xbox 360', caseType: 'dvd' });
  assert.equal(dvd.h, 183); assert.equal(dvd.w, (273 - 14) / 2);
});

test('hoja combinada: acomoda piezas en filas y abre otra hoja cuando no caben', () => {
  const page = { w: 210, h: 297 };
  const labels = Array.from({ length: 12 }, () => ({ type: 'label', width: 83, height: 44 }));
  const pages = T.packQueue(labels, page);
  assert.equal(pages.length, 2); assert.equal(pages[0].length, 10); assert.equal(pages[1].length, 2);
  for (const { it, x, y } of pages[0]) assert.ok(x + it.width <= 202 && y + it.height <= 289, 'dentro de los márgenes');
  assert.equal(T.packQueue([{ type: 'label', width: 300, height: 20 }], page).length, 0); // demasiado grande
});

test('ruleta: el sector que queda bajo el puntero es el elegido', () => {
  for (const n of [2, 5, 10]) for (let target = 0; target < n; target++) {
    const step = (Math.PI * 2) / n, final = -Math.PI / 2 - (target * step + step / 2) - Math.PI * 2 * 5 + step * 0.2;
    assert.equal(T.wheelWinner(final, n), target, `n=${n} objetivo=${target}`);
  }
});

test('menú lateral: cada consola abre su estantería en orden aleatorio', () => {
  T.openPlatformShelf('SNES');
  assert.equal(T.ctx.lastView, 'showcase');
  assert.equal(T.showcase.platform, 'SNES'); assert.equal(T.showcase.mode, 'shelf'); assert.equal(T.showcase.sort, 'random'); assert.equal(T.showcase.digital, true);
});

test('vitrina de Wii: carátula completa y disco de GameTDB, lomo real solo si ya está descargado', () => {
  const g = { title: 'Backyard Baseball 10', platform: 'Nintendo Wii', catalogSource: 'WiiTDB', catalogId: 'R22E01', wiiCover: '/api/wii-covers/R22E01.png', wiiArt: { full: '/api/wii-art/R22E01/coverfull.png', disc: '/api/wii-art/R22E01/disc.png', spine: '' } };
  assert.equal(T.fullWrap(g), '/api/wii-art/R22E01/coverfull.png');
  assert.equal(T.discSource(g), '/api/wii-art/R22E01/disc.png');
  assert.ok(!T.spineFace(g, 20, 280).includes('/api/wii-art/'));
  assert.ok(T.spineFace({ ...g, wiiArt: { ...g.wiiArt, spine: '/api/wii-art/R22E01/spine.png' } }, 20, 280).includes('/api/wii-art/R22E01/spine.png'));
});

test('vitrina de Wii: la cara interior no usa la miniatura 3D y la portada plana va antes que ella', () => {
  const g = { title: 'Back to the Future', platform: 'Nintendo Wii', wiiCover: '/api/wii-covers/SBFE5G.png', wiiArt: { full: '/api/wii-art/SBFE5G/coverfull.png', front: '/api/wii-art/SBFE5G/front.png' } };
  assert.equal(T.interiorSource(g), '');
  assert.equal(T.interiorSource({ ...g, igdb: { artworks: [], screenshots: ['https://images.igdb.com/s1.jpg'] } }), 'https://images.igdb.com/s1.jpg');
  assert.equal(T.frontImage(g), '/api/wii-art/SBFE5G/front.png');
  assert.equal(T.frontImage({ ...g, wiiArt: {} }), '/api/wii-covers/SBFE5G.png');
});

test('ficha de IGDB parcial o sin galerías se abre sin modificar los datos', () => {
  const { fichaPanel } = T.ctx;
  for (const igdb of [undefined, { name:'Solo nombre' }, { artworks:null, screenshots:{}, franchises:false, videos:'', similar:'texto', websites:[null,'incompleta'], genres:'Acción' }]) {
    const game={id:'muestra',title:'Aventura de muestra',igdb,external:{}};
    const before=JSON.stringify(game);
    const html=fichaPanel(game);
    assert.match(html, /TU OPINIÓN/);
    if(igdb)assert.match(html, /Aventura de muestra|Solo nombre/);
    else assert.match(html, /Completar con IGDB/);
    assert.doesNotMatch(html,/class="ficha-gallery"|class="ficha-videos"/);
    assert.equal(JSON.stringify(game),before);
  }
});

test('ficha de IGDB conserva imágenes, saga, enlaces y vídeos válidos aunque falten otras listas', () => {
  const igdb={name:'Aventura',artworks:[null,'https://images.igdb.com/t_1080p/ejemplo.jpg'],videos:[null,{id:'abc12345678',name:'Tráiler'}],franchises:['Saga de ejemplo'],websites:['inválido','https://example.org/juego'],similar:['Otro juego']};
  const html=T.ctx.fichaBody({id:'a',title:'Uno',igdb});
  for(const token of ['t_screenshot_med/ejemplo.jpg','Saga de ejemplo','example.org','abc12345678','Otro juego'])assert.ok(html.includes(token),token);
});
