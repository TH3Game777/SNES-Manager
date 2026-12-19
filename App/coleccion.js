// Colección física: tipo de caja, etiquetas personales y escaneos de cada copia.
// Dos estados de imagen por juego:
//   1. Originales para imprimir → carpeta "originales/" (y "caja/" antigua), IGDB y Aurora. Los usa el estudio.
//   2. Escaneos de tu copia ya impresa → carpeta "escaneos/". Los usa la biblioteca para mostrar tu copia real.
// Usa globales de app.js (games, api, esc, $, toast, patchGame, showGameDetails) y de studio.js (STUDIO_TEMPLATES).

const CASE_TYPES = [['dvd', 'Caja DVD'], ['bluray', 'Caja Blu-ray'], ['carton', 'Caja de cartón'], ['steelbook', 'Steelbook'], ['slipcover', 'Con funda (slipcover)'], ['cartucho', 'Cartucho suelto'], ['otro', 'Otro']];
const SCAN_SIDES = [['front', 'Portada'], ['spine', 'Lomo'], ['back', 'Contraportada'], ['interior', 'Interior'], ['media', 'Disco / cartucho'], ['manual', 'Manual']];
const SUGGESTED_TAGS = ['Por reimprimir', 'Favoritos', 'Prestado', 'Por escanear', 'Completo'];
const DEFAULT_CASE_COLORS = { 'Xbox 360': '#3fae49', 'Xbox': '#1f3d24', 'PS3': '#1d1d1d', 'PS4': '#1d1d1d', 'PS2': '#1d1d1d', 'Nintendo Wii': '#f2f2f2', 'Nintendo Wii U': '#1f8fd1', 'GameCube': '#1d1d1d' };
let templateSizes = {}; // medidas guardadas por plantilla (Datos/settings.json)
let appSettings = {};   // ajustes completos: calibración de impresora y hoja combinada

const materialUrl = (game, rel) => `/api/games/${encodeURIComponent(game.id)}/material-file?path=${encodeURIComponent(rel)}`;
const scanUrl = (game, side) => (game?.scans?.[side]?.file ? `${materialUrl(game, game.scans[side].file)}&v=${encodeURIComponent(game.scans[side].updatedAt || '')}` : '');
function defaultCaseType(platform) {
  if (['PS3', 'PS4', 'Nintendo Wii U'].includes(platform)) return 'bluray';
  if (['Family', 'NES', 'SNES', 'Nintendo 64', 'Game Boy Advance'].includes(platform)) return 'cartucho';
  return 'dvd';
}
const caseTypeOf = game => game.caseType || defaultCaseType(game.platform);
const caseColorOf = game => game.caseColor || DEFAULT_CASE_COLORS[game.platform] || '#1d1d1d';
function allTags() { return [...new Set([...SUGGESTED_TAGS, ...games.flatMap(g => g.tags || [])])].sort((a, b) => a.localeCompare(b, 'es')); }

async function loadSettings() { try { appSettings = await api('/api/settings'); templateSizes = appSettings.templateSizes || {}; } catch { appSettings = {}; templateSizes = {}; } }
loadSettings();

// ---------- Panel "Tu copia física" en la ficha ----------
function copyPanel(game) {
  ensureTagDatalist();
  const type = caseTypeOf(game), tags = game.tags || [];
  const sides = SCAN_SIDES.map(([side, label]) => {
    const url = scanUrl(game, side), s = game.scans?.[side];
    return `<div class="scan-cell">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener" class="scan-thumb"><img src="${esc(url)}" alt="${esc(label)}" loading="lazy"></a>` : '<span class="scan-thumb scan-empty">Sin escaneo</span>'}
      <b>${esc(label)}</b>
      <label class="scan-button">${url ? 'Nueva foto' : 'Escanear'}<input type="file" accept="image/*" capture="environment" data-scan-file="${esc(game.id)}" data-side="${side}" hidden></label>
      ${s?.source ? `<button type="button" class="scan-button" data-scan-recrop="${esc(game.id)}" data-side="${side}">Recortar de nuevo</button>` : ''}</div>`;
  }).join('');
  return `<section class="copy-panel"><div class="physical-assets-head"><div><span class="preview-kicker">${esc(game.platform)} · ${esc(game.format)}${game.edition ? ` · ${esc(game.edition)}` : ''}</span><h3>Tu copia física</h3></div></div>
    <div class="copy-row"><span class="stat-label">TIPO DE CAJA</span><div class="quick-chips">${CASE_TYPES.map(([k, l]) => `<button type="button" class="quick-chip ${type === k ? 'active' : ''}" data-case-type="${k}" data-copy-id="${esc(game.id)}">${esc(l)}</button>`).join('')}</div>
      <label class="copy-color">Color de la caja <input type="color" value="${esc(caseColorOf(game))}" data-case-color="${esc(game.id)}"></label></div>
    <div class="copy-row"><span class="stat-label">ETIQUETAS</span><div class="quick-chips">${tags.map(t => `<button type="button" class="quick-chip active" data-tag-remove="${esc(t)}" data-copy-id="${esc(game.id)}" title="Quitar">${esc(t)} ×</button>`).join('')}
      <input class="tag-input" list="tag-suggestions" placeholder="Añadir etiqueta…" maxlength="30" data-tag-add="${esc(game.id)}"></div></div>
    <div class="copy-row"><span class="stat-label">ESCANEOS DE TU COPIA IMPRESA</span><p class="physical-assets-note">Fotografía cada lado de la caja ya impresa; la app endereza y recorta la foto. Estas imágenes se muestran en tu biblioteca. Las imágenes para imprimir van aparte, en el estudio.</p><div class="scan-grid">${sides}</div></div>
  </section>`;
}
function refreshDetail(id) { if ($('#detail-dialog').open) { $('#detail-dialog').close(); showGameDetails(id); } }
function ensureTagDatalist() {
  let dl = $('#tag-suggestions'); if (!dl) { dl = document.createElement('datalist'); dl.id = 'tag-suggestions'; document.body.appendChild(dl); }
  dl.innerHTML = allTags().map(t => `<option value="${esc(t)}">`).join('');
}

document.addEventListener('click', async e => {
  const ct = e.target.closest('[data-case-type]');
  if (ct) { try { await patchGame(ct.dataset.copyId, { caseType: ct.dataset.caseType }); refreshDetail(ct.dataset.copyId); } catch (err) { toast(err.message); } return; }
  const tr = e.target.closest('[data-tag-remove]');
  if (tr) { const g = games.find(x => x.id === tr.dataset.copyId); if (!g) return; try { await patchGame(g.id, { tags: (g.tags || []).filter(t => t !== tr.dataset.tagRemove) }); refreshDetail(g.id); } catch (err) { toast(err.message); } return; }
  const rc = e.target.closest('[data-scan-recrop]');
  if (rc) { const g = games.find(x => x.id === rc.dataset.scanRecrop); const s = g?.scans?.[rc.dataset.side]; if (g && s?.source) openScanEditor(g, rc.dataset.side, { url: materialUrl(g, s.source), source: s.source, corners: s.corners }); return; }
});
document.addEventListener('change', async e => {
  const cc = e.target.closest('[data-case-color]');
  if (cc) { try { await patchGame(cc.dataset.caseColor, { caseColor: cc.value }); toast('Color de la caja guardado.'); } catch (err) { toast(err.message); } return; }
  const ta = e.target.closest('[data-tag-add]');
  if (ta) { const g = games.find(x => x.id === ta.dataset.tagAdd), tag = ta.value.trim(); if (!g || !tag) return; try { await patchGame(g.id, { tags: [...(g.tags || []), tag] }); refreshDetail(g.id); } catch (err) { toast(err.message); } return; }
  const sf = e.target.closest('[data-scan-file]');
  if (sf && sf.files?.[0]) { const g = games.find(x => x.id === sf.dataset.scanFile); if (g) openScanEditor(g, sf.dataset.side, { file: sf.files[0] }); sf.value = ''; }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-tag-add]')) { e.preventDefault(); e.target.dispatchEvent(new Event('change', { bubbles: true })); } });

// ---------- Editor de escaneo: esquinas, enderezado y recorte ----------
let scan = null; // { game, side, img, file?, source?, corners: [[x,y]×4] normalizados, drag }

// Proporción (alto/ancho) que debería tener cada lado según el tipo de caja y sus medidas.
function sideRatio(game, side) {
  const type = caseTypeOf(game);
  const tplKey = type === 'bluray' ? 'bluray' : type === 'cartucho' ? ({ SNES: 'snesLabel', NES: 'nesLabel', 'Nintendo 64': 'n64Label' }[game.platform] || 'label') : 'dvd';
  const t = { ...STUDIO_TEMPLATES[tplKey], ...(templateSizes[tplKey] || {}) };
  if (type === 'cartucho') return side === 'media' ? t.height / t.width : null;
  if (type === 'carton' || type === 'otro') return null;
  const half = (t.width - t.spine) / 2;
  return { front: t.height / half, back: t.height / half, manual: t.height / half, spine: t.height / Math.max(1, t.spine), interior: t.height / t.width, media: 1 }[side] ?? null;
}

async function openScanEditor(game, side, { file, url, source, corners }) {
  const img = new Image();
  img.src = file ? URL.createObjectURL(file) : url;
  try { await img.decode(); } catch { toast('No se pudo abrir la imagen.'); return; }
  scan = { game, side, img, file, source, corners: corners || [[0.08, 0.08], [0.92, 0.08], [0.92, 0.92], [0.08, 0.92]] };
  const label = SCAN_SIDES.find(s => s[0] === side)?.[1] || side, ratio = sideRatio(game, side);
  $('#scan-title').textContent = `${label} · ${game.title}`;
  $('#scan-ratio').checked = Boolean(ratio); $('#scan-ratio').disabled = !ratio;
  $('#scan-ratio-label').textContent = ratio ? `Usar la proporción real de la caja (${caseTypeLabel(caseTypeOf(game))})` : 'Proporción libre (este lado no tiene medida conocida)';
  $('#scan-preview').innerHTML = '';
  $('#scan-dialog').showModal();
  requestAnimationFrame(drawScanEditor);
}
const caseTypeLabel = k => CASE_TYPES.find(c => c[0] === k)?.[1] || k;
function scanCanvasSize() {
  const box = $('#scan-stage'), maxW = box.clientWidth || 600, maxH = Math.min(window.innerHeight * 0.58, 640);
  const s = Math.min(maxW / scan.img.naturalWidth, maxH / scan.img.naturalHeight);
  return { w: Math.round(scan.img.naturalWidth * s), h: Math.round(scan.img.naturalHeight * s) };
}
function drawScanEditor() {
  if (!scan) return;
  const cv = $('#scan-canvas'), { w, h } = scanCanvasSize(), dpr = window.devicePixelRatio || 1;
  cv.width = w * dpr; cv.height = h * dpr; cv.style.width = `${w}px`; cv.style.height = `${h}px`;
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.drawImage(scan.img, 0, 0, w, h);
  const pts = scan.corners.map(([x, y]) => [x * w, y * h]);
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.moveTo(...pts[0]); [3, 2, 1].forEach(i => ctx.lineTo(...pts[i])); ctx.closePath(); ctx.fill('evenodd');
  ctx.strokeStyle = '#74d9f5'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(...pts[0]); [1, 2, 3, 0].forEach(i => ctx.lineTo(...pts[i])); ctx.stroke();
  pts.forEach(([x, y], i) => { ctx.beginPath(); ctx.arc(x, y, scan.drag === i ? 13 : 10, 0, Math.PI * 2); ctx.fillStyle = scan.drag === i ? '#f1ae78' : '#74d9f5'; ctx.fill(); ctx.strokeStyle = '#0d141b'; ctx.lineWidth = 2; ctx.stroke(); });
  // Lupa: muestra ampliada la zona de la esquina que se está moviendo.
  if (scan.drag != null) {
    const [x, y] = scan.corners[scan.drag], L = 120, Z = 3, sx = x * scan.img.naturalWidth, sy = y * scan.img.naturalHeight, srcR = (L / Z) * (scan.img.naturalWidth / w) / 2;
    const lx = x < 0.5 ? w - L - 8 : 8;
    ctx.save(); ctx.beginPath(); ctx.arc(lx + L / 2, 8 + L / 2, L / 2, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(scan.img, sx - srcR, sy - srcR, srcR * 2, srcR * 2, lx, 8, L, L); ctx.restore();
    ctx.strokeStyle = '#f1ae78'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(lx + L / 2, 8 + L / 2, L / 2, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(lx + L / 2 - 8, 8 + L / 2); ctx.lineTo(lx + L / 2 + 8, 8 + L / 2); ctx.moveTo(lx + L / 2, 8 + L / 2 - 8); ctx.lineTo(lx + L / 2, 8 + L / 2 + 8); ctx.stroke();
  }
}
function scanPointer(e) { const r = $('#scan-canvas').getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; }
$('#scan-canvas').addEventListener('pointerdown', e => {
  if (!scan) return; const [px, py] = scanPointer(e), r = $('#scan-canvas').getBoundingClientRect();
  let best = -1, bestD = Infinity;
  scan.corners.forEach(([x, y], i) => { const d = Math.hypot((x - px) * r.width, (y - py) * r.height); if (d < bestD) { bestD = d; best = i; } });
  if (bestD > 48) return;
  scan.drag = best; e.target.setPointerCapture(e.pointerId); drawScanEditor();
});
$('#scan-canvas').addEventListener('pointermove', e => { if (scan?.drag == null) return; scan.corners[scan.drag] = scanPointer(e); drawScanEditor(); });
$('#scan-canvas').addEventListener('pointerup', () => { if (!scan) return; scan.drag = null; drawScanEditor(); renderScanPreview(); });

// Homografía del cuadrado unidad al cuadrilátero (Heckbert): p0 arriba-izq, p1 arriba-der, p2 abajo-der, p3 abajo-izq.
function squareToQuad(p) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p;
  const dx3 = x0 - x1 + x2 - x3, dy3 = y0 - y1 + y2 - y3;
  if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) return { a: x1 - x0, b: x3 - x0, c: x0, d: y1 - y0, e: y3 - y0, f: y0, g: 0, h: 0 };
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, det = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / det, h = (dx1 * dy3 - dx3 * dy1) / det;
  return { a: x1 - x0 + g * x1, b: x3 - x0 + h * x3, c: x0, d: y1 - y0 + g * y1, e: y3 - y0 + h * y3, f: y0, g, h };
}
function unwarp(maxSide = 2400) {
  const { img, corners } = scan, nw = img.naturalWidth, nh = img.naturalHeight;
  const P = corners.map(([x, y]) => [x * nw, y * nh]);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let W = (dist(P[0], P[1]) + dist(P[3], P[2])) / 2, H = (dist(P[0], P[3]) + dist(P[1], P[2])) / 2;
  const ratio = $('#scan-ratio').checked ? sideRatio(scan.game, scan.side) : null;
  if (ratio) H = W * ratio;
  const s = Math.min(1, maxSide / Math.max(W, H)); W = Math.max(1, Math.round(W * s)); H = Math.max(1, Math.round(H * s));
  // Píxeles de la foto original (limitada a 3600 px para no agotar memoria en el móvil).
  const ss = Math.min(1, 3600 / Math.max(nw, nh)), sw = Math.round(nw * ss), sh = Math.round(nh * ss);
  const src = document.createElement('canvas'); src.width = sw; src.height = sh;
  const sctx = src.getContext('2d'); sctx.drawImage(img, 0, 0, sw, sh);
  const sd = sctx.getImageData(0, 0, sw, sh).data;
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const octx = out.getContext('2d'), od = octx.createImageData(W, H), o = od.data;
  const m = squareToQuad(P.map(([x, y]) => [x * ss, y * ss]));
  for (let j = 0; j < H; j++) {
    const v = (j + 0.5) / H;
    for (let i = 0; i < W; i++) {
      const u = (i + 0.5) / W, den = m.g * u + m.h * v + 1;
      let x = (m.a * u + m.b * v + m.c) / den - 0.5, y = (m.d * u + m.e * v + m.f) / den - 0.5;
      x = Math.max(0, Math.min(sw - 1.001, x)); y = Math.max(0, Math.min(sh - 1.001, y));
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4, k = (j * W + i) * 4;
      for (let c = 0; c < 3; c++) o[k + c] = (sd[i00 + c] * (1 - fx) + sd[i10 + c] * fx) * (1 - fy) + (sd[i01 + c] * (1 - fx) + sd[i11 + c] * fx) * fy;
      o[k + 3] = 255;
    }
  }
  octx.putImageData(od, 0, 0);
  return out;
}
function renderScanPreview() {
  if (!scan) return;
  const c = unwarp(700); c.className = 'scan-result';
  $('#scan-preview').replaceChildren(c);
}
async function uploadBlob(game, blob, kind, side, name) {
  const r = await catalogoLocal.request(`/api/games/${encodeURIComponent(game.id)}/materials/upload?kind=${kind}&side=${side}&name=${encodeURIComponent(name || side)}`, { method: 'POST', headers: { 'Content-Type': blob.type || 'image/jpeg' }, body: blob });
  const data = await r.json(); if (!r.ok) throw new Error(data.error || 'No se pudo guardar la imagen.'); return data;
}
async function saveScan() {
  const { game, side } = scan, btn = $('#scan-save'); btn.disabled = true; btn.textContent = 'Guardando…';
  try {
    let source = scan.source;
    if (scan.file) {
      const type = ['image/png', 'image/jpeg', 'image/webp'].includes(scan.file.type) ? scan.file.type : null;
      const photo = type ? scan.file : await new Promise(res => { const c = document.createElement('canvas'); c.width = scan.img.naturalWidth; c.height = scan.img.naturalHeight; c.getContext('2d').drawImage(scan.img, 0, 0); c.toBlob(res, 'image/jpeg', 0.92); });
      source = (await uploadBlob(game, photo, 'photo', side)).path;
    }
    const blob = await new Promise(res => unwarp(2400).toBlob(res, 'image/jpeg', 0.92));
    const saved = await uploadBlob(game, blob, 'scan', side);
    const fresh = games.find(g => g.id === game.id) || game;
    await patchGame(game.id, { scans: { ...(fresh.scans || {}), [side]: { file: saved.path, source, corners: scan.corners, updatedAt: new Date().toISOString() } } });
    $('#scan-dialog').close(); scan = null; toast('Escaneo guardado en tu biblioteca.'); refreshDetail(game.id);
  } catch (err) { toast(err.message); }
  finally { btn.disabled = false; btn.textContent = 'Guardar escaneo'; }
}
$('#scan-dialog').addEventListener('click', e => {
  if (e.target.closest('[data-scan-close]')) { $('#scan-dialog').close(); scan = null; return; }
  if (e.target.closest('#scan-reset') && scan) { scan.corners = [[0, 0], [1, 0], [1, 1], [0, 1]]; drawScanEditor(); renderScanPreview(); return; }
  if (e.target.closest('#scan-save') && scan) saveScan();
});
$('#scan-ratio').addEventListener('change', renderScanPreview);
$('#scan-dialog').addEventListener('close', () => { scan = null; });
window.addEventListener('resize', () => { if (scan) drawScanEditor(); });
// Primera vista previa en cuanto se abre el editor.
new MutationObserver(() => { if ($('#scan-dialog').open && scan) setTimeout(renderScanPreview, 50); }).observe($('#scan-dialog'), { attributes: true, attributeFilter: ['open'] });
ensureTagDatalist();
