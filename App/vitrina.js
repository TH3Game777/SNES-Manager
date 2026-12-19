// Vitrina: vista opcional de la colección física (estantería de lomos, cuadrícula 5/7/9 y lista),
// visor 3D de cada caja y grabación de una animación para compartir.
// Usa globales de app.js (games, esc, $, toast, gameCoverUrl, showGameDetails), de studio.js
// (STUDIO_TEMPLATES, studioTemplateFor, studioSize) y de coleccion.js (scanUrl, caseTypeOf, caseColorOf).

const showcase = { mode: 'shelf', size: 7, platform: '', sort: 'title', faces: 'spines', digital: false, query: '' };
const showcaseRandom = new Map(); // orden aleatorio estable mientras la estantería siga abierta
const colorCache = new Map(); // url → [r,g,b]

const proxied = url => (url && url.startsWith('https://images.igdb.com/') ? `/api/image-proxy?url=${encodeURIComponent(url)}` : url);
const igdbBig = url => (url || '').replace('/t_cover_big/', '/t_1080p/');
// Imagen ligera para estantería y cuadrícula (miniatura de Aurora si existe); frontImage es la de máxima calidad para el visor 3D.
function frontThumb(g) { return scanUrl(g, 'front') || scanUrl(g, 'media') || g.auroraAssets?.thumb || g.auroraAssets?.front?.[0]?.url || g.coverUrl || g.wiiArt?.front || g.wiiCover || ''; }
function frontImage(g) { return scanUrl(g, 'front') || scanUrl(g, 'media') || g.auroraAssets?.front?.[0]?.url || igdbBig(g.coverUrl) || g.wiiArt?.front || g.wiiCover || ''; }
function backImage(g) { return scanUrl(g, 'back') || g.printDesign?.back?.src || ''; }
function spineImage(g) { return scanUrl(g, 'spine') || g.printDesign?.spineImage?.src || ''; }

// Medidas físicas (mm) de la caja para la estantería y el visor: ancho del frente, alto y fondo.
function caseDims(g) {
  const type = caseTypeOf(g);
  if (type === 'cartucho') return { SNES: { w: 128, h: 88, d: 20 }, 'Nintendo 64': { w: 116, h: 76, d: 19 }, NES: { w: 120, h: 133, d: 18 } }[g.platform] || { w: 110, h: 80, d: 18 };
  const tpl = studioTemplateFor(g), s = studioSize(tpl), kind = STUDIO_TEMPLATES[tpl]?.kind;
  if (kind === 'box') return { w: s.width, h: s.height, d: s.spine };
  if (kind !== 'wrap') return { w: 135, h: 190, d: 14 };
  return { w: (s.width - s.spine) / 2, h: s.height, d: Math.max(8, s.spine) };
}
function contrastText(hex) { const n = parseInt((hex || '#222222').slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return r * 0.3 + g * 0.59 + b * 0.11 > 150 ? '#1a1a1a' : '#ffffff'; }

function showcaseGames() {
  const q = fold(showcase.query || '');
  let list = games.filter(g => (showcase.digital || g.format === 'Físico') && (!showcase.platform || g.platform === showcase.platform) && (!q || fold(`${g.title} ${(g.tags || []).join(' ')}`).includes(q)));
  const by = {
    title: (a, b) => a.title.localeCompare(b.title, 'es'),
    platform: (a, b) => a.platform.localeCompare(b.platform, 'es') || a.title.localeCompare(b.title, 'es'),
    recent: (a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''),
    color: (a, b) => hueOf(a) - hueOf(b),
    random: (a, b) => randKey(a) - randKey(b),
  };
  return list.sort(by[showcase.sort] || by.title);
}
// Igual que al abrir un cajón: se baraja de nuevo cada vez que se abre la consola, y lo ya jugado o terminado tiende a salir después.
function randKey(g) { if (!showcaseRandom.has(g.id)) showcaseRandom.set(g.id, Math.random() + (playMinutes(g) > 0 ? 0.35 : 0) + (g.status === 'Terminado' ? 0.35 : 0)); return showcaseRandom.get(g.id); }
// Abre la estantería de una consola desde el menú lateral, en orden aleatorio, con todas sus copias.
function openPlatformShelf(platform) {
  showcaseRandom.clear();
  Object.assign(showcase, { mode: 'shelf', faces: 'spines', platform, sort: 'random', digital: true });
  activePlatform = '';
  setView('showcase');
  document.querySelectorAll('.platform-item').forEach(b => b.classList.toggle('selected', b.dataset.platform === platform));
  $('#crumb-title').textContent = `VITRINA · ${platform.toUpperCase()}`;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function hueOf(g) {
  const c = colorCache.get(frontThumb(g)); if (!c) return 999;
  const [r, gg, b] = c.map(v => v / 255), max = Math.max(r, gg, b), min = Math.min(r, gg, b), d = max - min;
  if (d < 0.08) return 400 + max * 100; // grises al final, de oscuro a claro
  const h = max === r ? ((gg - b) / d) % 6 : max === gg ? (b - r) / d + 2 : (r - gg) / d + 4;
  return (h * 60 + 360) % 360;
}
// Color medio de la portada (para ordenar por color del arte). Las de IGDB pasan por el proxy local.
async function averageColor(url) {
  if (!url || colorCache.has(url)) return;
  try {
    const img = new Image(); img.crossOrigin = 'anonymous'; img.src = proxied(url); await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0, 16, 16);
    const d = ctx.getImageData(0, 0, 16, 16).data; let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    colorCache.set(url, [r / 256, g / 256, b / 256]);
  } catch { colorCache.set(url, [128, 128, 128]); }
}

function renderShowcase() {
  const platforms = [...new Set(games.filter(g => showcase.digital || g.format === 'Físico').map(g => g.platform))].sort((a, b) => a.localeCompare(b, 'es'));
  const btn = (key, value, label) => `<button type="button" class="quick-chip ${showcase[key] === value ? 'active' : ''}" data-sc="${key}" data-value="${esc(String(value))}">${label}</button>`;
  $('#showcase-toolbar').innerHTML = `<div class="quick-chips">${btn('mode', 'shelf', 'Estantería')}${btn('mode', 'grid', 'Cuadrícula')}${btn('mode', 'list', 'Lista')}</div>
    ${showcase.mode === 'grid' ? `<div class="quick-chips">${[5, 7, 9].map(n => btn('size', n, `${n} por fila`)).join('')}</div>` : ''}
    ${showcase.mode === 'shelf' ? `<div class="quick-chips">${btn('faces', 'spines', 'Lomos')}${btn('faces', 'covers', 'Portadas')}</div>` : ''}
    <select data-sc-select="platform"><option value="">Todas las consolas</option>${platforms.map(p => `<option ${showcase.platform === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
    <select data-sc-select="sort">${[['random', 'Orden aleatorio'], ['title', 'Nombre A–Z'], ['platform', 'Consola'], ['color', 'Color del arte'], ['recent', 'Añadidos recientemente']].map(([v, l]) => `<option value="${v}" ${showcase.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <label class="studio-check"><input type="checkbox" data-sc-digital ${showcase.digital ? 'checked' : ''}> Incluir digitales</label>
    <input type="search" class="sc-search" placeholder="Buscar en la vitrina…" value="${esc(showcase.query)}" data-sc-search>`;
  const list = showcaseGames(), body = $('#showcase-body');
  if (!list.length) { body.innerHTML = '<div class="empty-state"><h3>No hay copias físicas con estos filtros</h3><p>Marca “Incluir digitales” o cambia la consola.</p></div>'; return; }
  if (showcase.mode === 'list') body.innerHTML = listHtml(list);
  else if (showcase.mode === 'grid') body.innerHTML = `<div class="sc-grid" style="--cols:${showcase.size}">${list.map(gridCard).join('')}</div>`;
  else body.innerHTML = shelfHtml(list);
  body.querySelectorAll('img').forEach(img => img.addEventListener('error', () => img.remove(), { once: true }));
  if (showcase.sort === 'color' && list.some(g => frontThumb(g) && !colorCache.has(frontThumb(g)))) {
    body.insertAdjacentHTML('afterbegin', '<p class="studio-hint">Calculando el color de cada portada…</p>');
    Promise.all(list.map(g => averageColor(frontThumb(g)))).then(() => { if (activeView === 'showcase') renderShowcase(); });
  }
}
function gridCard(g) {
  const img = frontThumb(g);
  return `<button type="button" class="sc-card" data-viewer="${esc(g.id)}" title="${esc(g.title)} · ${esc(g.platform)}${g.igdb?.critics?.score != null ? ` · crítica ${g.igdb.critics.score}/100` : ''}${playMinutes(g) ? ` · ${formatPlaytime(playMinutes(g))} jugadas` : ''}">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : `<span class="sc-noimg" style="background:${esc(caseColorOf(g))};color:${contrastText(caseColorOf(g))}">${esc(g.title)}</span>`}<span>${esc(g.title)}</span></button>`;
}
function listHtml(list) {
  const parts = ['front', 'spine', 'back', 'wrap', 'disc', 'cartridge', 'cassette', 'manual', 'inserts'];
  const rows = list.map(g => {
    const assets = typeof readPhysicalAssets === 'function' ? readPhysicalAssets(g) : {}, printed = parts.filter(p => assets[p] === 'printed').length;
    const scans = Object.keys(g.scans || {}).length, img = frontThumb(g);
    return `<button type="button" class="sc-row" data-viewer="${esc(g.id)}"><span class="sc-row-img">${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : ''}</span><span class="sc-row-title"><b>${esc(g.title)}</b><small>${esc(g.platform)} · ${esc(CASE_TYPES.find(c => c[0] === caseTypeOf(g))?.[1] || '')}${g.edition ? ` · ${esc(g.edition)}` : ''}</small></span><span class="sc-row-meta">${(g.tags || []).map(t => `<i>#${esc(t)}</i>`).join(' ')}</span><span class="sc-row-meta">${scans}/6 escaneos</span><span class="sc-row-meta">${printed} piezas impresas</span></button>`;
  }).join('');
  return `<div class="sc-list">${rows}</div>`;
}
// ---------- Estantería realista ----------
// Banda de marca de cada consola en la parte alta del lomo, como en las cajas reales.
const SPINE_BRANDS = {
  'Xbox 360': { band: '#5fbf2a', text: 'XBOX 360', fg: '#ffffff' }, 'Xbox': { band: '#1e6b2a', text: 'XBOX', fg: '#d6f5c0' },
  'PS2': { band: '#101418', text: 'PS2', fg: '#ffffff' }, 'PS3': { band: '#0d0d0d', text: 'PS3', fg: '#ffffff' }, 'PS4': { band: '#0b3d91', text: 'PS4', fg: '#ffffff' }, 'PS1': { band: '#111111', text: 'PlayStation', fg: '#ffffff' },
  'Nintendo Wii': { band: '#f4f4f4', text: 'Wii', fg: '#8a9299' }, 'Nintendo Wii U': { band: '#0aa5d8', text: 'Wii U', fg: '#ffffff' }, 'GameCube': { band: '#3f2f7a', text: 'GAMECUBE', fg: '#ffffff' },
  'PS Vita': { band: '#1b1b1b', text: 'PS VITA', fg: '#ffffff' }, 'Game Boy Advance': { band: '#3b2e8f', text: 'GBA', fg: '#ffffff' },
};
// Carátula completa de Aurora (contraportada | lomo | portada): el lomo real está entre el 47,4 % y el 52,6 % del ancho.
const AURORA_SPINE = { from: 0.4744, to: 0.5256 };
const auroraWrap = g => g.auroraAssets?.cover?.url || '';
// Carátula completa de la caja: Aurora (Xbox 360) o GameTDB (Wii, misma proporción de caja DVD).
const fullWrap = g => auroraWrap(g) || g.wiiArt?.full || '';
const PX_PER_MM = 1.55;

// Lomo de una caja: escaneo > imagen del estudio > lomo real recortado de la carátula de Aurora > lomo generado con el arte.
function spineFace(g, wpx, hpx) {
  const scan = spineImage(g);
  if (scan) return `<img class="sc-spine-img" src="${esc(scan)}" alt="" loading="lazy">`;
  // Lomo ligero ya recortado en el servidor (unos 20 KB en lugar de la carátula completa de ~570 KB).
  if (g.auroraAssets?.spine) return `<img class="sc-spine-img" src="${esc(g.auroraAssets.spine)}" alt="" loading="lazy" decoding="async">`;
  // Wii: lomo real recortado de la carátula de GameTDB, solo si ya está descargada (se baja al abrir el juego en el visor).
  if (g.wiiArt?.spine) return `<img class="sc-spine-img" src="${esc(g.wiiArt.spine)}" alt="" loading="lazy" decoding="async">`;
  const wrap = auroraWrap(g);
  if (wrap) {
    const full = wpx / (AURORA_SPINE.to - AURORA_SPINE.from);
    return `<span class="sc-spine-wrap" style="background-image:url('${esc(wrap)}');background-size:${full.toFixed(1)}px ${hpx}px;background-position:-${(full * AURORA_SPINE.from).toFixed(1)}px 0"></span>`;
  }
  const brand = SPINE_BRANDS[g.platform], art = frontThumb(g), bandH = brand ? Math.round(hpx * 0.13) : 0;
  const title = g.printDesign?.spineText || g.title;
  return `${art ? `<span class="sc-spine-blur" style="background-image:url('${esc(art)}')"></span>` : `<span class="sc-spine-blur" style="background:${esc(g.printDesign?.spineBg || caseColorOf(g))}"></span>`}
    ${brand ? `<span class="sc-spine-band" style="height:${bandH}px;background:${brand.band};color:${brand.fg}"><b>${esc(brand.text)}</b></span>` : ''}
    <span class="sc-spine-title" style="top:${bandH + 6}px;font-size:${Math.max(9, Math.min(wpx * 0.5, 14))}px">${esc(title)}</span>`;
}
function shelfItem(g, mode) {
  const { w, h, d } = caseDims(g), type = caseTypeOf(g), color = caseColorOf(g), front = frontThumb(g);
  // Los cartuchos sueltos se muestran de frente aunque se pida ver lomos, como en una estantería real.
  if (mode === 'covers' || type === 'cartucho') {
    const k = type === 'cartucho' ? 0.95 : 0.72, wpx = Math.round(w * PX_PER_MM * k), hpx = Math.round(h * PX_PER_MM * k);
    return { width: wpx, html: `<button type="button" class="sc-face ${type === 'cartucho' ? 'sc-cart' : ''}" data-viewer="${esc(g.id)}" title="${esc(g.title)} · ${esc(g.platform)}${g.igdb?.critics?.score != null ? ` · crítica ${g.igdb.critics.score}/100` : ''}${playMinutes(g) ? ` · ${formatPlaytime(playMinutes(g))} jugadas` : ''}" style="width:${wpx}px;height:${hpx}px;--case:${esc(color)}">${front ? `<img src="${esc(front)}" alt="" loading="lazy">` : `<span class="sc-noimg" style="background:${esc(color)};color:${contrastText(color)}">${esc(g.title)}</span>`}<i class="sc-gloss"></i></button>` };
  }
  const wpx = Math.max(18, Math.round(d * PX_PER_MM)), hpx = Math.round(h * PX_PER_MM);
  return { width: wpx, html: `<button type="button" class="sc-spine3d" data-viewer="${esc(g.id)}" title="${esc(g.title)} · ${esc(g.platform)}${g.igdb?.critics?.score != null ? ` · crítica ${g.igdb.critics.score}/100` : ''}${playMinutes(g) ? ` · ${formatPlaytime(playMinutes(g))} jugadas` : ''}" style="width:${wpx}px;height:${hpx}px;--case:${esc(color)}">${spineFace(g, wpx, hpx)}<i class="sc-gloss"></i></button>` };
}
// Reparte las cajas en baldas que llenan el ancho disponible; cada balda es un estante de madera.
function shelfHtml(list) {
  const avail = Math.max(320, ($('#showcase-body')?.clientWidth || 900) - 56);
  const groups = new Map(); for (const g of list) { const k = showcase.sort === 'platform' || !showcase.platform ? g.platform : ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(g); }
  return `<div class="sc-cabinet">${[...groups.entries()].map(([platform, items]) => {
    const rows = []; let row = [], used = 0;
    for (const g of items) { const it = shelfItem(g, showcase.faces); if (row.length && used + it.width + 2 > avail) { rows.push(row); row = []; used = 0; } row.push(it); used += it.width + 2; }
    if (row.length) rows.push(row);
    return `${platform ? `<div class="sc-plaque"><span>${esc(platform)}</span><small>${items.length}</small></div>` : ''}${rows.map(r => `<div class="sc-bay"><div class="sc-bay-items">${r.map(i => i.html).join('')}</div><div class="sc-plank"></div></div>`).join('')}`;
  }).join('')}</div>`;
}

document.addEventListener('click', e => {
  // Entrar por el menú "Vitrina" muestra todas las consolas; las consolas del lateral usan openPlatformShelf.
  if (e.target.closest('.nav-item[data-view="showcase"]')) { Object.assign(showcase, { platform: '', sort: showcase.sort === 'random' ? 'title' : showcase.sort, digital: false }); }
  const sc = e.target.closest('[data-sc]');
  if (sc) { const k = sc.dataset.sc; showcase[k] = k === 'size' ? Number(sc.dataset.value) : sc.dataset.value; renderShowcase(); return; }
  const v = e.target.closest('[data-viewer]');
  if (v) openViewer(v.dataset.viewer);
});
let scSearchTimer = 0;
document.addEventListener('input', e => {
  if (!e.target.matches('[data-sc-search]')) return;
  showcase.query = e.target.value; clearTimeout(scSearchTimer);
  scSearchTimer = setTimeout(() => { const pos = e.target.selectionStart; renderShowcase(); const s = $('[data-sc-search]'); if (s) { s.focus(); s.setSelectionRange(pos, pos); } }, 200);
});
document.addEventListener('change', e => {
  const s = e.target.closest('[data-sc-select]'); if (s) { showcase[s.dataset.scSelect] = s.value; if (s.value === 'random') showcaseRandom.clear(); renderShowcase(); return; }
  if (e.target.matches('[data-sc-digital]')) { showcase.digital = e.target.checked; renderShowcase(); }
});

// ---------- Visor 3D (canvas): la caja gira sobre su eje vertical con perspectiva ----------
const viewer = { game: null, angle: -0.5, zoom: 1, spin: false, tex: {}, dims: null, raf: 0, drag: null, recording: false, open: 0, openTarget: 0, canOpen: false };
let viewerLoadId = 0;

async function loadTexture(url) {
  if (!url) return null;
  try { const img = new Image(); img.crossOrigin = 'anonymous'; img.src = proxied(url); await img.decode(); return img; } catch { return null; }
}
// Lomo generado cuando no hay escaneo ni imagen: color de la caja y título en vertical.
function generatedSpine(g, dims) {
  const c = document.createElement('canvas'), H = 900, W = Math.max(40, Math.round(H * dims.d / dims.h));
  c.width = W; c.height = H; const ctx = c.getContext('2d');
  const bg = g.printDesign?.spineBg || caseColorOf(g); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(Math.PI / 2);
  ctx.fillStyle = g.printDesign?.spineColor || contrastText(bg); ctx.font = `800 ${Math.round(W * 0.42)}px Manrope, Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(g.printDesign?.spineText || g.title, 0, 0, H * 0.9); ctx.restore();
  return c;
}
async function openViewer(id) {
  const g = games.find(x => x.id === id); if (!g) return;
  const loadId = ++viewerLoadId;
  const canOpen = ['dvd', 'bluray', 'steelbook', 'slipcover'].includes(caseTypeOf(g));
  Object.assign(viewer, { game: g, angle: -0.5, zoom: 1, spin: false, dims: caseDims(g), tex: {}, open: 0, openTarget: 0, canOpen });
  const ob = $('[data-viewer-open]'); if (ob) { ob.hidden = !canOpen; ob.textContent = 'Abrir caja'; }
  $('#viewer-title').textContent = g.title;
  $('#viewer-kicker').textContent = `${g.platform} · ${CASE_TYPES.find(c => c[0] === caseTypeOf(g))?.[1] || ''}`;
  $('#viewer-hint').textContent = 'Cargando imágenes…';
  $('#viewer-dialog').showModal();
  let [front, back, spine] = await Promise.all([loadTexture(frontImage(g)), loadTexture(backImage(g)), loadTexture(spineImage(g))]);
  if (loadId !== viewerLoadId || viewer.game !== g) return;
  // Xbox 360 (Aurora) y Wii (GameTDB): la carátula completa trae contraportada, lomo y portada; se recortan para la caja 3D.
  // Los escaneos de tu copia siguen teniendo prioridad.
  const wrap = fullWrap(g) && await loadTexture(fullWrap(g));
  if (loadId !== viewerLoadId || viewer.game !== g) return;
  if (wrap) {
    const part = (a, b) => { const c = document.createElement('canvas'), W = wrap.naturalWidth, H = wrap.naturalHeight, x0 = Math.round(W * a), x1 = Math.round(W * b); c.width = x1 - x0; c.height = H; c.getContext('2d').drawImage(wrap, x0, 0, x1 - x0, H, 0, 0, x1 - x0, H); return c; };
    if (!scanUrl(g, 'front')) front = part(AURORA_SPINE.to, 1);
    if (!back) back = part(0, AURORA_SPINE.from);
    if (!spine) spine = part(AURORA_SPINE.from, AURORA_SPINE.to);
  }
  viewer.tex = { front, back, spine: spine || generatedSpine(g, viewer.dims) };
  if (canOpen) withInteriorArt(g).then(gi => loadId === viewerLoadId && viewer.game === g ? buildInnerTextures(gi, front, back) : null).then(inner => { if (inner && loadId === viewerLoadId && viewer.game === g) Object.assign(viewer.tex, inner); });
  $('#viewer-hint').textContent = `Arrastra para girar. Rueda del ratón o botones para acercar.${front ? '' : ' Esta copia aún no tiene portada.'}${back ? '' : ' Sin contraportada: escanéala o diséñala en el estudio.'}`;
  cancelAnimationFrame(viewer.raf); loopViewer();
}
// ---------- Interior de la caja: cara interior tras el plástico, disco y manual ----------
// Cara interior: una imagen del mismo juego distinta de la portada. El diseño del estudio > escaneo del interior >
// fondo de Aurora > arte de IGDB > captura de IGDB; si no hay ninguna, la contraportada (y la portada como último recurso).
function interiorSource(g) { return g.printDesign?.interior?.src || scanUrl(g, 'interior') || g.auroraAssets?.background?.[0]?.url || g.igdb?.artworks?.[0] || g.igdb?.screenshots?.[0] || ''; }
// Si el juego aún no tiene arte de IGDB (p. ej. los importados de Wii), lo busca una vez por sesión como hace la ficha.
const interiorTried = new Set();
async function withInteriorArt(g) {
  if (interiorSource(g) || g.igdb || interiorTried.has(g.id) || typeof api !== 'function') return g;
  interiorTried.add(g.id);
  try {
    const r = await api(`/api/games/${encodeURIComponent(g.id)}/enrich`, { method: 'POST', body: '{}' });
    const i = games.findIndex(x => x.id === g.id);
    if (r?.igdb) { const updated = { ...g, igdb: r.igdb, igdbId: r.igdbId ?? g.igdbId }; if (i >= 0) games[i] = { ...games[i], igdb: r.igdb, igdbId: updated.igdbId }; return updated; }
  } catch {}
  return g;
}
function discSource(g) { return scanUrl(g, 'media') || g.printDesign?.disc?.src || g.wiiArt?.disc || ''; }
function manualSource(g) { return scanUrl(g, 'manual') || (g.printDesign?.template === 'manualCover' ? g.printDesign?.front?.src : '') || ''; }
function drawCover(ctx, img, x, y, w, h) { const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, s = Math.max(w / iw, h / ih); ctx.drawImage(img, x + (w - iw * s) / 2, y + (h - ih * s) / 2, iw * s, ih * s); }
async function buildInnerTextures(g, front, back) {
  const { w, h } = viewer.dims, TW = 520, TH = Math.round(TW * h / w), color = caseColorOf(g);
  const [interior, disc, manual] = await Promise.all([loadTexture(interiorSource(g)), loadTexture(discSource(g)), loadTexture(manualSource(g))]);
  // Imagen interior a lo ancho de las dos caras (izquierda = dentro de la portada, derecha = bajo la bandeja).
  const full = document.createElement('canvas'); full.width = TW * 2; full.height = TH; const fc = full.getContext('2d');
  fc.fillStyle = '#ddd'; fc.fillRect(0, 0, TW * 2, TH);
  // Sin imagen propia para el interior: la contraportada ya recortada del visor y, si tampoco hay, la portada
  // (nunca la miniatura 3D de Wii, que trae su propio lomo y se veía estirada y borrosa).
  const inner = interior || back || front || await loadTexture(frontImage(g));
  if (inner) drawCover(fc, inner, 0, 0, TW * 2, TH);
  // Plástico teñido del color de la caja (p. ej. verde transparente de Xbox 360).
  fc.globalCompositeOperation = 'multiply'; fc.globalAlpha = 0.5; fc.fillStyle = color; fc.fillRect(0, 0, TW * 2, TH);
  fc.globalCompositeOperation = 'source-over'; fc.globalAlpha = 1;
  const half = x0 => { const c = document.createElement('canvas'); c.width = TW; c.height = TH; c.getContext('2d').drawImage(full, x0, 0, TW, TH, 0, 0, TW, TH); return c; };
  const left = half(0), tray = half(TW), lc = left.getContext('2d'), tc = tray.getContext('2d');
  // Manual bajo las pestañas, junto a la bisagra (lado derecho de la cara interior).
  if (manual) {
    const mx = TW * 0.08, my = TH * 0.06, mw = TW * 0.82, mh = TH * 0.88;
    lc.save(); lc.shadowColor = 'rgba(0,0,0,.55)'; lc.shadowBlur = 18; lc.shadowOffsetX = 6; lc.fillStyle = '#fff'; lc.fillRect(mx, my, mw, mh); lc.restore();
    lc.save(); lc.beginPath(); lc.rect(mx, my, mw, mh); lc.clip(); drawCover(lc, manual, mx, my, mw, mh); lc.restore();
    for (const cy of [TH * 0.1, TH * 0.86]) { lc.fillStyle = shade(color, -25); lc.globalAlpha = 0.85; lc.beginPath(); lc.roundRect(TW * 0.82, cy, TW * 0.12, TH * 0.05, 6); lc.fill(); lc.globalAlpha = 1; }
  }
  // Disco en su soporte: tu escaneo o el diseño del estudio; si no hay, uno simulado con la portada.
  const R = TW * 0.42, cx = TW * 0.52, cy = TH / 2, simulated = !disc;
  tc.save(); tc.shadowColor = 'rgba(0,0,0,.6)'; tc.shadowBlur = 22; tc.beginPath(); tc.arc(cx, cy, R, 0, Math.PI * 2); tc.fillStyle = '#cfd3d6'; tc.fill(); tc.restore();
  const art = disc || front;
  if (art) { tc.save(); tc.beginPath(); tc.arc(cx, cy, R * 0.98, 0, Math.PI * 2); tc.clip(); drawCover(tc, art, cx - R, cy - R, R * 2, R * 2); tc.restore(); }
  const sheen = tc.createLinearGradient(cx - R, cy - R, cx + R, cy + R); sheen.addColorStop(0, 'rgba(255,255,255,.28)'); sheen.addColorStop(0.5, 'rgba(255,255,255,0)'); sheen.addColorStop(1, 'rgba(255,255,255,.18)');
  tc.fillStyle = sheen; tc.beginPath(); tc.arc(cx, cy, R, 0, Math.PI * 2); tc.fill();
  tc.beginPath(); tc.arc(cx, cy, R * 0.32, 0, Math.PI * 2); tc.fillStyle = 'rgba(210,215,220,.85)'; tc.fill();
  tc.beginPath(); tc.arc(cx, cy, R * 0.17, 0, Math.PI * 2); tc.fillStyle = shade(color, -40); tc.fill();
  tc.lineWidth = 3; tc.strokeStyle = 'rgba(255,255,255,.5)'; tc.beginPath(); tc.arc(cx, cy, R * 0.32, 0, Math.PI * 2); tc.stroke();
  if (simulated) { tc.fillStyle = 'rgba(0,0,0,.65)'; tc.fillRect(cx - 70, cy + R * 0.48, 140, 26); tc.fillStyle = '#fff'; tc.font = '700 16px Manrope, Arial, sans-serif'; tc.textAlign = 'center'; tc.fillText('DISCO SIMULADO', cx, cy + R * 0.48 + 18); }
  return { innerLeft: left, tray, simulatedDisc: simulated, gameTdbDisc: Boolean(disc) && discSource(g) === g.wiiArt?.disc, hasManual: Boolean(manual) };
}
function sizeViewerCanvas(cv, w, h) { const dpr = window.devicePixelRatio || 1; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = `${w}px`; cv.style.height = `${h}px`; return dpr; }
function drawViewer(ctx, W, H, angle, zoom, withCaption, open = viewer.open) {
  const g = viewer.game, { w, h, d } = viewer.dims, color = caseColorOf(g), opening = open > 0.002 && viewer.tex.tray;
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H); bgGrad.addColorStop(0, '#16242d'); bgGrad.addColorStop(1, '#0a1117');
  ctx.fillStyle = bgGrad; ctx.fillRect(0, 0, W, H);
  const span = opening ? w * (1 + open) + d : Math.hypot(w, d), ox = opening ? (w / 2) * open : 0;
  const unit = Math.min(W / (span * 1.25), H * 0.78 / h) * zoom, F = Math.max(w, h) * 3.2, cx = W / 2, cy = H / 2 - (withCaption ? H * 0.04 : 0);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const project = (x0, z) => { const x = x0 + ox, xr = x * cos + z * sin, zr = -x * sin + z * cos, s = F / (F - zr); return { x: cx + xr * s * unit, s, zr }; };
  // Sombra en el suelo
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(cx, cy + h * unit / 2 + 10, span * unit * 0.5, 10, 0, 0, Math.PI * 2); ctx.fill();
  // Caras verticales: [x0,z0]→[x1,z1] en el sentido en que se lee la textura desde fuera.
  // Al abrir, la portada gira sobre la bisagra del lomo (esquina -w/2, +d/2) y deja ver la bandeja con el disco.
  const phi = open * Math.PI * 0.94, hx = -w / 2, hz = d / 2, ex = hx + w * Math.cos(phi), ez = hz + w * Math.sin(phi);
  const faces = opening ? [
    { a: [-w / 2, d / 2 - 0.4], b: [w / 2, d / 2 - 0.4], n: [0, 1], tex: viewer.tex.tray, fill: color },
    { a: [hx, hz], b: [ex, ez], n: [-Math.sin(phi), Math.cos(phi)], tex: viewer.tex.front, fill: color },
    { a: [ex, ez], b: [hx, hz], n: [Math.sin(phi), -Math.cos(phi)], tex: viewer.tex.innerLeft, fill: color },
  ] : [
    { a: [-w / 2, d / 2], b: [w / 2, d / 2], n: [0, 1], tex: viewer.tex.front, fill: color },
    { a: [w / 2, -d / 2], b: [-w / 2, -d / 2], n: [0, -1], tex: viewer.tex.back, fill: color },
    { a: [-w / 2, -d / 2], b: [-w / 2, d / 2], n: [-1, 0], tex: viewer.tex.spine, fill: color },
    { a: [w / 2, d / 2], b: [w / 2, -d / 2], n: [1, 0], tex: null, fill: color, edge: true },
  ];
  if (opening) faces.push({ a: [w / 2, -d / 2], b: [-w / 2, -d / 2], n: [0, -1], tex: viewer.tex.back, fill: color }, { a: [-w / 2, -d / 2], b: [-w / 2, d / 2], n: [-1, 0], tex: viewer.tex.spine, fill: color }, { a: [w / 2, d / 2], b: [w / 2, -d / 2], n: [1, 0], tex: null, fill: color, edge: true });
  const visible = faces.map(f => ({ ...f, nz: -f.n[0] * sin + f.n[1] * cos, depth: (project(...f.a).zr + project(...f.b).zr) / 2 })).filter(f => f.nz > 0.001).sort((a, b) => a.depth - b.depth);
  for (const f of visible) {
    const N = 70;
    for (let i = 0; i < N; i++) {
      const t0 = i / N, t1 = (i + 1) / N;
      const p0 = project(f.a[0] + (f.b[0] - f.a[0]) * t0, f.a[1] + (f.b[1] - f.a[1]) * t0), p1 = project(f.a[0] + (f.b[0] - f.a[0]) * t1, f.a[1] + (f.b[1] - f.a[1]) * t1);
      const hh = h * unit * (p0.s + p1.s) / 2, x0 = Math.min(p0.x, p1.x), dw = Math.abs(p1.x - p0.x) + 0.6;
      if (f.tex) { const tw = f.tex.naturalWidth || f.tex.width, th = f.tex.naturalHeight || f.tex.height; ctx.drawImage(f.tex, tw * t0, 0, Math.max(1, tw / N), th, x0, cy - hh / 2, dw, hh); }
      else { ctx.fillStyle = f.edge ? shade(f.fill, -30) : f.fill; ctx.fillRect(x0, cy - hh / 2, dw, hh); }
    }
    // Plástico: brillo y borde del color de la caja
    const pa = project(...f.a), pb = project(...f.b), l = Math.min(pa.x, pb.x), r = Math.max(pa.x, pb.x);
    const light = ctx.createLinearGradient(l, 0, r, 0); light.addColorStop(0, 'rgba(255,255,255,.10)'); light.addColorStop(0.5, 'rgba(255,255,255,0)'); light.addColorStop(1, `rgba(0,0,0,${(0.35 * (1 - f.nz)).toFixed(2)})`);
    ctx.fillStyle = light; ctx.beginPath(); ctx.moveTo(pa.x, cy - h * unit * pa.s / 2); ctx.lineTo(pb.x, cy - h * unit * pb.s / 2); ctx.lineTo(pb.x, cy + h * unit * pb.s / 2); ctx.lineTo(pa.x, cy + h * unit * pa.s / 2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = color; ctx.globalAlpha = 0.85; ctx.lineWidth = Math.max(2, 3 * unit); ctx.stroke(); ctx.globalAlpha = 1;
  }
  if (withCaption) {
    ctx.fillStyle = '#efeee8'; ctx.font = `700 ${Math.round(H * 0.045)}px Manrope, Arial, sans-serif`; ctx.textAlign = 'center';
    ctx.fillText(g.title, W / 2, H - H * 0.07, W * 0.9);
    ctx.fillStyle = '#74d9f5'; ctx.font = `600 ${Math.round(H * 0.028)}px Manrope, Arial, sans-serif`; ctx.fillText(`${g.platform} · SNES Manager`, W / 2, H - H * 0.03);
  }
}
function shade(hex, amt) { const n = parseInt(hex.slice(1), 16), c = v => Math.max(0, Math.min(255, v + amt)); return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`; }
function loopViewer() {
  if (!$('#viewer-dialog').open || !viewer.game) return;
  if (!viewer.recording) {
    const cv = $('#viewer-canvas'), stage = cv.parentElement, W = stage.clientWidth || 800, H = Math.min(window.innerHeight * 0.68, W * 0.7);
    const dpr = window.devicePixelRatio || 1; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) sizeViewerCanvas(cv, W, H);
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (viewer.spin) viewer.angle += 0.012;
    viewer.open += (viewer.openTarget - viewer.open) * 0.07; if (Math.abs(viewer.openTarget - viewer.open) < 0.001) viewer.open = viewer.openTarget;
    drawViewer(ctx, W, H, viewer.angle, viewer.zoom, false);
  }
  viewer.raf = requestAnimationFrame(loopViewer);
}
// Graba una vuelta completa (6 s) en vídeo, con título, para compartir.
async function recordViewer() {
  if (viewer.recording) return;
  const W = 1080, H = 1080, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  let stream; try { stream = cv.captureStream(30); } catch { toast('Este navegador no permite grabar la animación.'); return; }
  const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => window.MediaRecorder?.isTypeSupported?.(t));
  if (!type) { toast('Este navegador no puede grabar vídeo.'); return; }
  const chunks = [], rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 });
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const done = new Promise(r => { rec.onstop = r; });
  viewer.recording = true; const btn = $('[data-viewer-record]'); btn.disabled = true; btn.textContent = 'Grabando…';
  try {
    // Con la caja abierta, el video da una vuelta cerrada, se abre de frente y se queda mostrando el interior.
    const withOpen = viewer.openTarget === 1 && viewer.tex.tray, duration = withOpen ? 9000 : 6000, a0 = viewer.angle, ease = t => t * t * (3 - 2 * t);
    rec.start(); const start = performance.now();
    await new Promise(resolve => { const step = now => { const t = Math.min(1, (now - start) / duration);
      if (!withOpen) drawViewer(ctx, W, H, a0 + t * Math.PI * 2, 1, true, 0);
      else if (t < 0.5) drawViewer(ctx, W, H, a0 + (t / 0.5) * Math.PI * 2, 1, true, 0);
      else { const k = ease(Math.min(1, (t - 0.5) / 0.3)); drawViewer(ctx, W, H, a0 + (-0.2 - a0) * k, 1, true, k); }
      if (t < 1) requestAnimationFrame(step); else resolve(); }; requestAnimationFrame(step); });
    rec.stop(); await done;
    const ext = type.includes('mp4') ? 'mp4' : 'webm', blob = new Blob(chunks, { type: type.split(';')[0] });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${viewer.game.title.replace(/[^\w\- ]+/g, '').trim() || 'caja'} 3D.${ext}`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast(`Animación descargada (${ext.toUpperCase()}).`);
  } catch (err) { toast(`No se pudo grabar: ${err.message}`); }
  finally { viewer.recording = false; btn.disabled = false; btn.textContent = 'Grabar animación'; }
}
const vc = $('#viewer-canvas');
vc.addEventListener('pointerdown', e => { viewer.drag = { x: e.clientX, a: viewer.angle }; viewer.spin = false; vc.setPointerCapture(e.pointerId); });
vc.addEventListener('pointermove', e => { if (viewer.drag) viewer.angle = viewer.drag.a + (e.clientX - viewer.drag.x) * 0.01; });
vc.addEventListener('pointerup', () => { viewer.drag = null; });
vc.addEventListener('wheel', e => { e.preventDefault(); viewer.zoom = Math.max(0.5, Math.min(2.5, viewer.zoom * (e.deltaY < 0 ? 1.1 : 0.9))); }, { passive: false });
$('#viewer-dialog').addEventListener('click', e => {
  if (e.target === $('#viewer-dialog') || e.target.closest('[data-viewer-close]')) { $('#viewer-dialog').close(); return; }
  const z = e.target.closest('[data-viewer-zoom]'); if (z) viewer.zoom = Math.max(0.5, Math.min(2.5, viewer.zoom * (z.dataset.viewerZoom === '1' ? 1.15 : 0.87)));
  if (e.target.closest('[data-viewer-spin]')) viewer.spin = !viewer.spin;
  const ob = e.target.closest('[data-viewer-open]');
  if (ob && viewer.canOpen) { viewer.openTarget = viewer.openTarget ? 0 : 1; ob.textContent = viewer.openTarget ? 'Cerrar caja' : 'Abrir caja'; if (viewer.openTarget) { viewer.spin = false; viewer.angle = -0.2; const t = viewer.tex; $('#viewer-hint').textContent = `Caja abierta: cara interior tras el plástico${t.hasManual ? ', manual' : ' (sin manual escaneado)'} y ${t.simulatedDisc ? 'disco simulado con la portada (escanea tu disco o diséñalo en el estudio)' : t.gameTdbDisc ? 'disco de GameTDB' : 'tu disco'}.`; } }
  if (e.target.closest('[data-viewer-record]')) recordViewer();
  if (e.target.closest('[data-viewer-details]') && viewer.game) { const id = viewer.game.id; $('#viewer-dialog').close(); showGameDetails(id); }
});
// Teclado en el visor: flechas giran, espacio abre o cierra la caja, + y − acercan.
$('#viewer-dialog').addEventListener('keydown', e => {
  if (!viewer.game || e.target.matches('input,textarea')) return;
  if (e.key === 'ArrowLeft') { viewer.angle -= 0.15; viewer.spin = false; e.preventDefault(); }
  else if (e.key === 'ArrowRight') { viewer.angle += 0.15; viewer.spin = false; e.preventDefault(); }
  else if (e.key === ' ') { $('[data-viewer-open]')?.click(); e.preventDefault(); }
  else if (e.key === '+' || e.key === '=') viewer.zoom = Math.min(2.5, viewer.zoom * 1.1);
  else if (e.key === '-') viewer.zoom = Math.max(0.5, viewer.zoom * 0.9);
});
$('#viewer-dialog').addEventListener('close', () => { viewerLoadId++; cancelAnimationFrame(viewer.raf); viewer.game = null; });
// Las baldas dependen del ancho de la ventana: se recalculan al cambiar de tamaño.
let shelfResizeTimer = 0;
window.addEventListener('resize', () => { clearTimeout(shelfResizeTimer); shelfResizeTimer = setTimeout(() => { if (activeView === 'showcase' && showcase.mode === 'shelf') renderShowcase(); }, 200); });
