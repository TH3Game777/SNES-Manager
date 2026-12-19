// Logros y trofeos por juego (P2). Los clásicos no tienen logros oficiales, pero la comunidad
// RetroAchievements mantiene listas para SNES, NES, N64, GBA, PS1, PS2, GameCube y Wii. Se importan desde
// allí (si hay cuenta configurada) o se crean logros propios para cualquier juego. Cada logro se puede
// marcar a mano como conseguido, por ejemplo al jugar en la consola real.
// Usa globales de app.js (games, api, esc, $, toast, patchGame).

let trophyStatus = { retroachievements: false, consoles: [], xbox: false, xboxConsoles: [] };
api('/api/achievements/status').then(s => { trophyStatus = s; }).catch(() => {});
const trophyFilter = new Map(); // juego → 'all' | 'done' | 'todo'
const badgeUrl = a => (a.image ? a.image : a.badge ? `https://media.retroachievements.org/Badge/${encodeURIComponent(a.badge)}${a.unlocked ? '' : '_lock'}.png` : '');

// Qué tiene cada consola: logros oficiales (Xbox 360), trofeos oficiales (PlayStation 3/4/Vita), ninguno
// oficial pero sí de la comunidad (clásicos en RetroAchievements) o ninguno.
const OFFICIAL = { 'Xbox 360': 'logros oficiales de Xbox Live', 'PS3': 'trofeos oficiales de PlayStation', 'PS4': 'trofeos oficiales de PlayStation', 'PS Vita': 'trofeos oficiales de PlayStation' };
const canXbox = g => g.platform === 'Xbox 360' && /^[0-9a-f]{8}$/i.test(g.catalogId || '');
function trophyIntro(g) {
  if (canXbox(g)) return trophyStatus.xbox ? 'Este juego tiene logros oficiales de Xbox Live. Tráelos con el botón de abajo; se marcan solos los que ya conseguiste.' : 'Este juego tiene logros oficiales de Xbox Live. Para traerlos, configura OpenXBL (instrucciones abajo).';
  if (OFFICIAL[g.platform]) return `Este juego tiene ${OFFICIAL[g.platform]}. Sony no ofrece una forma pública y gratuita de descargarlos, así que puedes copiarlos aquí como logros y marcarlos al conseguirlos.`;
  if (trophyStatus.consoles.includes(g.platform)) return 'Este juego no tiene logros oficiales, pero la comunidad RetroAchievements creó listas para muchos clásicos.';
  return `${g.platform} no tiene logros oficiales ni de la comunidad en RetroAchievements. Puedes crear tus propios logros.`;
}
function trophySummary(g) {
  const list = g.achievements?.list || [], done = list.filter(a => a.unlocked);
  return { total: list.length, done: done.length, points: done.reduce((n, a) => n + (a.points || 0), 0), allPoints: list.reduce((n, a) => n + (a.points || 0), 0) };
}
function trophiesPanel(g) { setTimeout(() => autoTrophies(g.id).then(ok => { if (ok) refreshTrophies(g.id); }), 50); return `<section class="ficha" data-trophies="${esc(g.id)}">${trophiesBody(g)}</section>`; }
// Al abrir un juego sin logros se traen solos (una vez por juego y sesión): Xbox 360 por Title ID y clásicos
// solo si el nombre coincide exactamente en RetroAchievements. Los errores se ignoran en silencio (el botón sigue ahí).
const autoTrophyTried = new Set();
async function autoTrophies(id) {
  const g = games.find(x => x.id === id);
  if (!g || g.achievements?.list?.length || autoTrophyTried.has(id) || batch.running) return false;
  autoTrophyTried.add(id);
  try {
    if (canXbox(g) && trophyStatus.xbox) return await importXbox(id, true);
    if (trophyStatus.retroachievements && trophyStatus.consoles.includes(g.platform)) {
      const top = (await api(`/api/games/${encodeURIComponent(id)}/achievements/search`)).results[0];
      if (top && top.score >= 1000) { await importRA(id, top.id); return true; }
    }
  } catch {}
  return false;
}
function trophiesBody(g) {
  const ach = g.achievements, s = trophySummary(g), raOk = trophyStatus.consoles.includes(g.platform), filter = trophyFilter.get(g.id) || 'all';
  const source = ach?.source === 'xbox' ? 'Xbox Live (oficiales)' : ach?.source === 'retroachievements' ? `RetroAchievements · ${esc(ach.raTitle || '')}` : ach?.list?.length ? 'Logros propios' : '';
  const list = (ach?.list || []).filter(a => filter === 'all' || (filter === 'done' ? a.unlocked : !a.unlocked));
  const xboxHelp = !canXbox(g) ? '' : trophyStatus.xbox
    ? `<button type="button" class="scan-button" data-xbl-import="${esc(g.id)}">${ach?.source === 'xbox' ? 'Actualizar logros de Xbox Live' : 'Traer logros oficiales de Xbox Live'}</button>`
    : `<p class="studio-hint">Para traer los logros oficiales: entra en <a href="https://xbl.io" target="_blank" rel="noopener noreferrer">xbl.io</a> con tu cuenta de Microsoft (plan gratuito), copia tu clave de API y añade a <code>.env</code> la línea <code>OPENXBL_KEY=tu_clave</code>. Luego reinicia SNES Manager.</p>`;
  const raHelp = xboxHelp || !raOk ? xboxHelp
    : !trophyStatus.retroachievements ? `<p class="studio-hint">Para traer los logros de la comunidad crea una cuenta gratis en <a href="https://retroachievements.org" target="_blank" rel="noopener noreferrer">retroachievements.org</a>, copia tu clave de la página de ajustes (Web API Key) y añade a <code>.env</code> dos líneas: <code>RA_USER=tu_usuario</code> y <code>RA_API_KEY=tu_clave</code>. Luego reinicia SNES Manager.</p>`
    : `<button type="button" class="scan-button" data-ra-search="${esc(g.id)}">${ach?.source === 'retroachievements' ? 'Actualizar desde RetroAchievements' : 'Buscar logros en RetroAchievements'}</button>`;
  return `<div class="ficha-head"><div><span class="preview-kicker">LOGROS Y TROFEOS${source ? ` · ${source}` : ''}</span><h3>${s.total ? `${s.done} de ${s.total} conseguidos` : 'Logros y trofeos'}</h3></div>
      ${s.total ? `<div class="quick-chips">${[['all', 'Todos'], ['done', 'Conseguidos'], ['todo', 'Pendientes']].map(([k, l]) => `<button type="button" class="quick-chip ${filter === k ? 'active' : ''}" data-trophy-filter="${k}" data-game="${esc(g.id)}">${l}</button>`).join('')}</div>` : ''}</div>
    ${!s.total ? `<p class="studio-hint">${esc(trophyIntro(g))}</p>` : ''}${s.total ? `<div class="review-bar trophy-bar"><i style="width:${(s.done / s.total) * 100}%"></i></div><small class="studio-hint">${s.points} de ${s.allPoints} puntos${s.done === s.total ? ' · ¡Juego completado al 100 %!' : ''}. Pulsa una medalla para marcarla o desmarcarla.</small>` : ''}
    ${list.length ? `<div class="trophy-grid">${list.map(a => `<button type="button" class="trophy ${a.unlocked ? 'won' : ''}" data-trophy-toggle="${esc(a.id)}" data-game="${esc(g.id)}" title="${esc(a.description || a.title)}">
        ${a.badge ? `<img src="${esc(badgeUrl(a))}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'trophy-icon',textContent:'🏆'}))">` : '<span class="trophy-icon">🏆</span>'}
        <span class="trophy-copy"><b>${esc(a.title)}</b><small>${esc(a.description || '')}</small><i>${a.points ? `${a.points} pts` : ''}${a.unlocked && a.unlockedAt ? ` · ${esc(new Date(a.unlockedAt).toLocaleDateString('es-CO'))}` : ''}${a.custom ? ' · propio' : ''}</i></span></button>`).join('')}</div>` : ''}
    <div class="trophy-tools">${raHelp}<div class="ra-results" data-ra-results="${esc(g.id)}"></div>
      <details class="ficha-story"><summary>${OFFICIAL[g.platform] ? 'Añadir un logro (copiado de la lista oficial o propio)' : 'Crear un logro propio'}</summary><form class="trophy-form" data-trophy-new="${esc(g.id)}"><input name="title" maxlength="120" placeholder="Nombre del logro (ej. Terminar sin morir)" required><input name="description" maxlength="400" placeholder="Descripción (opcional)"><input name="points" type="number" min="0" max="1000" placeholder="Puntos" value="10"><button type="submit" class="scan-button">Añadir</button></form></details></div>`;
}
function refreshTrophies(id) { const g = games.find(x => x.id === id), box = document.querySelector(`[data-trophies="${CSS.escape(id)}"]`); if (g && box) box.innerHTML = trophiesBody(g); }
async function saveTrophies(g, achievements) { await patchGame(g.id, { achievements }); refreshTrophies(g.id); if (activeView === 'trophies') renderTrophyRoom(); }

document.addEventListener('click', async e => {
  const f = e.target.closest('[data-trophy-filter]'); if (f) { trophyFilter.set(f.dataset.game, f.dataset.trophyFilter); return refreshTrophies(f.dataset.game); }
  const t = e.target.closest('[data-trophy-toggle]');
  if (t) {
    const g = games.find(x => x.id === t.dataset.game); if (!g?.achievements) return;
    const list = g.achievements.list.map(a => (a.id === t.dataset.trophyToggle ? { ...a, unlocked: !a.unlocked, unlockedAt: a.unlocked ? null : new Date().toISOString() } : a));
    try { await saveTrophies(g, { ...g.achievements, list }); const a = list.find(x => x.id === t.dataset.trophyToggle); toast(a.unlocked ? `🏆 ¡Logro conseguido! ${a.title}` : 'Logro desmarcado.'); } catch (err) { toast(err.message); }
    return;
  }
  const rs = e.target.closest('[data-ra-search]');
  if (rs) {
    const id = rs.dataset.raSearch, g = games.find(x => x.id === id), box = document.querySelector(`[data-ra-results="${CSS.escape(id)}"]`); if (!g || !box) return;
    // Si ya está enlazado, solo actualiza; si no, muestra las coincidencias para elegir.
    if (g.achievements?.raGameId) return importRA(id, g.achievements.raGameId);
    box.innerHTML = '<p class="studio-hint">Buscando en RetroAchievements…</p>';
    try {
      const r = await api(`/api/games/${encodeURIComponent(id)}/achievements/search`);
      box.innerHTML = r.results.length ? `<span class="stat-label">¿CUÁL ES TU JUEGO?</span>${r.results.map(x => `<button type="button" class="rate-item" data-ra-pick="${x.id}" data-game="${esc(id)}"><span><b>${esc(x.title)}</b><small>${x.count} logros</small></span><i>Usar esta lista →</i></button>`).join('')}` : '<p class="studio-hint">No encontré este juego en RetroAchievements.</p>';
    } catch (err) { box.innerHTML = `<p class="studio-hint">${esc(err.message)}</p>`; }
    return;
  }
  const rp = e.target.closest('[data-ra-pick]'); if (rp) return importRA(rp.dataset.game, Number(rp.dataset.raPick));
  const xi = e.target.closest('[data-xbl-import]'); if (xi) return importXbox(xi.dataset.xblImport);
  if (e.target.closest('[data-trophy-batch]')) return importAll();
});
async function importXbox(id, quiet = false) {
  const box = document.querySelector(`[data-ra-results="${CSS.escape(id)}"]`); if (box && !quiet) box.innerHTML = '<p class="studio-hint">Trayendo los logros de Xbox Live… puede tardar unos segundos.</p>';
  const btn = document.querySelector(`[data-xbl-import="${CSS.escape(id)}"]`); if (btn && !quiet) { btn.disabled = true; btn.textContent = 'Trayendo logros…'; }
  try {
    const g = await api(`/api/games/${encodeURIComponent(id)}/achievements/xbox`, { method: 'POST', body: '{}' });
    const i = games.findIndex(x => x.id === id); if (i >= 0) games[i] = { ...games[i], achievements: g.achievements };
    refreshTrophies(id); if (!quiet) toast(`${g.achievements.list.length} logros oficiales cargados.`);
    return true;
  } catch (err) { if (quiet) throw err; if (box) box.innerHTML = `<p class="studio-hint trophy-error">No se pudieron traer: ${esc(err.message)}</p>`; toast(`Logros de Xbox: ${err.message}`); if (btn) { btn.disabled = false; btn.textContent = 'Reintentar'; } return false; }
}
// Trae logros de todos los juegos compatibles que aún no tienen: Xbox 360 por Title ID (OpenXBL) y clásicos
// por nombre exacto en RetroAchievements (los que no coinciden exactamente quedan para revisar a mano).
const batch = { running: false, done: 0, skipped: 0, total: 0, note: '' };
async function importAll() {
  if (batch.running) return;
  const todo = games.filter(g => !g.achievements?.list?.length && ((trophyStatus.xbox && canXbox(g)) || (trophyStatus.retroachievements && trophyStatus.consoles.includes(g.platform))));
  Object.assign(batch, { running: true, done: 0, skipped: 0, total: todo.length, note: '' }); renderTrophyRoom();
  for (const g of todo) {
    if (!batch.running) break;
    try {
      if (canXbox(g)) await importXbox(g.id, true);
      else {
        const r = await api(`/api/games/${encodeURIComponent(g.id)}/achievements/search`);
        const top = r.results[0];
        if (top && top.score >= 1000) await importRA(g.id, top.id); else batch.skipped++;
      }
      batch.done++;
    } catch (err) {
      if (/esperar|clave|configurar/i.test(err.message)) { batch.note = err.message; break; }
      batch.skipped++; batch.done++;
    }
    renderTrophyRoom();
    await new Promise(r => setTimeout(r, 1200)); // pausa para respetar los límites de cada servicio
  }
  batch.running = false; renderTrophyRoom();
  toast(batch.note || `Listo: ${batch.done - batch.skipped} juegos con logros nuevos, ${batch.skipped} para revisar a mano.`);
}
async function importRA(id, raGameId) {
  const box = document.querySelector(`[data-ra-results="${CSS.escape(id)}"]`); if (box) box.innerHTML = '<p class="studio-hint">Trayendo los logros…</p>';
  try {
    const g = await api(`/api/games/${encodeURIComponent(id)}/achievements/import`, { method: 'POST', body: JSON.stringify({ raGameId }) });
    const i = games.findIndex(x => x.id === id); if (i >= 0) games[i] = { ...games[i], achievements: g.achievements };
    refreshTrophies(id); toast(`${g.achievements.list.length} logros cargados de RetroAchievements.`);
  } catch (err) { if (box) box.innerHTML = `<p class="studio-hint">${esc(err.message)}</p>`; }
}
document.addEventListener('submit', async e => {
  const form = e.target.closest('[data-trophy-new]'); if (!form) return; e.preventDefault();
  const g = games.find(x => x.id === form.dataset.trophyNew); if (!g) return;
  const item = { id: `own-${Date.now()}`, title: form.elements.title.value.trim(), description: form.elements.description.value.trim(), points: Number(form.elements.points.value) || 0, unlocked: false, custom: true };
  if (!item.title) return;
  const base = g.achievements || { source: 'manual', list: [] };
  try { await saveTrophies(g, { ...base, list: [...base.list, item] }); toast('Logro propio añadido.'); } catch (err) { toast(err.message); }
});

// ---------- Sala de trofeos (menú lateral "Logros") ----------
const trophyRoom = { query: '' };
function openTrophiesOf(id) {
  if ($('#quick-dialog').open) $('#quick-dialog').close();
  showGameDetails(id);
  setTimeout(() => document.querySelector(`[data-trophies="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 200);
}
function renderTrophyRoom() {
  const root = $('#trophies-root'); if (!root) return;
  const withAch = games.filter(g => g.achievements?.list?.length);
  const all = withAch.flatMap(g => g.achievements.list.map(a => ({ g, a })));
  const won = all.filter(x => x.a.unlocked), complete = withAch.filter(g => g.achievements.list.every(a => a.unlocked));
  const recent = [...won].sort((x, y) => (y.a.unlockedAt || '').localeCompare(x.a.unlockedAt || '')).slice(0, 12);
  const q = fold(trophyRoom.query);
  const candidates = q.length >= 2 ? games.filter(g => fold(g.title).includes(q)).slice(0, 12) : [];
  const ra = games.filter(g => trophyStatus.consoles.includes(g.platform) && !g.achievements?.list?.length).length;
  root.innerHTML = `<div class="dc-tiles"><div class="dc-tile"><strong>🏆 ${won.length}</strong><span>medallas conseguidas de ${all.length}</span></div><div class="dc-tile"><strong>${won.reduce((n, x) => n + (x.a.points || 0), 0)}</strong><span>puntos</span></div><div class="dc-tile"><strong>${complete.length}</strong><span>juegos al 100 %</span></div><div class="dc-tile"><strong>${withAch.length}</strong><span>juegos con logros</span></div></div>
    <section class="dc-card"><div class="picker-head"><div><span class="stat-label">FUENTES</span><h2>Traer logros de todos tus juegos</h2></div></div>
      <p class="studio-hint">Xbox Live (oficiales, Xbox 360): ${trophyStatus.xbox ? '✓ configurado' : 'sin configurar (OPENXBL_KEY)'} · RetroAchievements (clásicos): ${trophyStatus.retroachievements ? '✓ configurado' : 'sin configurar (RA_USER y RA_API_KEY)'} · PlayStation: sin fuente pública, solo a mano.</p>
      ${batch.running ? `<p class="studio-hint">Trayendo logros… ${batch.done} de ${batch.total}${batch.skipped ? ` · ${batch.skipped} para revisar` : ''}</p><div class="review-bar trophy-bar"><i style="width:${batch.total ? (batch.done / batch.total) * 100 : 0}%"></i></div>` : (trophyStatus.xbox || trophyStatus.retroachievements) ? '<button type="button" class="primary-button" data-trophy-batch>Traer logros de todos mis juegos compatibles</button>' : '<p class="studio-hint">Configura al menos una fuente en .env y reinicia para usar este botón.</p>'}
      ${batch.note ? `<p class="studio-hint">${esc(batch.note)}</p>` : ''}
    </section>
    <section class="dc-card"><div class="picker-head"><div><span class="stat-label">AÑADIR LOGROS</span><h2>¿A qué juego?</h2></div></div>
      <input type="search" class="sc-search" placeholder="Escribe el nombre de un juego…" value="${esc(trophyRoom.query)}" data-trophy-room-search>
      ${candidates.length ? `<div class="rate-list">${candidates.map(g => `<button type="button" class="rate-item" data-trophies-open="${esc(g.id)}">${gameThumbnailUrl(g) ? `<img src="${esc(gameThumbnailUrl(g))}" alt="" loading="lazy" onerror="this.remove()">` : '<span></span>'}<span><b>${esc(g.title)}</b><small>${esc(g.platform)}${trophyStatus.consoles.includes(g.platform) ? ' · con logros de la comunidad' : ' · solo logros propios'}</small></span><i>Abrir logros →</i></button>`).join('')}</div>` : `<p class="studio-hint">${ra} de tus juegos son de consolas con logros de la comunidad (RetroAchievements)${trophyStatus.retroachievements ? '' : '; configura tu cuenta para traerlos'}.</p>`}
    </section>
    ${recent.length ? `<section class="dc-card"><div class="picker-head"><div><span class="stat-label">ÚLTIMAS MEDALLAS</span><h2>Conseguidas recientemente</h2></div></div><div class="trophy-grid">${recent.map(({ g, a }) => `<button type="button" class="trophy won" data-trophies-open="${esc(g.id)}" title="${esc(a.description || a.title)}">${a.badge ? `<img src="${esc(badgeUrl(a))}" alt="" loading="lazy">` : '<span class="trophy-icon">🏆</span>'}<span class="trophy-copy"><b>${esc(a.title)}</b><small>${esc(g.title)}</small><i>${a.points ? `${a.points} pts · ` : ''}${a.unlockedAt ? esc(new Date(a.unlockedAt).toLocaleDateString('es-CO')) : ''}</i></span></button>`).join('')}</div></section>` : ''}
    ${withAch.length ? `<section class="dc-card"><div class="picker-head"><div><span class="stat-label">TUS JUEGOS CON LOGROS</span><h2>Progreso</h2></div></div><div class="rate-list">${withAch.sort((x, y) => trophySummary(y).done / trophySummary(y).total - trophySummary(x).done / trophySummary(x).total).map(g => { const s = trophySummary(g); return `<button type="button" class="rate-item" data-trophies-open="${esc(g.id)}">${gameThumbnailUrl(g) ? `<img src="${esc(gameThumbnailUrl(g))}" alt="" loading="lazy" onerror="this.remove()">` : '<span></span>'}<span><b>${esc(g.title)}</b><small>${s.done}/${s.total} logros · ${s.points} pts</small><span class="review-bar trophy-bar"><i style="width:${(s.done / s.total) * 100}%"></i></span></span><i>${s.done === s.total ? '100 % ✓' : 'Ver →'}</i></button>`; }).join('')}</div></section>` : '<p class="studio-hint">Todavía no tienes logros. Busca un juego arriba para empezar.</p>'}`;
}
document.addEventListener('click', e => { const o = e.target.closest('[data-trophies-open]'); if (o) openTrophiesOf(o.dataset.trophiesOpen); });
let trophySearchTimer = 0;
document.addEventListener('input', e => {
  if (!e.target.matches('[data-trophy-room-search]')) return;
  trophyRoom.query = e.target.value; clearTimeout(trophySearchTimer);
  trophySearchTimer = setTimeout(() => { renderTrophyRoom(); const s = $('[data-trophy-room-search]'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }, 200);
});
