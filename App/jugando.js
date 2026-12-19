// Jugando ahora: reloj en vivo con segundos, progreso hacia el mínimo para calificar (y botón de calificar
// cuando se cumple), resumen de hoy y de la semana, historial reciente con opción de borrar sesiones
// equivocadas, y confirmación de sesiones demasiado largas (cronómetro olvidado).
// Usa globales de app.js (games, esc, $, toast, patchGame, playMinutes, formatPlaytime, quickDialog,
// gameThumbnailUrl) y de coleccion.js (appSettings).

const minRateMinutes = () => ((typeof appSettings === 'object' && appSettings?.reviewMinHours != null) ? appSettings.reviewMinHours : 2) * 60;
const sameTitle = g => games.filter(x => x.title.trim().toLowerCase() === g.title.trim().toLowerCase());
const titlePlayed = g => sameTitle(g).reduce((n, x) => n + playMinutes(x), 0);
const clock = ms => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

function sessionsSince(ms) {
  return games.flatMap(g => (g.playSessions || []).map((s, i) => ({ g, s, i }))).filter(({ s }) => new Date(s.endedAt || s.startedAt).getTime() >= ms);
}
function enhancePlaying() {
  // Cada sesión activa: reloj con segundos, barra hacia el mínimo y botón de calificar cuando se desbloquea.
  document.querySelectorAll('#active-play-sessions .active-session').forEach(card => {
    const id = card.querySelector('[data-play-stop]')?.dataset.playStop, g = games.find(x => x.id === id); if (!g || card.querySelector('.play-progress')) return;
    const played = titlePlayed(g), need = minRateMinutes(), ok = played >= need;
    card.querySelector('.active-session-info')?.insertAdjacentHTML('beforeend', `<div class="play-clock" data-play-clock="${esc(g.playTimerStartedAt)}">${clock(Date.now() - new Date(g.playTimerStartedAt).getTime())}</div>
      <div class="play-progress"><div class="review-bar"><i style="width:${need ? Math.min(100, (played / need) * 100) : 100}%"></i></div>
      <small>${ok ? `✓ Ya puedes calificarlo${g.rating ? ` · tu nota: ${esc(g.rating)}/10` : ''}` : `Faltan ${formatPlaytime(need - played)} para poder calificarlo`}</small>
      ${ok ? `<button type="button" class="scan-button" data-rate-open="${esc(g.id)}">★ Calificar</button>` : ''}</div>`);
  });
  const box = $('#playing-extra'); if (!box) return;
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), week = today - ((now.getDay() + 6) % 7) * 86400000;
  const sum = list => list.reduce((n, x) => n + (Number(x.s.minutes) || 0), 0);
  const recent = games.flatMap(g => (g.playSessions || []).map((s, i) => ({ g, s, i }))).sort((a, b) => (b.s.endedAt || '').localeCompare(a.s.endedAt || '')).slice(0, 12);
  // Juegos que ya cumplen el mínimo y aún no tienen tu nota.
  const toRate = [...new Map(games.filter(g => !g.rating && titlePlayed(g) >= minRateMinutes()).map(g => [g.title.toLowerCase(), g])).values()].slice(0, 6);
  box.innerHTML = `<div class="dc-tiles">
      <div class="dc-tile"><strong>${formatPlaytime(sum(sessionsSince(today)))}</strong><span>jugado hoy</span></div>
      <div class="dc-tile"><strong>${formatPlaytime(sum(sessionsSince(week)))}</strong><span>esta semana</span></div>
      <div class="dc-tile"><strong>${games.filter(g => g.status === 'Jugando').length}</strong><span>en estado “Jugando”</span></div>
      <div class="dc-tile"><strong>${formatPlaytime(minRateMinutes())}</strong><span>mínimo para calificar</span></div></div>
    ${toRate.length ? `<section class="dc-card"><div class="picker-head"><div><span class="stat-label">LISTOS PARA TU NOTA</span><h2>Ya puedes calificarlos</h2></div></div><div class="rate-list">${toRate.map(g => `<button type="button" class="rate-item" data-rate-open="${esc(g.id)}">${gameThumbnailUrl(g) ? `<img src="${esc(gameThumbnailUrl(g))}" alt="" loading="lazy" onerror="this.remove()">` : ''}<span><b>${esc(g.title)}</b><small>${formatPlaytime(titlePlayed(g))} jugadas · ${esc(g.platform)}</small></span><i>★ Calificar</i></button>`).join('')}</div></section>` : ''}
    <section class="dc-card"><div class="picker-head"><div><span class="stat-label">HISTORIAL</span><h2>Sesiones recientes</h2></div></div>
      ${recent.length ? `<div class="session-list">${recent.map(({ g, s, i }) => `<div class="session-row"><span><b>${esc(g.title)}</b><small>${esc(g.platform)} · ${new Date(s.endedAt || s.startedAt).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${s.note ? ` · ${esc(s.note)}` : ''}</small></span><b>${formatPlaytime(Number(s.minutes) || 0)}</b><button type="button" class="scan-button" data-session-delete="${esc(g.id)}" data-index="${i}" title="Borrar esta sesión">Borrar</button></div>`).join('')}</div>` : '<p class="studio-hint">Aún no hay sesiones guardadas.</p>'}
    </section>`;
}
// Calificar desde Jugando ahora (o al terminar una sesión), con la misma regla de horas que el servidor.
function openRateDialog(id) {
  const g = games.find(x => x.id === id); if (!g) return;
  quickDialog(`<span class="preview-kicker">${esc(g.platform)} · ${formatPlaytime(titlePlayed(g))} jugadas</span><h2 class="quick-title">¿Qué nota le das a ${esc(g.title)}?</h2>
    <div class="quick-chips">${Array.from({ length: 10 }, (_, i) => i + 1).map(n => `<button type="button" class="quick-chip ${Number(g.rating) === n ? 'active' : ''}" data-rate-pick="${n}">${n}</button>`).join('')}</div>
    <textarea class="review-text" rows="3" maxlength="3000" placeholder="Tu reseña (opcional, solo la ves tú)" data-rate-text>${esc(g.review || '')}</textarea>
    <div class="quick-actions"><button type="button" class="secondary-button" data-quick-close>Más tarde</button><button type="button" class="primary-button" data-rate-save="${esc(g.id)}">Guardar nota</button></div>`);
}
function afterSessionSaved(id) {
  const g = games.find(x => x.id === id); if (!g || g.rating) return;
  if (titlePlayed(g) >= minRateMinutes()) setTimeout(() => openRateDialog(id), 250);
}
// Sesión de más de 12 h: probablemente se olvidó el cronómetro. Se confirma o corrige la duración antes de guardar.
function confirmLongSession(g, startedAt, minutes) {
  quickDialog(`<span class="preview-kicker">CRONÓMETRO</span><h2 class="quick-title">¿Jugaste ${formatPlaytime(minutes)} seguidas?</h2>
    <p class="quick-note">La sesión de ${esc(g.title)} lleva abierta desde ${startedAt.toLocaleString('es-CO')}. Si se te olvidó detenerlo, escribe el tiempo real.</p>
    <form class="quick-time" data-long-session="${esc(g.id)}"><label class="field-label">MINUTOS REALES<input name="minutes" type="number" min="1" max="1440" value="${Math.min(minutes, 120)}" required></label>
    <div class="quick-actions"><button type="button" class="secondary-button" data-long-keep="${esc(g.id)}" data-minutes="${minutes}">Guardar ${formatPlaytime(minutes)}</button><button type="submit" class="primary-button">Guardar este tiempo</button></div></form>`);
}
async function saveStoppedSession(id, minutes) {
  const g = games.find(x => x.id === id); if (!g?.playTimerStartedAt) return;
  const startedAt = new Date(g.playTimerStartedAt), endedAt = new Date(startedAt.getTime() + minutes * 60000);
  try {
    await patchGame(g.id, { playTimerStartedAt: null, playSessions: [...(g.playSessions || []), { startedAt: startedAt.toISOString(), endedAt: endedAt.toISOString(), minutes, note: 'Cronómetro (corregido)' }] });
    $('#quick-dialog').close(); toast(`Sesión guardada · ${formatPlaytime(minutes)}`); afterSessionSaved(g.id);
  } catch (err) { toast(err.message); }
}

document.addEventListener('click', async e => {
  const ro = e.target.closest('[data-rate-open]'); if (ro) return openRateDialog(ro.dataset.rateOpen);
  const rp = e.target.closest('[data-rate-pick]'); if (rp) { rp.parentElement.querySelectorAll('.quick-chip').forEach(b => b.classList.toggle('active', b === rp)); return; }
  const rs = e.target.closest('[data-rate-save]');
  if (rs) {
    const box = rs.closest('#quick-content'), rating = Number(box.querySelector('[data-rate-pick].active')?.dataset.ratePick) || null;
    if (!rating) { toast('Elige una nota del 1 al 10.'); return; }
    try { await patchGame(rs.dataset.rateSave, { rating, review: box.querySelector('[data-rate-text]').value.trim() }); $('#quick-dialog').close(); toast(`Nota guardada: ${rating}/10`); } catch (err) { toast(err.message); }
    return;
  }
  const lk = e.target.closest('[data-long-keep]'); if (lk) return saveStoppedSession(lk.dataset.longKeep, Number(lk.dataset.minutes));
  const sd = e.target.closest('[data-session-delete]');
  if (sd) {
    const g = games.find(x => x.id === sd.dataset.sessionDelete), i = Number(sd.dataset.index); if (!g) return;
    if (sd.dataset.confirm !== '1') { sd.dataset.confirm = '1'; sd.textContent = '¿Seguro?'; sd.classList.add('danger-outline'); return; }
    try { await patchGame(g.id, { playSessions: (g.playSessions || []).filter((_, k) => k !== i) }); toast('Sesión borrada.'); } catch (err) { toast(err.message); }
  }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-long-session]'); if (!f) return; e.preventDefault();
  const m = Number(f.elements.minutes.value); if (!Number.isInteger(m) || m < 1 || m > 1440) { toast('Escribe entre 1 y 1440 minutos.'); return; }
  saveStoppedSession(f.dataset.longSession, m);
});
// Reloj en vivo con segundos para las sesiones activas.
setInterval(() => document.querySelectorAll('[data-play-clock]').forEach(el => { el.textContent = clock(Date.now() - new Date(el.dataset.playClock).getTime()); }), 1000);
