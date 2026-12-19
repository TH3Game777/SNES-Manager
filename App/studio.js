// Estudio de carátulas e impresión.
// Usa globales de app.js: games, api, esc, $, toast, patchGame, readPhysicalAssets.
// Todas las medidas están en milímetros y la hoja se imprime a escala 100 %.

const STUDIO_TEMPLATES = {
  dvd:    { label: 'Caja DVD · Xbox 360, Xbox, PS2, Wii', kind: 'wrap', width: 273, height: 183, spine: 14 },
  bluray: { label: 'Caja Blu-ray · PS3, PS4', kind: 'wrap', width: 273, height: 150, spine: 14 },
  custom: { label: 'Caja con medidas propias', kind: 'wrap', width: 273, height: 183, spine: 14 },
  disc:   { label: 'Etiqueta de disco (papel adhesivo)', kind: 'disc', width: 117, height: 117, spine: 41 },
  // Etiquetas de cartucho: medidas aproximadas de referencia; cada usuario debe medir la suya.
  snesLabel: { label: 'Etiqueta cartucho SNES América (aprox.)', kind: 'labels', width: 83, height: 44, spine: 0 },
  sfcLabel:  { label: 'Etiqueta cartucho SNES PAL / Super Famicom (aprox.)', kind: 'labels', width: 105, height: 37.5, spine: 0 },
  nesLabel:  { label: 'Etiqueta cartucho NES (aprox., incluye 7 mm de pliegue)', kind: 'labels', width: 97, height: 55, spine: 0 },
  n64Label:  { label: 'Etiqueta cartucho N64 (mide la tuya)', kind: 'labels', width: 73, height: 48, spine: 0 },
  label:     { label: 'Etiqueta con medidas propias', kind: 'labels', width: 80, height: 50, spine: 0 },
  // Cajas de cartón por caras: ancho y alto del frente, "lomo" = fondo de la caja. Aproximadas: mide la tuya.
  snesBox:   { label: 'Caja de cartón SNES por caras (aprox.)', kind: 'box', width: 180, height: 133, spine: 35 },
  n64Box:    { label: 'Caja de cartón N64 por caras (aprox.)', kind: 'box', width: 180, height: 128, spine: 38 },
  cartonBox: { label: 'Caja de cartón con medidas propias', kind: 'box', width: 180, height: 130, spine: 35 },
  // Manuales: portada plegada (contraportada | portada) y folleto completo grapado al centro.
  manualCover: { label: 'Portada de manual plegada (aprox.)', kind: 'wrap', width: 260, height: 183, spine: 0 },
  booklet:   { label: 'Manual completo en folleto (aprox.)', kind: 'booklet', width: 130, height: 183, spine: 0 },
};
const LABEL_GAP = 4, LABEL_MARGIN = 8;
const STUDIO_PAPERS = { a4: { label: 'A4 (210 × 297 mm)', w: 210, h: 297 }, letter: { label: 'Carta (216 × 279 mm)', w: 215.9, h: 279.4 } };
const STUDIO_SPINE_COLORS = {
  'Xbox 360': ['#2d8a2d', '#ffffff'], 'Xbox': ['#1d2a1d', '#9be37a'], 'PS2': ['#111111', '#ffffff'], 'PS3': ['#111111', '#ffffff'],
  'PS4': ['#0b3d91', '#ffffff'], 'Nintendo Wii': ['#f4f4f4', '#333333'], 'Nintendo Wii U': ['#0a8fc7', '#ffffff'], 'GameCube': ['#2b2b2b', '#ffffff'],
};
const MM = 3.7795; // píxeles CSS por milímetro
const PRINTER_MARGIN = 4; // margen típico que muchas impresoras no imprimen

let studio = null; // { game, design, sources: [{group,label,url}], printed: false }

function studioDefaultTemplate(platform) {
  return { PS3: 'bluray', PS4: 'bluray', SNES: 'snesLabel', NES: 'nesLabel', 'Nintendo 64': 'n64Label', Family: 'label', 'Game Boy Advance': 'label' }[platform] || 'dvd';
}
function emptySlot() { return { src: '', fit: 'cover', x: 50, y: 50 }; }
// Plantilla según el tipo de caja de la copia (coleccion.js) y, si no hay, según la consola.
function studioTemplateFor(game) {
  const type = game.caseType;
  if (type === 'dvd' || type === 'slipcover') return 'dvd';
  if (type === 'bluray' || type === 'steelbook') return 'bluray';
  if (type === 'carton') return { SNES: 'snesBox', 'Nintendo 64': 'n64Box' }[game.platform] || 'cartonBox';
  if (type === 'otro') return 'custom';
  if (type === 'cartucho') return { SNES: 'snesLabel', NES: 'nesLabel', 'Nintendo 64': 'n64Label' }[game.platform] || 'label';
  return studioDefaultTemplate(game.platform);
}
// Medidas de una plantilla: las medidas guardadas, o las de referencia.
function studioSize(tpl) { const t = STUDIO_TEMPLATES[tpl], saved = (typeof templateSizes === 'object' && templateSizes[tpl]) || {}; return { width: saved.width ?? t.width, height: saved.height ?? t.height, spine: saved.spine ?? t.spine, measured: Boolean(templateSizes?.[tpl]) }; }
function studioDefaults(game) {
  const tpl = studioTemplateFor(game), t = studioSize(tpl);
  const [spineBg, spineColor] = STUDIO_SPINE_COLORS[game.platform] || ['#222222', '#ffffff'];
  return { template: tpl, paper: 'a4', width: t.width, height: t.height, spine: t.spine, bleed: 3, marks: true,
    wrap: emptySlot(), front: emptySlot(), back: emptySlot(), spineImage: emptySlot(), interior: emptySlot(),
    interiorRotate: false, printInterior: true, spineText: game.title, spineBg, spineColor, disc: emptySlot(), discText: '',
    label: emptySlot(), labelText: '', copies: 1 };
}
function studioMerge(game) {
  const base = studioDefaults(game), saved = game.printDesign;
  if (!saved) return { design: base, fresh: true };
  const d = { ...base, ...saved };
  for (const k of ['wrap', 'front', 'back', 'spineImage', 'interior', 'disc', 'label']) d[k] = { ...emptySlot(), ...(saved[k] || {}) };
  return { design: d, fresh: false };
}

async function studioSources(game) {
  const list = [];
  const add = (group, label, url) => { if (url && !list.some(s => s.url === url)) list.push({ group, label, url }); };
  const art = game.auroraAssets;
  if (art) {
    (art.covers || []).forEach((c, i) => add('Aurora', `Carátula completa${i ? ` ${i + 1}` : ''} (${c.width}×${c.height})`, c.url));
    (art.front || []).forEach((c, i) => add('Aurora', `Portada recortada${i ? ` ${i + 1}` : ''} (${c.width}×${c.height})`, c.url));
    (art.background || []).forEach((c, i) => add('Aurora', `Fondo${i ? ` ${i + 1}` : ''} (${c.width}×${c.height})`, c.url));
    (art.screenshots || []).forEach((c, i) => add('Aurora', `Captura ${i + 1} (${c.width}×${c.height})`, c.url));
  }
  if (game.wiiArt?.full) add('GameTDB', 'Carátula completa (contraportada, lomo y portada, 1024×680)', game.wiiArt.full);
  if (game.wiiArt?.disc) add('GameTDB', 'Disco (160×160, baja resolución)', game.wiiArt.disc);
  if (game.wiiCover) add('Wii Backup Manager', 'Carátula 3D (176×248, baja resolución)', game.wiiCover);
  if (game.coverUrl) add('IGDB', 'Portada (alta resolución)', game.coverUrl.replace('/t_cover_big/', '/t_1080p/'));
  if (game.catalogSource === 'IGDB' && /^\d+$/.test(game.catalogId || '')) {
    try {
      const r = await api(`/api/catalog/images?id=${game.catalogId}`);
      add('IGDB', 'Portada (alta resolución)', r.cover);
      r.artworks.forEach((u, i) => add('IGDB', `Arte ${i + 1}`, u));
      r.screenshots.forEach((u, i) => add('IGDB', `Captura ${i + 1}`, u));
    } catch { /* sin conexión o sin credenciales: se usan las demás fuentes */ }
  }
  try {
    // Originales para imprimir (originales/, caja/ y otros) primero; escaneos de la copia impresa aparte; las fotos sin recortar no.
    const m = await api(`/api/games/${encodeURIComponent(game.id)}/materials`);
    const imgs = m.files.filter(f => f.type === 'image' && !f.path.startsWith('escaneos/fotos/'));
    imgs.filter(f => !f.path.startsWith('escaneos/')).forEach(f => add('Tus originales para imprimir', f.path, f.url));
    imgs.filter(f => f.path.startsWith('escaneos/')).forEach(f => add('Escaneos de tu copia impresa', f.path, f.url));
  } catch {}
  return list;
}
function studioPickDefaults(d, sources, game) {
  const by = (group, re) => sources.find(s => s.group === group && re.test(s.label))?.url || '';
  const auroraWrap = by('Aurora', /^Carátula completa/);
  const front = by('Tus originales para imprimir', /portada|front|caratula/i) || by('Aurora', /^Portada/) || by('IGDB', /^Portada/);
  const art = by('IGDB', /^Arte/) || by('Aurora', /^Fondo/) || by('IGDB', /^Captura/) || by('Aurora', /^Captura/);
  if (game.platform === 'Xbox 360' && auroraWrap) d.wrap.src = auroraWrap;
  d.front.src = front;
  d.back.src = by('IGDB', /^Captura/) || by('Aurora', /^Captura/) || art;
  d.interior.src = art || front;
  d.disc.src = front;
  d.label.src = front;
}

// ---------- Render de hojas (mismo HTML para vista previa e impresión) ----------
function studioPage(d) {
  const paper = STUDIO_PAPERS[d.paper] || STUDIO_PAPERS.a4, tpl = STUDIO_TEMPLATES[d.template] || STUDIO_TEMPLATES.dvd;
  if (tpl.kind === 'disc' || tpl.kind === 'labels' || tpl.kind === 'box') return { w: paper.w, h: paper.h };
  if (tpl.kind === 'booklet') return 2 * d.width > paper.w ? { w: paper.h, h: paper.w } : { w: paper.w, h: paper.h };
  const needW = d.width + 2 * d.bleed;
  return needW > paper.w ? { w: paper.h, h: paper.w } : { w: paper.w, h: paper.h };
}
function slotImg(slot, slotName, wmm, hmm, extra = '') {
  if (!slot?.src) return '';
  const pos = slot.fit === 'cover' ? `${slot.x}% ${slot.y}%` : 'center';
  return `<img src="${esc(slot.src)}" alt="" data-slot="${slotName}" data-wmm="${wmm}" data-hmm="${hmm}" data-fit="${slot.fit}" style="object-fit:${slot.fit};object-position:${pos};${extra}">`;
}
function line(x, y, w, h) { return `<i class="studio-mark" style="left:${x}mm;top:${y}mm;width:${w}mm;height:${h}mm"></i>`; }
function cropMarks(left, top, W, H, b, folds = [], hfolds = []) {
  // Marcas de corte en las esquinas del área final, fuera del sangrado.
  const g = b + 1.5, L = 5, out = [];
  const xs = [left, left + W], ys = [top, top + H];
  for (const x of xs) for (const y of ys) {
    out.push(line(x, y < top + 1 ? y - g - L : y + g, 0, L));
    out.push(line(x < left + 1 ? x - g - L : x + g, y, L, 0));
  }
  for (const x of folds) { out.push(line(x, top - g - L, 0, L)); out.push(line(x, top + H + g, 0, L)); }
  for (const y of hfolds) { out.push(line(left - g - L, y, L, 0)); out.push(line(left + W + g, y, L, 0)); }
  return out.join('');
}
function studioSheets(d, forPrint = false) {
  const tpl = STUDIO_TEMPLATES[d.template] || STUDIO_TEMPLATES.dvd, page = studioPage(d);
  const sheet = (inner, label, back = false) => `<div class="studio-sheet" ${back ? 'data-back="1" ' : ''}style="width:${page.w}mm;height:${page.h}mm">${inner}${forPrint ? '' : `<span class="studio-sheet-label">${esc(label)}</span>`}</div>`;
  if (tpl.kind === 'disc') {
    const D = d.width, hole = d.spine, cx = page.w / 2;
    const label = cy => `<div class="studio-disc" style="left:${cx - D / 2}mm;top:${cy - D / 2}mm;width:${D}mm;height:${D}mm">${slotImg(d.disc, 'disc', D, D)}${d.discText ? `<span class="studio-disc-text" style="font-size:${Math.max(3, D * 0.045)}mm">${esc(d.discText)}</span>` : ''}<span class="studio-disc-hole" style="width:${hole}mm;height:${hole}mm"></span></div>`;
    return [sheet(label(page.h * 0.27) + label(page.h * 0.73), 'Etiquetas de disco · 2 por hoja')];
  }
  if (tpl.kind === 'labels') {
    const { cols, fits, n } = labelGrid(d, page), W = d.width, H = d.height;
    const gridW = cols * W + (cols - 1) * LABEL_GAP, gridH = Math.ceil(n / cols) * H + (Math.ceil(n / cols) - 1) * LABEL_GAP;
    const x0 = (page.w - gridW) / 2, y0 = Math.max(LABEL_MARGIN, (page.h - gridH) / 2);
    let html = '';
    for (let i = 0; i < n; i++) {
      const x = x0 + (i % cols) * (W + LABEL_GAP), y = y0 + Math.floor(i / cols) * (H + LABEL_GAP);
      html += `<div class="studio-label" style="left:${x}mm;top:${y}mm;width:${W}mm;height:${H}mm">${slotImg(d.label, 'label', W, H)}${d.labelText ? `<span class="studio-label-text" style="font-size:${Math.max(2.5, Math.min(H * 0.12, 6))}mm">${esc(d.labelText)}</span>` : ''}</div>`;
    }
    return [sheet(html, `Etiquetas ${W} × ${H} mm · ${n} en la hoja (caben ${fits})`)];
  }
  if (tpl.kind === 'box') return boxSheets(d, page, sheet, forPrint);
  if (tpl.kind === 'booklet') return bookletSheets(d, page, sheet, forPrint);
  const W = d.width, H = d.height, S = d.spine, b = d.bleed, half = (W - S) / 2;
  const boxW = W + 2 * b, boxH = H + 2 * b, left = (page.w - boxW) / 2, top = (page.h - boxH) / 2;
  const trimL = left + b, trimT = top + b;
  const marks = d.marks ? cropMarks(trimL, trimT, W, H, b, [trimL + half, trimL + half + S]) : '';
  let exterior;
  if (d.wrap.src) {
    exterior = `<div class="studio-panel" style="left:0;top:0;width:${boxW}mm;height:${boxH}mm">${slotImg(d.wrap, 'wrap', boxW, boxH)}</div>`;
  } else {
    const spineInner = d.spineImage.src
      ? slotImg(d.spineImage, 'spineImage', S, boxH)
      : `<span class="studio-spine-text" style="color:${esc(d.spineColor || '#ffffff')};font-size:${Math.max(2, Math.min(S * 0.42, 7))}mm">${esc(d.spineText || '')}</span>`;
    exterior = `<div class="studio-panel" style="left:0;top:0;width:${b + half}mm;height:${boxH}mm">${slotImg(d.back, 'back', b + half, boxH)}</div>`
      + `<div class="studio-panel studio-spine" style="left:${b + half}mm;top:0;width:${S}mm;height:${boxH}mm;background:${esc(d.spineBg || '#222222')}">${spineInner}</div>`
      + `<div class="studio-panel" style="left:${b + half + S}mm;top:0;width:${half + b}mm;height:${boxH}mm">${slotImg(d.front, 'front', half + b, boxH)}</div>`;
  }
  const guides = forPrint ? '' : `<i class="studio-guide" style="left:${b}mm;top:${b}mm;width:${W}mm;height:${H}mm"></i><i class="studio-fold" style="left:${b + half}mm"></i><i class="studio-fold" style="left:${b + half + S}mm"></i>`;
  const box = inner => `<div class="studio-box" style="left:${left}mm;top:${top}mm;width:${boxW}mm;height:${boxH}mm">${inner}${guides}</div>`;
  const sheets = [sheet(box(exterior) + marks, 'Cara exterior · contraportada | lomo | portada')];
  if (d.printInterior && d.interior.src) {
    // Solo en la vista previa: simula el color del plástico de la caja (p. ej. verde transparente de Xbox 360).
    const tint = !forPrint && studio?.tint ? `<i class="studio-tint" style="background:${esc(typeof caseColorOf === 'function' ? caseColorOf(studio.game) : '#3fae49')}"></i>` : '';
    const inner = `<div class="studio-panel" style="left:0;top:0;width:${boxW}mm;height:${boxH}mm">${slotImg(d.interior, 'interior', boxW, boxH, d.interiorRotate ? 'transform:rotate(180deg);' : '')}</div>${tint}`;
    sheets.push(sheet(box(inner) + marks, 'Cara interior · se ve a través de la caja transparente', true));
  }
  return sheets;
}
// Tira de lomo/lado/tapa: imagen del lomo o texto sobre color. vertical=true para lomos de pie.
function stripHtml(d, wmm, hmm, vertical) {
  if (d.spineImage.src) return slotImg(d.spineImage, 'spineImage', wmm, hmm);
  const size = Math.max(2, Math.min((vertical ? wmm : hmm) * 0.42, 8));
  return `<span class="${vertical ? 'studio-spine-text' : 'studio-strip-text'}" style="color:${esc(d.spineColor || '#ffffff')};font-size:${size}mm">${esc(d.spineText || '')}</span>`;
}
// Caja de cartón por caras, para pegar sobre la caja o un cartón: hoja 1 = tapa superior + frente + tapa inferior;
// hoja 2 = reverso + los dos laterales. Cabe en A4 y Carta (el troquel completo necesitaría A3).
function boxSheets(d, page, sheet, forPrint) {
  const W = d.width, H = d.height, D = d.spine, b = d.bleed, sheets = [];
  const piece = (x, y, w, h, inner, bg, guides = '') => `<div class="studio-box" style="left:${x - b}mm;top:${y - b}mm;width:${w + 2 * b}mm;height:${h + 2 * b}mm;${bg ? `background:${esc(bg)}` : ''}">${inner}${forPrint ? '' : `<i class="studio-guide" style="left:${b}mm;top:${b}mm;width:${w}mm;height:${h}mm"></i>`}${guides}</div>`;
  const panel = (x, y, w, h, html, extra = '') => `<div class="studio-panel ${extra}" style="left:${x}mm;top:${y}mm;width:${w}mm;height:${h}mm">${html}</div>`;
  const bg = d.spineBg || '#222222';
  // Hoja 1: tapa superior, frente y tapa inferior en una sola pieza con pliegues.
  const h1 = D + H + D, x1 = (page.w - W) / 2, y1 = (page.h - h1) / 2;
  const fold1 = forPrint ? '' : `<i class="studio-fold-h" style="top:${b + D}mm"></i><i class="studio-fold-h" style="top:${b + D + H}mm"></i>`;
  const s1 = panel(0, 0, W + 2 * b, b + D, stripHtml(d, W + 2 * b, b + D, false), 'studio-spine')
    + panel(0, b + D, W + 2 * b, H, slotImg(d.front, 'front', W + 2 * b, H))
    + panel(0, b + D + H, W + 2 * b, D + b, stripHtml(d, W + 2 * b, D + b, false), 'studio-spine');
  sheets.push(sheet(piece(x1, y1, W, h1, s1, bg, fold1) + (d.marks ? cropMarks(x1, y1, W, h1, b, [], [y1 + D, y1 + D + H]) : ''), 'Hoja 1 · tapa superior | frente | tapa inferior'));
  // Hoja 2: reverso y los dos laterales (como tiras horizontales; se recortan por separado).
  const gap = 10, h2 = H + gap + D + gap + D, x2 = (page.w - W) / 2, y2 = (page.h - h2) / 2, sideW = H;
  let s2 = piece(x2, y2, W, H, panel(0, 0, W + 2 * b, H + 2 * b, slotImg(d.back, 'back', W + 2 * b, H + 2 * b)), '');
  const sx = (page.w - sideW) / 2;
  s2 += piece(sx, y2 + H + gap, sideW, D, panel(0, 0, sideW + 2 * b, D + 2 * b, stripHtml(d, sideW + 2 * b, D + 2 * b, false), 'studio-spine'), bg);
  s2 += piece(sx, y2 + H + gap + D + gap, sideW, D, panel(0, 0, sideW + 2 * b, D + 2 * b, stripHtml(d, sideW + 2 * b, D + 2 * b, false), 'studio-spine'), bg);
  if (d.marks) s2 += cropMarks(x2, y2, W, H, b) + cropMarks(sx, y2 + H + gap, sideW, D, b) + cropMarks(sx, y2 + H + gap + D + gap, sideW, D, b);
  sheets.push(sheet(s2, 'Hoja 2 · reverso y laterales'));
  return sheets;
}
// Páginas del manual: imágenes cuyo nombre contiene "manual", en orden por nombre (manual-01, manual-02…).
function manualPages() {
  return (studio?.sources || []).filter(s => /manual/i.test(s.label) && !s.group.startsWith('Escaneos')).map(s => ({ url: s.url, n: Number((s.label.match(/manualD*(d+)/i) || [])[1] ?? 9999), label: s.label })).sort((a, b) => a.n - b.n || a.label.localeCompare(b.label, 'es', { numeric: true })).map(s => s.url);
}
// Folleto grapado al centro: imposición en pliegos de 4 páginas; se imprime a doble cara (borde corto).
function bookletSheets(d, page, sheet, forPrint) {
  const pages = manualPages(), W = d.width, H = d.height;
  if (!pages.length) return [sheet('<p class="studio-empty-sheet">Sube las páginas del manual con nombres que incluyan “manual”, por ejemplo manual-01.jpg, manual-02.jpg…</p>', 'Manual sin páginas')];
  const n = Math.ceil(pages.length / 4) * 4, at = p => (p <= pages.length ? pages[p - 1] : '');
  const x = (page.w - 2 * W) / 2, y = (page.h - H) / 2, sheets = [];
  const spread = (l, r, label, back = false) => {
    const half = (p, offset) => `<div class="studio-panel" style="left:${offset}mm;top:0;width:${W}mm;height:${H}mm">${at(p) ? slotImg({ src: at(p), fit: 'contain', x: 50, y: 50 }, 'manual', W, H) : ''}</div>`;
    const inner = half(l, 0) + half(r, W) + (forPrint ? '' : `<i class="studio-fold" style="left:${W}mm"></i><span class="studio-page-num" style="left:2mm">${l}</span><span class="studio-page-num" style="left:${2 * W - 8}mm">${r}</span>`);
    return sheet(`<div class="studio-box" style="left:${x}mm;top:${y}mm;width:${2 * W}mm;height:${H}mm">${inner}</div>` + (d.marks ? cropMarks(x, y, 2 * W, H, 0, [x + W]) : ''), label, back);
  };
  for (let i = 0; i < n / 4; i++) {
    sheets.push(spread(n - 2 * i, 2 * i + 1, `Pliego ${i + 1} · cara A (páginas ${n - 2 * i} y ${2 * i + 1})`));
    sheets.push(spread(2 * i + 2, n - 2 * i - 1, `Pliego ${i + 1} · cara B (páginas ${2 * i + 2} y ${n - 2 * i - 1})`, true));
  }
  return sheets;
}
function labelGrid(d, page) {
  const cols = Math.max(0, Math.floor((page.w - 2 * LABEL_MARGIN + LABEL_GAP) / (d.width + LABEL_GAP)));
  const rows = Math.max(0, Math.floor((page.h - 2 * LABEL_MARGIN + LABEL_GAP) / (d.height + LABEL_GAP)));
  return { cols: Math.max(1, cols), rows, fits: cols * rows, n: Math.max(1, Math.min(Math.max(1, Number(d.copies) || 1), cols * rows)) };
}
function studioWarnings(d) {
  const tpl = STUDIO_TEMPLATES[d.template], page = studioPage(d), out = [];
  if (tpl.kind === 'labels') {
    const { fits } = labelGrid(d, page);
    if (!fits) return ['La etiqueta no cabe en el papel con estas medidas.'];
    return [`Caben ${fits} etiquetas por hoja. Las medidas son aproximadas: mide la etiqueta de tu cartucho con una regla y ajústalas antes de imprimir en papel adhesivo. Recorta por la línea gris.`];
  }
  if (tpl.kind === 'disc') return ['Imprime en papel adhesivo a escala 100 %. Recorta por el círculo exterior y el agujero central.'];
  if (tpl.kind === 'box') {
    const fits = d.width + 2 * d.bleed <= page.w && 2 * d.spine + d.height + 2 * d.bleed <= page.h && d.height + 2 * d.spine + 20 + 2 * d.bleed <= page.h;
    return [fits ? 'Medidas aproximadas: mide el frente y el fondo de tu caja. Recorta cada pieza y dobla por las líneas de pliegue; pégala sobre la caja original o un cartón. El troquel completo de una pieza necesitaría papel A3.' : 'Alguna pieza no cabe en el papel con estas medidas.'];
  }
  if (tpl.kind === 'booklet') {
    const pages = manualPages().length;
    return [pages ? `${pages} páginas encontradas (${Math.ceil(pages / 4)} pliegos). Imprime a doble cara volteando por el borde corto, dobla por la mitad y grapa al centro.` : 'No hay páginas del manual todavía.', 'Medidas aproximadas: mide una página de tu manual.'].concat(2 * d.width > page.w || d.height > page.h ? ['El pliego no cabe en el papel con estas medidas.'] : []);
  }
  const needW = d.width + 2 * d.bleed, needH = d.height + 2 * d.bleed;
  if (needW > page.w || needH > page.h) out.push(`No cabe en ${STUDIO_PAPERS[d.paper].label}: necesita ${needW.toFixed(1)} × ${needH.toFixed(1)} mm.`);
  else if (needW > page.w - 2 * PRINTER_MARGIN || needH > page.h - 2 * PRINTER_MARGIN) out.push('Queda muy cerca del borde del papel: usa impresión sin márgenes o reduce el sangrado, o la impresora puede recortar los bordes.');
  if (d.marks && (page.w - needW) / 2 < 7) out.push('No hay espacio para todas las marcas de corte; guíate por el borde de la imagen.');
  if (d.printInterior && d.interior.src) out.push('Doble cara: imprime la página 2 en el reverso. Si la imagen interior sale al revés, activa “Girar 180°”.');
  return out;
}

// ---------- Interfaz ----------
function slotControl(name, label, opts = {}) {
  const d = studio.design, slot = d[name];
  const groups = [...new Set(studio.sources.map(s => s.group))];
  const options = groups.map(g => `<optgroup label="${esc(g)}">${studio.sources.filter(s => s.group === g).map(s => `<option value="${esc(s.url)}" ${slot.src === s.url ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</optgroup>`).join('');
  return `<div class="studio-slot"><div class="studio-slot-head"><b>${esc(label)}</b><span class="studio-dpi" data-dpi="${name}"></span></div>
    <select data-slot-src="${name}"><option value="">${esc(opts.none || 'Sin imagen')}</option>${options}</select>
    ${slot.src ? `<div class="studio-slot-tools"><label><input type="radio" name="fit-${name}" data-slot-fit="${name}" value="cover" ${slot.fit === 'cover' ? 'checked' : ''}> Rellenar</label><label><input type="radio" name="fit-${name}" data-slot-fit="${name}" value="contain" ${slot.fit === 'contain' ? 'checked' : ''}> Completa</label></div>
    ${slot.fit === 'cover' ? `<label class="studio-range">Horizontal<input type="range" min="0" max="100" value="${slot.x}" data-slot-pos="${name}" data-axis="x"></label><label class="studio-range">Vertical<input type="range" min="0" max="100" value="${slot.y}" data-slot-pos="${name}" data-axis="y"></label>` : ''}` : ''}</div>`;
}
function studioControls() {
  const d = studio.design, tpl = STUDIO_TEMPLATES[d.template], isDisc = tpl.kind === 'disc', isLabels = tpl.kind === 'labels', isWrap = tpl.kind === 'wrap', isBox = tpl.kind === 'box', isBooklet = tpl.kind === 'booklet';
  const num = (key, label, step = 0.5) => `<label>${label}<input type="number" step="${step}" min="0" value="${d[key]}" data-design-num="${key}"></label>`;
  const optgroup = (title, kind) => `<optgroup label="${title}">${Object.entries(STUDIO_TEMPLATES).filter(([, t]) => t.kind === kind).map(([k, t]) => `<option value="${k}" ${d.template === k ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</optgroup>`;
  const sizes = isBox ? num('width', 'Frente ancho mm') + num('height', 'Frente alto mm') + num('spine', 'Fondo mm') : isBooklet ? num('width', 'Página ancho mm') + num('height', 'Página alto mm') : isDisc ? num('width', 'Diámetro mm') + num('spine', 'Agujero mm') : isLabels ? num('width', 'Ancho mm') + num('height', 'Alto mm') + num('copies', 'Cantidad', 1) : num('width', 'Ancho mm') + num('height', 'Alto mm') + num('spine', 'Lomo mm');
  const hint = isBox ? 'Medidas aproximadas de referencia: mide el frente y el fondo de tu caja de cartón.' : isBooklet ? 'Medida aproximada: mide una página de tu manual.' : isDisc ? 'Medida habitual: 117 mm con agujero de 41 mm.' : isLabels ? 'Medidas aproximadas de referencia: mide la etiqueta original de tu cartucho y ajústalas.' : 'Medidas del inserto completo (contraportada + lomo + portada). Compruébalas con una regla en tu caja.';
  return `<div class="studio-group"><span class="stat-label">PLANTILLA</span>
      <select data-design="template">${optgroup('Cajas de plástico y portadas', 'wrap')}${optgroup('Cajas de cartón', 'box')}${optgroup('Manuales', 'booklet')}${optgroup('Cartuchos', 'labels')}${optgroup('Discos', 'disc')}</select>
      <div class="studio-row">${sizes}</div>
      <div class="studio-measure">${studioSize(d.template).measured ? '<span class="studio-dpi good">Medidas reales guardadas</span>' : '<span class="studio-dpi ok">Medidas de referencia</span>'}<button type="button" class="scan-button" data-studio-save-sizes>Guardar como medidas reales de esta plantilla</button></div>
      <small class="studio-hint">${hint}</small>
      <div class="studio-row"><label>Papel<select data-design="paper">${Object.entries(STUDIO_PAPERS).map(([k, p]) => `<option value="${k}" ${d.paper === k ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>
      ${isWrap || isBox ? `<label>Sangrado<select data-design-num-select="bleed">${[0, 2, 3].map(v => `<option value="${v}" ${Number(d.bleed) === v ? 'selected' : ''}>${v} mm</option>`).join('')}</select></label>` : ''}</div>
      ${isWrap || isBox || isBooklet ? `<label class="studio-check"><input type="checkbox" data-design-bool="marks" ${d.marks ? 'checked' : ''}> Marcas de corte y de pliegue del lomo</label>` : ''}
    </div>
    ${isBox ? `<div class="studio-group"><span class="stat-label">CARAS DE LA CAJA</span>${slotControl('front', 'Frente')}${slotControl('back', 'Reverso')}${slotControl('spineImage', 'Laterales y tapas', { none: 'Laterales con texto' })}${d.spineImage.src ? '' : `<label>Texto de laterales y tapas<input type="text" maxlength="120" value="${esc(d.spineText)}" data-design-text="spineText"></label><div class="studio-row"><label>Fondo<input type="color" value="${esc(d.spineBg)}" data-design-color="spineBg"></label><label>Letra<input type="color" value="${esc(d.spineColor)}" data-design-color="spineColor"></label></div>`}</div>` : isBooklet ? `<div class="studio-group"><span class="stat-label">PÁGINAS DEL MANUAL</span><p class="studio-hint">${manualPages().length} páginas encontradas. Sube cada página como imagen con un nombre que incluya “manual” y su número (manual-01, manual-02…); se ordenan por nombre.</p></div>` : isLabels ? `<div class="studio-group"><span class="stat-label">ETIQUETA DEL CARTUCHO</span>${slotControl('label', 'Imagen de la etiqueta')}<button type="button" class="scan-button" data-queue-add>Añadir a la hoja combinada</button><label>Texto (opcional)<input type="text" maxlength="120" value="${esc(d.labelText)}" data-design-text="labelText"></label></div>` : isDisc ? `<div class="studio-group"><span class="stat-label">ETIQUETA</span>${slotControl('disc', 'Imagen del disco')}<button type="button" class="scan-button" data-queue-add>Añadir a la hoja combinada</button><label>Texto (opcional)<input type="text" maxlength="120" value="${esc(d.discText)}" data-design-text="discText"></label></div>` : `
    <div class="studio-group"><span class="stat-label">CARA EXTERIOR</span>
      ${slotControl('wrap', 'Carátula completa en una imagen', { none: 'No: armar por piezas' })}
      ${d.wrap.src ? '<small class="studio-hint">Con carátula completa se ignoran portada, lomo y contraportada.</small>' : `
      ${slotControl('front', 'Portada')}
      ${slotControl('back', 'Contraportada')}
      ${slotControl('spineImage', 'Lomo', { none: 'Lomo con texto' })}
      ${d.spineImage.src ? '' : `<label>Texto del lomo<input type="text" maxlength="120" value="${esc(d.spineText)}" data-design-text="spineText"></label>
      <div class="studio-row"><label>Fondo<input type="color" value="${esc(d.spineBg)}" data-design-color="spineBg"></label><label>Letra<input type="color" value="${esc(d.spineColor)}" data-design-color="spineColor"></label></div>`}`}
    </div>
    <div class="studio-group"><span class="stat-label">CARA INTERIOR (CAJA TRANSPARENTE)</span>
      <label class="studio-check"><input type="checkbox" data-design-bool="printInterior" ${d.printInterior ? 'checked' : ''}> Imprimir cara interior en el reverso</label>
      ${d.printInterior ? `${slotControl('interior', 'Imagen interior')}<label class="studio-check"><input type="checkbox" data-design-bool="interiorRotate" ${d.interiorRotate ? 'checked' : ''}> Girar 180° (si sale al revés)</label><label class="studio-check"><input type="checkbox" data-studio-tint ${studio.tint ? 'checked' : ''}> Vista previa a través del plástico de la caja</label>` : ''}
    </div>`}
    <div class="studio-group"><span class="stat-label">TUS IMÁGENES</span>
      <label class="secondary-button studio-upload">Subir imagen…<input type="file" accept="image/png,image/jpeg,image/webp" data-studio-upload hidden></label>
      <small class="studio-hint">Son tus originales para imprimir: se guardan en la carpeta del juego, subcarpeta <code>originales</code>. Los escaneos de tu copia ya impresa se hacen desde la ficha del juego.</small>
    </div>`;
}
function studioRender(full = true) {
  if (!studio) return;
  if (studio.queueMode && typeof queueRender === 'function') return queueRender();
  if (studio.calibrating && typeof calibrationRender === 'function') return calibrationRender();
  if (full) $('#studio-controls').innerHTML = studioControls();
  const warnings = studioWarnings(studio.design);
  $('#studio-warnings').innerHTML = warnings.map(w => `<p>${esc(w)}</p>`).join('');
  const box = $('#studio-preview'), page = studioPage(studio.design);
  const scale = Math.min(1, (box.clientWidth - 24) / (page.w * MM));
  box.innerHTML = studioSheets(studio.design).map(s => `<div class="studio-frame" style="width:${page.w * MM * scale}px;height:${page.h * MM * scale}px"><div style="transform:scale(${scale});transform-origin:0 0">${s}</div></div>`).join('');
  box.querySelectorAll('img[data-slot]').forEach(img => {
    const update = () => studioDpi(img);
    if (img.complete && img.naturalWidth) update(); else img.addEventListener('load', update, { once: true });
    img.addEventListener('error', () => { const el = $(`[data-dpi="${img.dataset.slot}"]`); if (el) { el.textContent = 'No se pudo cargar'; el.className = 'studio-dpi bad'; } }, { once: true });
  });
}
function studioDpi(img) {
  const w = Number(img.dataset.wmm) / 25.4, h = Number(img.dataset.hmm) / 25.4;
  const a = img.naturalWidth / w, b = img.naturalHeight / h;
  // Rellenar: la imagen se amplía hasta cubrir el panel (manda el lado más corto). Completa: cabe entera.
  const dpi = Math.round(img.dataset.fit === 'cover' ? Math.min(a, b) : Math.max(a, b));
  const el = $(`[data-dpi="${img.dataset.slot}"]`); if (!el) return;
  el.textContent = `≈ ${dpi} ppp`;
  el.className = `studio-dpi ${dpi >= 200 ? 'good' : dpi >= 120 ? 'ok' : 'bad'}`;
  el.title = dpi >= 200 ? 'Buena calidad de impresión' : dpi >= 120 ? 'Aceptable; puede verse algo suave' : 'Baja resolución: se verá pixelada';
}

async function openStudio(gameId) {
  const game = games.find(g => g.id === gameId); if (!game) return;
  const { design, fresh } = studioMerge(game);
  studio = { game, design, sources: [], printed: false, tint: game.platform === 'Xbox 360' || Boolean(game.caseColor) };
  $('#studio-title').textContent = game.title;
  $('#studio-kicker').textContent = `${game.platform} · ${game.format}${game.edition ? ` · ${game.edition}` : ''}`;
  $('#studio-after-print').classList.add('hidden');
  $('#studio-controls').innerHTML = '<p class="studio-hint">Buscando imágenes en IGDB, Aurora y tus archivos…</p>';
  $('#studio-preview').innerHTML = '';
  $('#studio-dialog').showModal();
  studio.sources = await studioSources(game);
  if (studio?.game.id !== gameId) return;
  if (fresh) studioPickDefaults(studio.design, studio.sources, game);
  studioRender();
}
async function studioSave(quiet = false) {
  const g = await patchGame(studio.game.id, { printDesign: studio.design });
  studio.game = g;
  if (!quiet) toast('Diseño guardado.');
}
// Imprime hojas ya generadas aplicando la calibración guardada del papel y la orientación.
// Las hojas marcadas data-back (reverso a doble cara) llevan además la corrección del desfase.
async function printSheets(html, page, paper) {
  const root = $('#print-root');
  root.innerHTML = html;
  const orient = page.w > page.h ? 'landscape' : 'portrait';
  const cal = (typeof appSettings === 'object' && appSettings?.printCalibration?.[paper]?.[orient]) || null;
  if (cal) root.querySelectorAll('.studio-sheet').forEach(sheet => {
    const back = sheet.dataset.back === '1', wrap = document.createElement('div');
    wrap.className = 'studio-cal';
    wrap.style.transform = `translate(${back ? cal.dx : 0}mm, ${back ? cal.dy : 0}mm) scale(${cal.sx}, ${cal.sy})`;
    wrap.append(...sheet.childNodes); sheet.append(wrap);
  });
  $('#print-page-style').textContent = `@page{size:${page.w}mm ${page.h}mm;margin:0}`;
  await Promise.all([...root.querySelectorAll('img')].map(img => img.decode().catch(() => {})));
  document.body.classList.add('printing');
  window.print();
}
async function studioPrint() {
  if (studio.queueMode && typeof queuePrint === 'function') return queuePrint();
  if (studio.calibrating && typeof calibrationPrint === 'function') return calibrationPrint();
  const d = studio.design;
  try { await studioSave(true); } catch (err) { toast(`No se guardó el diseño: ${err.message}`); }
  await printSheets(studioSheets(d, true).join(''), studioPage(d), d.paper);
}
window.addEventListener('afterprint', () => {
  if (!document.body.classList.contains('printing')) return;
  document.body.classList.remove('printing');
  $('#print-root').innerHTML = '';
  if (studio && !studio.calibrating) $('#studio-after-print').classList.remove('hidden');
});
async function studioMarkPrinted() {
  const game = games.find(g => g.id === studio.game.id); if (!game) return;
  const kind = STUDIO_TEMPLATES[studio.design.template].kind, isDisc = kind === 'disc';
  const parts = isDisc ? ['disc'] : kind === 'labels' ? ['cartridge'] : kind === 'booklet' || studio.design.template === 'manualCover' ? ['manual'] : kind === 'box' ? ['front', 'spine', 'back'] : ['front', 'spine', 'back', 'wrap'];
  const physicalAssets = { ...readPhysicalAssets(game) };
  for (const p of parts) physicalAssets[p] = 'printed';
  await patchGame(game.id, { physicalAssets });
  $('#studio-after-print').classList.add('hidden');
  toast(isDisc ? 'Etiqueta de disco marcada como impresa.' : kind === 'labels' ? 'Etiqueta de cartucho marcada como impresa.' : 'Portada, lomo, contraportada y carátula marcadas como impresas.');
}

// ---------- Eventos ----------
document.addEventListener('click', e => {
  const open = e.target.closest('[data-studio]');
  if (open) { e.stopPropagation(); if ($('#quick-dialog').open) $('#quick-dialog').close(); openStudio(open.dataset.studio); }
}, true);
$('#studio-dialog').addEventListener('click', async e => {
  if (e.target === $('#studio-dialog') || e.target.closest('[data-studio-close]')) { $('#studio-dialog').close(); return; }
  if (!studio) return;
  try {
    if (e.target.closest('[data-studio-save]')) await studioSave();
    if (e.target.closest('[data-studio-save-sizes]')) {
      const d = studio.design, r = await api('/api/settings', { method: 'PATCH', body: JSON.stringify({ templateSizes: { [d.template]: { width: d.width, height: d.height, spine: d.spine } } }) });
      templateSizes = r.templateSizes || {}; studioRender(); toast('Medidas guardadas: se usarán por defecto con esta plantilla.');
    }
    if (e.target.closest('[data-studio-print]')) await studioPrint();
    if (e.target.closest('[data-studio-mark]')) { if (studio.queueMode && typeof queueMarkPrinted === 'function') await queueMarkPrinted(); else await studioMarkPrinted(); }
    if (e.target.closest('[data-studio-reset]')) { const fresh = studioDefaults(studio.game); studioPickDefaults(fresh, studio.sources, studio.game); studio.design = fresh; studioRender(); }
  } catch (err) { toast(err.message); }
});
$('#studio-controls').addEventListener('input', e => {
  if (!studio) return;
  const d = studio.design, t = e.target;
  if (t.dataset.slotPos) { d[t.dataset.slotPos][t.dataset.axis] = Number(t.value); studioRender(false); return; }
  if (t.dataset.designText) { d[t.dataset.designText] = t.value; studioRender(false); return; }
  if (t.dataset.designColor) { d[t.dataset.designColor] = t.value; studioRender(false); return; }
  if (t.dataset.designNum) { const n = Number(t.value); if (Number.isFinite(n) && n > 0) { d[t.dataset.designNum] = n; studioRender(false); } }
});
$('#studio-controls').addEventListener('change', async e => {
  if (!studio) return;
  const d = studio.design, t = e.target;
  if (t.dataset.slotSrc) { d[t.dataset.slotSrc].src = t.value; d[t.dataset.slotSrc].x = 50; d[t.dataset.slotSrc].y = 50; }
  else if (t.dataset.slotFit) d[t.dataset.slotFit].fit = t.value;
  else if (t.dataset.design === 'template') { const s = studioSize(t.value); Object.assign(d, { template: t.value, width: s.width, height: s.height, spine: s.spine }); }
  else if (t.dataset.studioTint !== undefined) studio.tint = t.checked;
  else if (t.dataset.design) d[t.dataset.design] = t.value;
  else if (t.dataset.designNumSelect) d[t.dataset.designNumSelect] = Number(t.value);
  else if (t.dataset.designBool) d[t.dataset.designBool] = t.checked;
  else if (t.dataset.studioUpload !== undefined && t.files?.[0]) {
    const file = t.files[0];
    try {
      const r = await catalogoLocal.request(`/api/games/${encodeURIComponent(studio.game.id)}/materials/upload?kind=original&name=${encodeURIComponent(file.name)}`, { method: 'POST', headers: { 'Content-Type': file.type }, body: file });
      const data = await r.json(); if (!r.ok) throw new Error(data.error || 'No se pudo subir la imagen.');
      studio.sources.push({ group: 'Tus originales para imprimir', label: data.path, url: data.url });
      toast('Imagen guardada en la carpeta del juego.');
    } catch (err) { toast(err.message); }
  } else return;
  studioRender();
});
window.addEventListener('resize', () => { if (studio && $('#studio-dialog').open) studioRender(false); });
