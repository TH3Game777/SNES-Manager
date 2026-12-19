// Ficha ampliada: datos de IGDB (calificaciones oficiales, duración, modos, galería, videos, sitios,
// juegos similares), búsqueda de manuales en Internet Archive y tu propia calificación y reseña,
// que solo se habilitan tras un mínimo de horas jugadas.
// Usa globales de app.js (games, api, esc, $, toast, patchGame, playMinutes, formatPlaytime) y de coleccion.js (appSettings).

const enriching = new Set();
const fold2 = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const titleMinutes = g => games.filter(x => fold2(x.title) === fold2(g.title)).reduce((n, x) => n + playMinutes(x), 0);
const minReviewHours = () => (typeof appSettings === 'object' && appSettings?.reviewMinHours != null ? appSettings.reviewMinHours : 2);
const hours = sec => (sec ? `${Math.round(sec / 360) / 10} h` : '—');
const medium = url => url.replace('/t_1080p/', '/t_screenshot_med/');

function fichaPanel(game) {
  return `<section class="ficha" data-ficha="${esc(game.id)}">${fichaBody(game)}</section><section class="ficha" data-external="${esc(game.id)}">${externalBody(game)}</section>${reviewPanel(game)}`;
}
function scoreTile(label, s, unit) {
  return `<div class="dc-tile"><strong>${s?.score != null ? `${s.score}<small>/100</small>` : '—'}</strong><span>${esc(label)}${s?.count ? ` · ${s.count} ${unit}` : ''}</span></div>`;
}
// Algunas fichas importadas solo tienen nombre o puntuación. Normalizar únicamente para la vista.
function igdbForDisplay(raw) {
  const list = value => Array.isArray(value) ? value : [];
  const web = value => {
    if (typeof value !== 'string') return false;
    try { return new URL(value).protocol === 'https:'; } catch { return false; }
  };
  const d = { ...raw };
  for (const key of ['genres','themes','modes','perspectives','franchises','developers','publishers','platforms','alternativeNames','similar']) {
    d[key] = list(raw[key]).filter(v => typeof v === 'string' && v.trim());
  }
  for (const key of ['artworks','screenshots','websites']) d[key] = list(raw[key]).filter(web);
  d.videos = list(raw.videos).filter(v => typeof v?.id === 'string' && /^[\w-]{6,20}$/.test(v.id));
  d.url = web(raw.url) ? raw.url : '';
  d.fetchedAt = typeof raw.fetchedAt === 'string' ? raw.fetchedAt : '';
  return d;
}
function fichaBody(game) {
  const d = game.igdb ? igdbForDisplay(game.igdb) : null;
  if (!d) return `<div class="ficha-head"><div><span class="preview-kicker">INFORMACIÓN AMPLIADA</span><h3>Más datos del juego</h3></div></div>
    <p class="studio-hint">${enriching.has(game.id) ? 'Buscando la ficha en IGDB…' : 'Aún no se ha completado con IGDB.'}</p>
    ${enriching.has(game.id) ? '' : `<button type="button" class="scan-button" data-enrich="${esc(game.id)}">Completar con IGDB</button>`}${repickHtml(game)}`;
  const chips = (label, list) => (list?.length ? `<div class="ficha-chips"><span class="stat-label">${label}</span>${list.map(x => `<i>${esc(x)}</i>`).join('')}</div>` : '');
  const gallery = [...d.artworks, ...d.screenshots].slice(0, 16);
  return `<div class="ficha-head"><div><span class="preview-kicker">INFORMACIÓN AMPLIADA · IGDB</span><h3>${esc(d.name || game.title)}${d.releaseDate ? ` <small>${esc(d.releaseDate)}</small>` : ''}</h3></div>
      <div class="quick-chips"><button type="button" class="scan-button" data-enrich="${esc(game.id)}">Actualizar</button><button type="button" class="scan-button" data-repick-open="${esc(game.id)}">¿No es este juego?</button></div></div>
    ${repickHtml(game)}
    <div class="dc-tiles">${scoreTile('Crítica', d.critics, 'reseñas')}${scoreTile('Usuarios de IGDB', d.users, 'votos')}${scoreTile('Promedio total', d.total, 'votos')}
      ${d.timeToBeat ? `<div class="dc-tile"><strong>${hours(d.timeToBeat.normally)}</strong><span>Duración normal · rápido ${hours(d.timeToBeat.hastily)} · completo ${hours(d.timeToBeat.completely)}</span></div>` : ''}</div>
    ${chips('GÉNEROS', d.genres)}${chips('TEMAS', d.themes)}${chips('MODOS', d.modes)}${chips('PERSPECTIVA', d.perspectives)}${chips('SAGA', [d.series, ...d.franchises].filter(Boolean))}${chips('DESARROLLO', d.developers)}${chips('DISTRIBUCIÓN', d.publishers)}${chips('PLATAFORMAS', d.platforms)}${chips('TAMBIÉN CONOCIDO COMO', d.alternativeNames)}
    ${d.storyline ? `<details class="ficha-story"><summary>Historia</summary><p>${esc(d.storyline)}</p></details>` : ''}
    ${gallery.length ? `<div><span class="stat-label">GALERÍA · ${gallery.length} IMÁGENES</span><div class="ficha-gallery">${gallery.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(medium(u))}" alt="" loading="lazy"></a>`).join('')}</div></div>` : ''}
    ${d.videos.length ? `<div><span class="stat-label">VIDEOS</span><div class="ficha-videos">${d.videos.map(v => `<a href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener"><img src="https://img.youtube.com/vi/${esc(v.id)}/mqdefault.jpg" alt="" loading="lazy"><span>${esc(v.name)}</span></a>`).join('')}</div></div>` : ''}
    ${d.similar.length ? chips('SI TE GUSTA, PRUEBA', d.similar) : ''}
    <div class="ficha-links">${d.url ? `<a href="${esc(d.url)}" target="_blank" rel="noopener">Ficha en IGDB ↗</a>` : ''}${d.websites.slice(0, 6).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(new URL(u).hostname.replace(/^www\./, ''))} ↗</a>`).join('')}</div>
    <div class="ficha-manuals" data-manuals="${esc(game.id)}"><button type="button" class="scan-button" data-manual-search="${esc(game.id)}">Buscar manual escaneado en Internet Archive</button></div>
    <p class="studio-hint">IGDB no publica comentarios de usuarios; la opinión de la crítica aparece abajo, en Prensa y recepción. Datos actualizados el ${esc((d.fetchedAt || '').slice(0, 10))}.</p>`;
}
// Otras fuentes abiertas: notas de la prensa (Wikidata), resumen y recepción (Wikipedia) y enlaces.
const loadingExternal = new Set();
function externalBody(game) {
  const x = game.external;
  const head = `<div class="ficha-head"><div><span class="preview-kicker">OTRAS FUENTES · WIKIDATA Y WIKIPEDIA</span><h3>Prensa y recepción</h3></div>${x ? `<button type="button" class="scan-button" data-external-load="${esc(game.id)}">Actualizar</button>` : ''}</div>`;
  if (!x) return `${head}<p class="studio-hint">${loadingExternal.has(game.id) ? 'Consultando Wikidata y Wikipedia…' : 'Aún no se ha consultado.'}</p>${loadingExternal.has(game.id) ? '' : `<button type="button" class="scan-button" data-external-load="${esc(game.id)}">Buscar en Wikidata y Wikipedia</button>`}`;
  if (!x.wikidataId) return `${head}<p class="studio-hint">No encontré este juego en Wikidata.</p>`;
  const w = x.wikipedia;
  return `${head}
    ${x.scores.length ? `<div><span class="stat-label">NOTAS DE LA PRENSA</span><div class="ficha-scores">${x.scores.map(s => `<div><b>${esc(s.score)}</b><span>${esc(s.source)}</span></div>`).join('')}</div></div>` : '<p class="studio-hint">Wikidata no tiene notas de la prensa para este juego.</p>'}
    ${w?.summary ? `<div><span class="stat-label">RESUMEN · WIKIPEDIA (${esc(w.lang.toUpperCase())})</span><p class="ficha-text">${esc(w.summary)}</p></div>` : ''}
    ${w?.reception ? `<details class="ficha-story" open><summary>Qué dijo la crítica</summary><p class="ficha-text">${esc(w.reception)}</p></details>` : ''}
    <div class="ficha-links">${w ? `<a href="${esc(w.url)}" target="_blank" rel="noopener noreferrer">Wikipedia ↗</a>` : ''}<a href="https://www.wikidata.org/wiki/${esc(x.wikidataId)}" target="_blank" rel="noopener noreferrer">Wikidata ↗</a>${x.links.map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.name)} ↗</a>`).join('')}</div>
    <p class="studio-hint">Textos de Wikipedia bajo licencia CC BY-SA. Consultado el ${esc((x.fetchedAt || '').slice(0, 10))}.</p>`;
}
async function loadExternal(id) {
  if (loadingExternal.has(id)) return; loadingExternal.add(id); refreshExternal(id);
  try { const g = await api(`/api/games/${encodeURIComponent(id)}/external`, { method: 'POST', body: '{}' }); const i = games.findIndex(x => x.id === id); if (i >= 0) games[i] = { ...games[i], external: g.external }; }
  catch (err) { toast(err.message); }
  finally { loadingExternal.delete(id); refreshExternal(id); }
}
function refreshExternal(id) { const g = games.find(x => x.id === id), box = document.querySelector(`[data-external="${CSS.escape(id)}"]`); if (g && box) box.innerHTML = externalBody(g); }
function repickHtml(game) {
  return `<div class="ficha-repick hidden" data-repick="${esc(game.id)}"><div class="catalog-search-row"><input type="search" placeholder="Nombre del juego en IGDB" value="${esc(game.title)}" data-repick-q="${esc(game.id)}"><button type="button" class="scan-button" data-repick-go="${esc(game.id)}">Buscar</button></div><div class="ficha-repick-results"></div></div>`;
}
const DEFAULT_CRITERIA = ['Historia', 'Gráficos', 'Jugabilidad', 'Acciones novedosas', 'Físicas'];
function criteriaOf(game) {
  const saved = Array.isArray(game.ratingCriteria) ? game.ratingCriteria : [];
  const names = new Set(saved.map(c => fold2(c.name)));
  return [...saved, ...DEFAULT_CRITERIA.filter(n => !names.has(fold2(n))).map(name => ({ name, score: null }))];
}
const scoreSelect = v => `<select data-crit-score>${['', ...Array.from({ length: 10 }, (_, i) => i + 1)].map(n => `<option value="${n}" ${Number(v) === n && n !== '' ? 'selected' : ''}>${n === '' ? '—' : n}</option>`).join('')}</select>`;
const critRow = c => `<div class="crit-row" data-crit><span data-crit-name>${esc(c.name)}</span>${scoreSelect(c.score)}</div>`;
const critAverage = list => { const s = list.map(c => Number(c.score)).filter(n => n > 0); return s.length ? Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 10) / 10 : null; };
const similarChip = t => `<span class="quick-chip active" data-similar="${esc(t)}">${esc(t)} <b data-similar-del title="Quitar">×</b></span>`;
function criteriaBlock(game) {
  const list = criteriaOf(game), avg = critAverage(list);
  const titles = [...new Set(games.filter(g => g.id !== game.id).map(g => g.title))].sort((a, b) => a.localeCompare(b, 'es'));
  return `<div class="crit-box"><span class="stat-label">POR CRITERIOS</span><div class="crit-list">${list.map(critRow).join('')}</div>
      <div class="quick-chips"><input class="review-min crit-new" placeholder="Otro criterio (ej. Música)" maxlength="40" data-crit-new><button type="button" class="scan-button" data-crit-add>+ Añadir criterio</button><small class="studio-hint" data-crit-avg>${avg != null ? `Promedio: ${avg}/10` : 'Califica los criterios que quieras.'}</small></div></div>
    <div class="crit-box"><span class="stat-label">PARECIDO A / SIMILAR A</span><div class="quick-chips" data-similar-list>${(game.similarTo || []).map(similarChip).join('')}</div>
      <div class="quick-chips"><input class="review-min crit-new" list="similar-titles-${esc(game.id)}" placeholder="Nombre de un juego" maxlength="200" data-similar-new><datalist id="similar-titles-${esc(game.id)}">${titles.map(t => `<option value="${esc(t)}">`).join('')}</datalist><button type="button" class="scan-button" data-similar-add>+ Añadir</button></div></div>`;
}
function reviewPanel(game) {
  const minutes = titleMinutes(game), need = minReviewHours() * 60, ok = minutes >= need;
  return `<section class="ficha ficha-review" data-review="${esc(game.id)}"><div class="ficha-head"><div><span class="preview-kicker">TU OPINIÓN</span><h3>Tu calificación</h3></div>
      <label class="copy-color">Mínimo para calificar <input type="number" min="0" max="200" step="0.5" value="${minReviewHours()}" data-review-min class="review-min"> h</label></div>
    ${ok ? `<div class="quick-chips">${Array.from({ length: 10 }, (_, i) => i + 1).map(n => `<button type="button" class="quick-chip ${Number(game.rating) === n ? 'active' : ''}" data-review-rate="${n}">${n}</button>`).join('')}</div>
      ${criteriaBlock(game)}
      <textarea class="review-text" rows="3" maxlength="3000" placeholder="¿Qué te pareció? Tu reseña solo la ves tú." data-review-text>${esc(game.review || '')}</textarea>
      <div class="quick-chips"><button type="button" class="primary-button" data-review-save="${esc(game.id)}">Guardar calificación</button>${game.reviewedAt ? `<small class="studio-hint">Última vez: ${esc(new Date(game.reviewedAt).toLocaleDateString('es-CO'))}</small>` : ''}</div>`
      : `<div class="review-lock"><div class="review-bar"><i style="width:${Math.min(100, need ? (minutes / need) * 100 : 100)}%"></i></div><p>Llevas ${formatPlaytime(minutes)} de ${formatPlaytime(need)}. Juega ${formatPlaytime(need - minutes)} más para poder calificar y reseñar este juego.${game.rating ? ` Tu nota anterior (${esc(game.rating)}/10) se conserva.` : ''}</p></div>`}
  </section>`;
}
function refreshFicha(id) {
  const g = games.find(x => x.id === id), box = document.querySelector(`[data-ficha="${CSS.escape(id)}"]`);
  if (g && box) box.innerHTML = fichaBody(g);
}
async function enrich(id, igdbId) {
  if (enriching.has(id)) return; enriching.add(id); refreshFicha(id);
  try {
    const g = await api(`/api/games/${encodeURIComponent(id)}/enrich`, { method: 'POST', body: JSON.stringify(igdbId ? { igdbId } : {}) });
    const i = games.findIndex(x => x.id === id); if (i >= 0) games[i] = { ...games[i], igdb: g.igdb, igdbId: g.igdbId };
  } catch (err) { toast(err.message); }
  finally { enriching.delete(id); refreshFicha(id); const g = games.find(x => x.id === id); if (g?.igdb && !g.external) loadExternal(id); }
}
// Para el menú rápido: descarga en silencio IGDB y otras fuentes si faltan (una vez por juego y sesión).
const proTried = new Set();
async function ensureProData(id) {
  if (proTried.has(id)) return false; proTried.add(id);
  const merge = r => { const i = games.findIndex(x => x.id === id); if (i >= 0) games[i] = { ...games[i], igdb: r.igdb ?? games[i].igdb, igdbId: r.igdbId ?? games[i].igdbId, external: r.external ?? games[i].external }; };
  try { if (!games.find(x => x.id === id)?.igdb) merge(await api(`/api/games/${encodeURIComponent(id)}/enrich`, { method: 'POST', body: '{}' })); } catch {}
  try { const g = games.find(x => x.id === id); if (g?.igdb && !g.external) merge(await api(`/api/games/${encodeURIComponent(id)}/external`, { method: 'POST', body: '{}' })); } catch {}
  return true;
}
// Al abrir una ficha sin datos ampliados se completa sola (una sola vez por juego y sesión).
const autoTried = new Set();
function fichaAutoload(game) {
  if (autoTried.has(game.id)) return; autoTried.add(game.id);
  if (!game.igdb) enrich(game.id); else if (!game.external) loadExternal(game.id);
}

document.addEventListener('click', async e => {
  const en = e.target.closest('[data-enrich]'); if (en) return enrich(en.dataset.enrich);
  const ex = e.target.closest('[data-external-load]'); if (ex) return loadExternal(ex.dataset.externalLoad);
  const ro = e.target.closest('[data-repick-open]'); if (ro) return document.querySelector(`[data-repick="${CSS.escape(ro.dataset.repickOpen)}"]`)?.classList.toggle('hidden');
  const rg = e.target.closest('[data-repick-go]');
  if (rg) {
    const id = rg.dataset.repickGo, q = document.querySelector(`[data-repick-q="${CSS.escape(id)}"]`).value.trim(), box = rg.closest('.ficha-repick').querySelector('.ficha-repick-results');
    box.textContent = 'Buscando…';
    try { const r = await api(`/api/catalog/search?q=${encodeURIComponent(q)}`); box.innerHTML = r.results.slice(0, 10).map(x => `<button type="button" class="catalog-result" data-repick-pick="${esc(id)}" data-igdb="${x.id}">${x.cover ? `<img src="${esc(x.cover)}" alt="" loading="lazy">` : '<span class="catalog-no-cover">▧</span>'}<span class="catalog-result-copy"><strong>${esc(x.title)}</strong><small>${esc([x.year, ...x.platforms].filter(Boolean).join(' · '))}</small></span><b>Usar esta ficha →</b></button>`).join('') || 'Sin resultados.'; }
    catch (err) { box.textContent = err.message; }
    return;
  }
  const rp = e.target.closest('[data-repick-pick]'); if (rp) return enrich(rp.dataset.repickPick, Number(rp.dataset.igdb));
  const ms = e.target.closest('[data-manual-search]');
  if (ms) {
    const g = games.find(x => x.id === ms.dataset.manualSearch), box = ms.closest('.ficha-manuals'); if (!g) return;
    box.innerHTML = '<p class="studio-hint">Buscando manuales en Internet Archive…</p>';
    try {
      const r = await api(`/api/manuals/search?q=${encodeURIComponent(g.igdb?.name || g.title)}&platform=${encodeURIComponent(g.platform)}`);
      box.innerHTML = `<span class="stat-label">MANUALES EN INTERNET ARCHIVE</span>${r.results.length ? `<ul class="ficha-manual-list">${r.results.map(m => `<li><a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.title)} ↗</a>${m.likely ? ' <i>coincide con la consola</i>' : ''}</li>`).join('')}</ul><p class="studio-hint">Revisa que sea la edición correcta. Si lo descargas, súbelo en el estudio con nombres manual-01, manual-02… para imprimirlo como folleto.</p>` : '<p class="studio-hint">No encontré manuales con ese nombre.</p>'}`;
    } catch (err) { box.innerHTML = `<p class="studio-hint">${esc(err.message)}</p>`; }
    return;
  }
  const rr = e.target.closest('[data-review-rate]');
  if (rr) { rr.parentElement.querySelectorAll('.quick-chip').forEach(b => b.classList.toggle('active', b === rr)); return; }
  const ca = e.target.closest('[data-crit-add]');
  if (ca) {
    const box = ca.closest('.crit-box'), inp = box.querySelector('[data-crit-new]'), name = inp.value.trim().slice(0, 40);
    if (!name) return inp.focus();
    if ([...box.querySelectorAll('[data-crit-name]')].some(s => fold2(s.textContent) === fold2(name))) return toast('Ese criterio ya está.');
    box.querySelector('.crit-list').insertAdjacentHTML('beforeend', critRow({ name, score: null })); inp.value = ''; return;
  }
  const sa = e.target.closest('[data-similar-add]');
  if (sa) {
    const box = sa.closest('.crit-box'), inp = box.querySelector('[data-similar-new]'), t = inp.value.trim().slice(0, 200);
    if (!t) return inp.focus();
    if (![...box.querySelectorAll('[data-similar]')].some(c => fold2(c.dataset.similar) === fold2(t))) box.querySelector('[data-similar-list]').insertAdjacentHTML('beforeend', similarChip(t));
    inp.value = ''; return;
  }
  if (e.target.closest('[data-similar-del]')) { e.target.closest('[data-similar]').remove(); return; }
  const sv = e.target.closest('[data-review-save]');
  if (sv) {
    const sec = sv.closest('[data-review]'), rating = Number(sec.querySelector('[data-review-rate].active')?.dataset.reviewRate) || null, review = sec.querySelector('[data-review-text]').value.trim();
    const ratingCriteria = [...sec.querySelectorAll('[data-crit]')].map(r => ({ name: r.querySelector('[data-crit-name]').textContent, score: Number(r.querySelector('[data-crit-score]').value) || null }))
      .filter(c => c.score != null || !DEFAULT_CRITERIA.some(n => fold2(n) === fold2(c.name)));
    const similarTo = [...sec.querySelectorAll('[data-similar]')].map(c => c.dataset.similar);
    try { await patchGame(sv.dataset.reviewSave, { rating, review, ratingCriteria, similarTo }); toast('Calificación guardada.'); } catch (err) { toast(err.message); }
  }
});
document.addEventListener('change', async e => {
  if (e.target.matches('[data-crit-score]')) {
    const box = e.target.closest('.crit-box'), avg = critAverage([...box.querySelectorAll('[data-crit-score]')].map(s => ({ score: s.value })));
    box.querySelector('[data-crit-avg]').textContent = avg != null ? `Promedio: ${avg}/10` : 'Califica los criterios que quieras.'; return;
  }
  if (!e.target.matches('[data-review-min]')) return;
  const h = Number(e.target.value); if (!Number.isFinite(h) || h < 0) return;
  try {
    appSettings = await api('/api/settings', { method: 'PATCH', body: JSON.stringify({ reviewMinHours: h }) });
    const sec = e.target.closest('[data-review]'), g = games.find(x => x.id === sec?.dataset.review);
    if (g) sec.outerHTML = reviewPanel(g);
    toast(`Mínimo para calificar: ${h} h.`);
  } catch (err) { toast(err.message); }
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-crit-new], [data-similar-new]')) { e.preventDefault(); e.target.closest('.crit-box').querySelector('[data-crit-add], [data-similar-add]')?.click(); return; } if (e.key === 'Enter' && e.target.matches('[data-repick-q]')) { e.preventDefault(); document.querySelector(`[data-repick-go="${CSS.escape(e.target.dataset.repickQ)}"]`)?.click(); } });
