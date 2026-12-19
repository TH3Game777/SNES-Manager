// Impresión fina: calibración de la impresora y hoja combinada (varias piezas pequeñas de distintos
// juegos en la misma hoja para gastar menos papel adhesivo).
// Usa globales de app.js, studio.js (studio, studioRender, printSheets, slotImg, STUDIO_PAPERS, MM, cropMarks)
// y coleccion.js (appSettings).

const QUEUE_GAP = 4, QUEUE_MARGIN = 8;
const queueItems = () => appSettings.printQueue || [];
async function saveQueue(items) { appSettings = await api('/api/settings', { method: 'PATCH', body: JSON.stringify({ printQueue: items }) }); updateQueueButton(); }
function updateQueueButton() { const b = $('[data-queue-open]'); if (b) b.textContent = `Hoja combinada (${queueItems().length})`; }

// Añade la pieza actual del estudio (etiquetas de cartucho o etiqueta de disco) a la cola.
async function queueAddCurrent() {
  const d = studio.design, kind = STUDIO_TEMPLATES[d.template].kind, g = studio.game;
  const slot = kind === 'disc' ? d.disc : d.label;
  if (!slot.src) { toast('Elige primero una imagen para la pieza.'); return; }
  const base = { gameId: g.id, title: g.title, src: slot.src, fit: slot.fit, x: slot.x, y: slot.y };
  const items = kind === 'disc'
    ? [{ ...base, type: 'disc', width: d.width, height: d.width, hole: d.spine, text: d.discText }]
    : Array.from({ length: Math.max(1, Number(d.copies) || 1) }, () => ({ ...base, type: 'label', width: d.width, height: d.height, text: d.labelText }));
  try { await saveQueue([...queueItems(), ...items]); toast(`${items.length} pieza(s) añadidas a la hoja combinada.`); studioRender(); } catch (err) { toast(err.message); }
}

// Acomoda las piezas por filas (de mayor a menor alto) en tantas hojas como hagan falta.
function packQueue(items, page) {
  const sorted = [...items].sort((a, b) => b.height - a.height || b.width - a.width), pages = [];
  let cur = null, x = 0, y = 0, rowH = 0;
  const usableW = page.w - 2 * QUEUE_MARGIN, usableH = page.h - 2 * QUEUE_MARGIN;
  for (const it of sorted) {
    if (it.width > usableW || it.height > usableH) continue; // no cabe en este papel
    if (!cur) { cur = []; pages.push(cur); x = 0; y = 0; rowH = 0; }
    if (x > 0 && x + it.width > usableW) { x = 0; y += rowH + QUEUE_GAP; rowH = 0; }
    if (y + it.height > usableH) { cur = []; pages.push(cur); x = 0; y = 0; rowH = 0; }
    cur.push({ it, x: QUEUE_MARGIN + x, y: QUEUE_MARGIN + y });
    x += it.width + QUEUE_GAP; rowH = Math.max(rowH, it.height);
  }
  return pages;
}
function queueSheets(paper, forPrint) {
  const page = STUDIO_PAPERS[paper] || STUDIO_PAPERS.a4, pages = packQueue(queueItems(), page);
  return pages.map((placed, i) => {
    const inner = placed.map(({ it, x, y }) => {
      const img = slotImg(it, 'queue', it.width, it.height);
      if (it.type === 'disc') return `<div class="studio-disc" style="left:${x}mm;top:${y}mm;width:${it.width}mm;height:${it.width}mm">${img}${it.text ? `<span class="studio-disc-text" style="font-size:${Math.max(3, it.width * 0.045)}mm">${esc(it.text)}</span>` : ''}<span class="studio-disc-hole" style="width:${it.hole}mm;height:${it.hole}mm"></span></div>`;
      return `<div class="studio-label" style="left:${x}mm;top:${y}mm;width:${it.width}mm;height:${it.height}mm">${img}${it.text ? `<span class="studio-label-text" style="font-size:${Math.max(2.5, Math.min(it.height * 0.12, 6))}mm">${esc(it.text)}</span>` : ''}</div>`;
    }).join('');
    return `<div class="studio-sheet" style="width:${page.w}mm;height:${page.h}mm">${inner}${forPrint ? '' : `<span class="studio-sheet-label">Hoja combinada ${i + 1} de ${pages.length} · ${placed.length} piezas</span>`}</div>`;
  });
}
function queueRender() {
  const items = queueItems(), paper = studio.queuePaper || 'a4', page = STUDIO_PAPERS[paper];
  const byGame = new Map(); items.forEach(it => { const k = `${it.gameId}|${it.type}|${it.width}x${it.height}`; byGame.set(k, [...(byGame.get(k) || []), it]); });
  $('#studio-controls').innerHTML = `<div class="studio-group"><span class="stat-label">HOJA COMBINADA</span>
      <p class="studio-hint">Junta etiquetas de cartucho y de disco de varios juegos para aprovechar cada hoja de papel adhesivo. Añade piezas desde el estudio de cada juego con “Añadir a la hoja combinada”.</p>
      <label>Papel<select data-queue-paper>${Object.entries(STUDIO_PAPERS).map(([k, p]) => `<option value="${k}" ${paper === k ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>
      <div class="queue-list">${[...byGame.values()].map(list => `<div class="queue-row"><span><b>${esc(list[0].title)}</b><small>${list[0].type === 'disc' ? 'Disco' : 'Etiqueta'} ${list[0].width} × ${list[0].height} mm · ${list.length} ${list.length === 1 ? 'pieza' : 'piezas'}</small></span><button type="button" class="scan-button" data-queue-remove="${esc(list.map(i => i.id).join(','))}">Quitar</button></div>`).join('') || '<p class="studio-hint">La cola está vacía.</p>'}</div>
      ${items.length ? '<button type="button" class="scan-button" data-queue-clear>Vaciar la cola</button>' : ''}
      <button type="button" class="secondary-button studio-upload" data-queue-close>Volver al diseño del juego</button></div>`;
  const sheets = queueSheets(paper, false), skipped = items.filter(it => it.width > page.w - 2 * QUEUE_MARGIN || it.height > page.h - 2 * QUEUE_MARGIN).length;
  $('#studio-warnings').innerHTML = items.length ? `<p>${items.length} piezas en ${sheets.length} ${sheets.length === 1 ? 'hoja' : 'hojas'}${skipped ? ` · ${skipped} no caben en este papel` : ''}. Imprime a escala 100 % en papel adhesivo.</p>` : '';
  const box = $('#studio-preview'), scale = Math.min(1, (box.clientWidth - 24) / (page.w * MM));
  box.innerHTML = sheets.map(s => `<div class="studio-frame" style="width:${page.w * MM * scale}px;height:${page.h * MM * scale}px"><div style="transform:scale(${scale});transform-origin:0 0">${s}</div></div>`).join('');
}
async function queuePrint() {
  const paper = studio.queuePaper || 'a4';
  if (!queueItems().length) { toast('La hoja combinada está vacía.'); return; }
  await printSheets(queueSheets(paper, true).join(''), STUDIO_PAPERS[paper], paper);
}
async function queueMarkPrinted() {
  const items = queueItems();
  for (const [gameId, types] of [...items.reduce((m, it) => m.set(it.gameId, new Set([...(m.get(it.gameId) || []), it.type])), new Map())]) {
    const g = games.find(x => x.id === gameId); if (!g) continue;
    const physicalAssets = { ...readPhysicalAssets(g) };
    if (types.has('label')) physicalAssets.cartridge = 'printed';
    if (types.has('disc')) physicalAssets.disc = 'printed';
    await patchGame(g.id, { physicalAssets });
  }
  await saveQueue([]);
  $('#studio-after-print').classList.add('hidden');
  toast('Piezas marcadas como impresas y cola vaciada.'); studioRender();
}

// ---------- Calibración ----------
// Hoja con una regla horizontal de 150 mm, una vertical de 100 mm y una cruz centrada;
// la página 2 (reverso) repite la cruz para medir el desfase de la doble cara.
function calibrationSheets(paper, orient, forPrint) {
  const p = STUDIO_PAPERS[paper], page = orient === 'landscape' ? { w: p.h, h: p.w } : { w: p.w, h: p.h };
  const cx = page.w / 2, cy = page.h / 2, ticks = (n, horiz, x0, y0) => Array.from({ length: n / 10 + 1 }, (_, i) => horiz
    ? `<i class="studio-mark" style="left:${x0 + i * 10}mm;top:${y0 - (i % 5 ? 2 : 4)}mm;width:0;height:${i % 5 ? 4 : 8}mm"></i>`
    : `<i class="studio-mark" style="left:${x0 - (i % 5 ? 2 : 4)}mm;top:${y0 + i * 10}mm;width:${i % 5 ? 4 : 8}mm;height:0"></i>`).join('');
  const cross = `<i class="studio-mark" style="left:${cx - 10}mm;top:${cy}mm;width:20mm;height:0"></i><i class="studio-mark" style="left:${cx}mm;top:${cy - 10}mm;width:0;height:20mm"></i>`;
  const hx = (page.w - 150) / 2, hy = 22, vx = 20, vy = (page.h - 100) / 2;
  const front = `<i class="studio-mark" style="left:${hx}mm;top:${hy}mm;width:150mm;height:0"></i>${ticks(150, true, hx, hy)}<span class="cal-text" style="left:${hx}mm;top:${hy + 6}mm">Regla horizontal: 150 mm</span>
    <i class="studio-mark" style="left:${vx}mm;top:${vy}mm;width:0;height:100mm"></i>${ticks(100, false, vx, vy)}<span class="cal-text" style="left:${vx + 6}mm;top:${vy + 45}mm">Regla vertical: 100 mm</span>
    ${cross}<span class="cal-text" style="left:${cx + 4}mm;top:${cy + 4}mm">Cruz del frente</span>`;
  const back = `${cross}<span class="cal-text" style="left:${cx + 4}mm;top:${cy - 9}mm">Cruz del reverso</span>`;
  const sheet = (inner, label, isBack) => `<div class="studio-sheet" ${isBack ? 'data-back="1" ' : ''}style="width:${page.w}mm;height:${page.h}mm">${inner}${forPrint ? '' : `<span class="studio-sheet-label">${label}</span>`}</div>`;
  return { page, sheets: [sheet(front, 'Calibración · frente', false), sheet(back, 'Calibración · reverso (doble cara)', true)] };
}
function calibrationRender() {
  const paper = studio.calPaper || studio.design.paper || 'a4', orient = studio.calOrient || (studioPage(studio.design).w > studioPage(studio.design).h ? 'landscape' : 'portrait');
  studio.calPaper = paper; studio.calOrient = orient;
  const cur = appSettings.printCalibration?.[paper]?.[orient] || { sx: 1, sy: 1, dx: 0, dy: 0 };
  $('#studio-controls').innerHTML = `<div class="studio-group"><span class="stat-label">CALIBRAR IMPRESORA</span>
      <div class="studio-row"><label>Papel<select data-cal="paper">${Object.entries(STUDIO_PAPERS).map(([k, p]) => `<option value="${k}" ${paper === k ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>
      <label>Orientación<select data-cal="orient"><option value="portrait" ${orient === 'portrait' ? 'selected' : ''}>Vertical (etiquetas, cartón, discos)</option><option value="landscape" ${orient === 'landscape' ? 'selected' : ''}>Horizontal (cajas DVD/Blu-ray, manuales)</option></select></label></div>
      <ol class="studio-hint cal-steps"><li>Pulsa <b>Imprimir</b> y saca la hoja a doble cara, escala 100 %, con el mismo papel y ajustes que usarás.</li><li>Mide con una regla las dos líneas y escribe lo que miden de verdad.</li><li>Mira la hoja a contraluz desde el frente: escribe cuántos mm está la cruz del reverso a la derecha (+) o izquierda (−), y abajo (+) o arriba (−).</li></ol>
      <div class="studio-row"><label>Regla horizontal mide (mm)<input type="number" step="0.1" value="${(150 / cur.sx).toFixed(1)}" data-cal-num="mx"></label><label>Regla vertical mide (mm)<input type="number" step="0.1" value="${(100 / cur.sy).toFixed(1)}" data-cal-num="my"></label></div>
      <div class="studio-row"><label>Reverso → derecha (mm)<input type="number" step="0.5" value="${cur.dx.toFixed(1)}" data-cal-num="ox"></label><label>Reverso → abajo (mm)<input type="number" step="0.5" value="${(-cur.dy).toFixed(1)}" data-cal-num="oy"></label></div>
      <div class="studio-measure"><button type="button" class="primary-button" data-cal-save>Guardar calibración</button><button type="button" class="scan-button" data-cal-reset>Quitar calibración</button><button type="button" class="scan-button" data-cal-close>Volver al diseño</button></div>
      <small class="studio-hint">Se guarda por papel y orientación y se aplica sola en todas las impresiones. Así una caja de 273 mm mide 273 mm en tu impresora.</small></div>`;
  $('#studio-warnings').innerHTML = appSettings.printCalibration?.[paper]?.[orient] ? `<p>Calibración activa para ${esc(STUDIO_PAPERS[paper].label)} en ${orient === 'landscape' ? 'horizontal' : 'vertical'}: escala ${cur.sx.toFixed(4)} × ${cur.sy.toFixed(4)}, reverso ${cur.dx.toFixed(1)} / ${cur.dy.toFixed(1)} mm.</p>` : '<p>Aún no hay calibración para este papel y orientación.</p>';
  const { page, sheets } = calibrationSheets(paper, orient, false), box = $('#studio-preview'), scale = Math.min(1, (box.clientWidth - 24) / (page.w * MM));
  box.innerHTML = sheets.map(s => `<div class="studio-frame" style="width:${page.w * MM * scale}px;height:${page.h * MM * scale}px"><div style="transform:scale(${scale});transform-origin:0 0">${s}</div></div>`).join('');
}
async function calibrationPrint() {
  // La hoja de calibración se imprime SIN calibración aplicada, para medir la impresora tal cual.
  const { page, sheets } = calibrationSheets(studio.calPaper, studio.calOrient, true), saved = appSettings.printCalibration;
  appSettings.printCalibration = {};
  try { await printSheets(sheets.join(''), page, studio.calPaper); } finally { appSettings.printCalibration = saved; }
}
// Corrección del reverso: visto desde el frente la imagen trasera aparece espejada en horizontal,
// así que un desfase observado (ox, oy) se corrige moviendo el reverso (ox, −oy).
async function calibrationSave(reset = false) {
  const v = k => Number($(`[data-cal-num="${k}"]`)?.value);
  const { calPaper: paper, calOrient: orient } = studio;
  const current = appSettings.printCalibration?.[paper] || {};
  const entry = reset ? { sx: 1, sy: 1, dx: 0, dy: 0 } : { sx: 150 / (v('mx') || 150), sy: 100 / (v('my') || 100), dx: v('ox') || 0, dy: -(v('oy') || 0) };
  try {
    appSettings = await api('/api/settings', { method: 'PATCH', body: JSON.stringify({ printCalibration: { [paper]: { ...current, [orient]: entry } } }) });
    toast(reset ? 'Calibración quitada.' : 'Calibración guardada.'); studioRender();
  } catch (err) { toast(err.message); }
}

document.addEventListener('click', async e => {
  if (!studio) return;
  if (e.target.closest('[data-queue-add]')) return queueAddCurrent();
  if (e.target.closest('[data-queue-open]')) { studio.queueMode = true; studio.calibrating = false; return studioRender(); }
  if (e.target.closest('[data-queue-close]') || e.target.closest('[data-cal-close]')) { studio.queueMode = false; studio.calibrating = false; return studioRender(); }
  if (e.target.closest('[data-cal-open]')) { studio.calibrating = true; studio.queueMode = false; return studioRender(); }
  const rm = e.target.closest('[data-queue-remove]');
  if (rm) { const ids = new Set(rm.dataset.queueRemove.split(',')); try { await saveQueue(queueItems().filter(it => !ids.has(it.id))); studioRender(); } catch (err) { toast(err.message); } return; }
  if (e.target.closest('[data-queue-clear]')) { try { await saveQueue([]); studioRender(); } catch (err) { toast(err.message); } return; }
  if (e.target.closest('[data-cal-save]')) return calibrationSave(false);
  if (e.target.closest('[data-cal-reset]')) return calibrationSave(true);
});
document.addEventListener('change', e => {
  if (!studio) return;
  if (e.target.matches('[data-queue-paper]')) { studio.queuePaper = e.target.value; studioRender(); }
  if (e.target.matches('[data-cal]')) { studio[e.target.dataset.cal === 'paper' ? 'calPaper' : 'calOrient'] = e.target.value; studioRender(); }
});
$('#studio-dialog').addEventListener('close', () => { if (studio) { studio.queueMode = false; studio.calibrating = false; } });
new MutationObserver(updateQueueButton).observe($('#studio-dialog'), { attributes: true, attributeFilter: ['open'] });
