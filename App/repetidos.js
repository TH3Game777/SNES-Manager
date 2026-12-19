// Repetidos: copias exactas (mismo título, consola y edición) y posibles repetidos (mismo juego con nombre
// parecido o distinta edición). Por cada grupo se puede ver cada copia, decidir cuál conservar y fusionar
// el resto en ella (sesiones, etiquetas, escaneos y materiales se suman; queda copia de seguridad), o
// indicar que es otra edición.
// Usa globales de app.js (games, api, esc, $, toast, refresh, quickDialog, playMinutes, formatPlaytime,
// gameThumbnailUrl, readPhysicalAssets, patchGame).

const normTitle = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/\b(edition|edicion|goty|game of the year|classics|platinum hits|greatest hits|remastered|hd|collection)\b/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ').trim();
const normIdentity = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

function duplicateGroups() {
  const exact = new Map(), loose = new Map();
  for (const g of games) {
    const e = [normTitle(g.title), normIdentity(g.platform), normIdentity(g.edition), normIdentity(g.region), normIdentity(g.catalogId)].join('|');
    exact.set(e, [...(exact.get(e) || []), g]);
    const l = `${normTitle(g.title)}|${normIdentity(g.platform)}`;
    loose.set(l, [...(loose.get(l) || []), g]);
  }
  const exactGroups = [...exact.values()].filter(l => l.length > 1);
  // Compara una sola copia representativa de cada edición/región/código, en vez de
  // volver a listar todas las copias exactas en la sección de posibles variantes.
  const possible = [...loose.values()].flatMap(group => {
    if (group.length < 2) return [];
    const variants = new Map();
    for (const g of group) {
      const key = [normIdentity(g.edition), normIdentity(g.region), normIdentity(g.catalogId)].join('|');
      if (!variants.has(key)) variants.set(key, g);
    }
    const representatives = [...variants.values()];
    return representatives.length > 1 ? [representatives] : [];
  });
  return { exactGroups, possible };
}
function copyCard(g, group) {
  const pa = Object.values(readPhysicalAssets(g)), printed = pa.filter(s => s === 'printed').length, thumb = gameThumbnailUrl(g);
  return `<article class="dup-copy">${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy" onerror="this.remove()">` : '<span class="dup-noimg">▧</span>'}
    <div class="dup-info"><b>${esc(g.title)}</b><small>${esc(g.platform)} · ${esc(g.format)}${g.edition ? ` · ${esc(g.edition)}` : ''}${g.region ? ` · ${esc(g.region)}` : ''}</small>
      <small>Añadida ${g.addedAt ? esc(new Date(g.addedAt).toLocaleDateString('es-CO')) : '—'} · ${formatPlaytime(playMinutes(g))} jugadas · ${printed} piezas impresas${Object.keys(g.scans || {}).length ? ` · ${Object.keys(g.scans).length} escaneos` : ''}${g.location ? ` · ${esc(g.location)}` : ''}</small></div>
    <div class="dup-actions"><button type="button" class="scan-button" data-dup-keep="${esc(g.id)}" data-group="${esc(group.map(x => x.id).join(','))}">Conservar esta</button><button type="button" class="scan-button" data-dup-edition="${esc(g.id)}">Es otra edición</button><button type="button" class="scan-button" data-details="${esc(g.id)}">Ver ficha</button></div></article>`;
}
function renderDuplicatesPro() {
  const { exactGroups, possible } = duplicateGroups();
  const extra = exactGroups.reduce((n, l) => n + l.length - 1, 0);
  $('#duplicate-list').innerHTML = `<div class="dc-tiles"><div class="dc-tile"><strong>${exactGroups.length}</strong><span>grupos de copias repetidas</span></div><div class="dc-tile"><strong>${extra}</strong><span>copias que sobran</span></div><div class="dc-tile"><strong>${possible.length}</strong><span>posibles repetidos por revisar</span></div></div>
    ${exactGroups.length ? `<h3 class="dup-title">Repetidos exactos · mismo título, consola y edición</h3>${exactGroups.map(l => `<section class="dup-group">${l.map(g => copyCard(g, l)).join('')}</section>`).join('')}` : ''}
    ${possible.length ? `<h3 class="dup-title">Posibles repetidos · mismo juego con nombre o edición distintos</h3><p class="studio-hint">Revisa si son ediciones diferentes (por ejemplo una normal y una GOTY). Si es la misma copia registrada dos veces, conserva una y se fusionan.</p>${possible.map(l => `<section class="dup-group dup-possible">${l.map(g => copyCard(g, l)).join('')}</section>`).join('')}` : ''}`;
  $('#dupe-empty').classList.toggle('hidden', exactGroups.length + possible.length > 0);
  const nav = $('#nav-dupes'); if (nav) nav.textContent = extra;
}
function confirmMerge(keepId, groupIds) {
  const keep = games.find(g => g.id === keepId), others = groupIds.filter(id => id !== keepId).map(id => games.find(g => g.id === id)).filter(Boolean);
  if (!keep || !others.length) return;
  quickDialog(`<span class="preview-kicker">FUSIONAR COPIAS</span><h2 class="quick-title">Conservar ${esc(keep.title)} (${esc(keep.platform)}${keep.edition ? ` · ${esc(keep.edition)}` : ''})</h2>
    <p class="quick-note">Se borrarán ${others.length} ${others.length === 1 ? 'copia' : 'copias'} y su tiempo de juego, etiquetas, escaneos y piezas impresas pasarán a la que conservas. Antes se guarda una copia de seguridad en data/backups.</p>
    <ul class="dup-merge-list">${others.map(g => `<li>${esc(g.title)} · ${esc(g.format)}${g.edition ? ` · ${esc(g.edition)}` : ''} · ${formatPlaytime(playMinutes(g))}</li>`).join('')}</ul>
    <div class="quick-actions"><button type="button" class="secondary-button" data-quick-close>Cancelar</button><button type="button" class="danger-button" data-dup-merge="${esc(keepId)}" data-others="${esc(others.map(g => g.id).join(','))}">Fusionar y borrar las demás</button></div>`);
}
function editionDialog(id) {
  const g = games.find(x => x.id === id); if (!g) return;
  quickDialog(`<span class="preview-kicker">OTRA EDICIÓN</span><h2 class="quick-title">${esc(g.title)} · ${esc(g.platform)}</h2>
    <form class="quick-time" data-dup-edition-form="${esc(g.id)}"><label class="field-label">NOMBRE DE LA EDICIÓN<input name="edition" maxlength="120" required value="${esc(g.edition || '')}" placeholder="Ej. GOTY, Platinum, Coleccionista, NTSC-J"></label>
    <div class="quick-actions"><button type="submit" class="primary-button">Guardar edición</button></div></form>`);
  $('#quick-content [name="edition"]').focus();
}
document.addEventListener('click', async e => {
  const k = e.target.closest('[data-dup-keep]'); if (k) return confirmMerge(k.dataset.dupKeep, k.dataset.group.split(','));
  const ed = e.target.closest('[data-dup-edition]'); if (ed) return editionDialog(ed.dataset.dupEdition);
  const m = e.target.closest('[data-dup-merge]');
  if (m) {
    m.disabled = true; m.textContent = 'Fusionando…';
    try { await api('/api/games/merge-batch', { method: 'POST', body: JSON.stringify({ into: m.dataset.dupMerge, sources: m.dataset.others.split(',') }) }); $('#quick-dialog').close(); await refresh(); renderDuplicatesPro(); toast('Copias fusionadas. Hay una copia de seguridad en data/backups.'); }
    catch (err) { toast(err.message); m.disabled = false; m.textContent = 'Fusionar y borrar las demás'; }
  }
});
document.addEventListener('submit', async e => {
  const f = e.target.closest('[data-dup-edition-form]'); if (!f) return; e.preventDefault();
  try { await patchGame(f.dataset.dupEditionForm, { edition: f.elements.edition.value.trim() }); $('#quick-dialog').close(); renderDuplicatesPro(); toast('Edición guardada.'); } catch (err) { toast(err.message); }
});
