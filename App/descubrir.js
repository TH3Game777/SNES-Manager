// Estadísticas y descubrimiento (vista "¿Qué juego hoy?"): tiempo jugado, juegos sin tocar y una ruleta
// que elige qué jugar para combatir la parálisis por exceso de opciones.
// Usa globales de app.js (games, esc, $, toast, playMinutes, formatPlaytime, patchGame, showGameDetails, gameThumbnailUrl, readPhysicalAssets).

const discover = { platform: '', onlyUntouched: true, onlyPhysical: false, skipRecent: true, rejected: new Set(), wheel: [], spinning: false, angle: 0, result: null };
const untouched = g => !playMinutes(g) && !(g.playSessions || []).length && g.status !== 'Terminado';

function discoverStats() {
  const total = games.length, physical = games.filter(g => g.format === 'Físico').length;
  const minutes = games.reduce((n, g) => n + playMinutes(g), 0);
  const finished = games.filter(g => g.status === 'Terminado').length, never = games.filter(untouched).length;
  const printed = games.filter(g => Object.values(readPhysicalAssets(g)).includes('printed')).length;
  const scanned = games.filter(g => Object.keys(g.scans || {}).length).length;
  const byPlatform = [...games.reduce((m, g) => m.set(g.platform, (m.get(g.platform) || 0) + playMinutes(g)), new Map())].filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]);
  const top = [...games].filter(g => playMinutes(g) > 0).sort((a, b) => playMinutes(b) - playMinutes(a)).slice(0, 5);
  const since = Date.now() - 30 * 86400000;
  const last30 = games.reduce((n, g) => n + (g.playSessions || []).filter(s => new Date(s.endedAt || s.startedAt).getTime() >= since).reduce((k, s) => k + (Number(s.minutes) || 0), 0), 0);
  return { total, physical, minutes, finished, never, printed, scanned, byPlatform, top, last30 };
}
function bars(rows, fmt) {
  const max = Math.max(1, ...rows.map(r => r[1]));
  return rows.length ? `<div class="dc-bars">${rows.map(([label, v, id]) => `<div class="dc-bar" ${id ? `data-details="${esc(id)}" role="button" tabindex="0"` : ''}><span>${esc(label)}</span><i style="width:${(v / max) * 100}%"></i><b>${esc(fmt(v))}</b></div>`).join('')}</div>` : '<p class="studio-hint">Aún no hay sesiones registradas. Usa el cronómetro en “Jugando ahora”.</p>';
}
function wheelPool() {
  const week = Date.now() - 7 * 86400000, recent = g => (g.playSessions || []).some(s => new Date(s.endedAt || s.startedAt).getTime() >= week);
  return games.filter(g => (!discover.platform || g.platform === discover.platform) && (!discover.onlyUntouched || untouched(g)) && (!discover.onlyPhysical || g.format === 'Físico') && (!discover.skipRecent || !recent(g)) && !discover.rejected.has(g.id) && !g.playTimerStartedAt);
}
function pickWheel() {
  const pool = wheelPool(), picked = [];
  const copy = [...pool]; while (copy.length && picked.length < 10) picked.push(copy.splice(Math.floor(Math.random() * copy.length), 1)[0]);
  discover.wheel = picked; discover.result = null; discover.angle = 0;
}
// Botones para aceptar la sugerencia: empezar ya (cronómetro + Jugando ahora) o solo dejarla lista en Jugando ahora.
function acceptButtons(id) {
  return `<button type="button" class="primary-button" data-dc-play="${esc(id)}">▶ Aceptar y empezar a jugar</button><button type="button" class="secondary-button dc-secondary" data-dc-prepare="${esc(id)}">Llevar a Jugando ahora</button><button type="button" class="secondary-button dc-secondary" data-details="${esc(id)}">Ver ficha</button>`;
}
// Abre Jugando ahora con la consola y el juego ya elegidos (sin iniciar el cronómetro).
function prepareInPlaying(g) {
  setView('playing');
  const ps = $('#playing-platform'); if (ps) { ps.value = g.platform; renderPlayingNow(); }
  const gs = $('#playing-game'); if (gs) { gs.value = g.id; gs.dispatchEvent(new Event('change')); }
  const s = $('#playing-search'); if (s) s.value = g.title;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function renderDiscover() {
  const root = $('#discover-root'); if (!root) return;
  if (!discover.wheel.length || discover.wheel.some(g => !games.includes(g))) pickWheel();
  const s = discoverStats(), platforms = [...new Set(games.map(g => g.platform))].sort((a, b) => a.localeCompare(b, 'es'));
  const tile = (v, l) => `<div class="dc-tile"><strong>${esc(String(v))}</strong><span>${esc(l)}</span></div>`;
  const forgotten = games.filter(untouched).filter(g => !discover.platform || g.platform === discover.platform).sort(() => Math.random() - 0.5).slice(0, 8);
  const r = discover.result;
  root.innerHTML = `
    <section class="dc-card"><div class="picker-head"><div><span class="stat-label">RULETA</span><h2>Que decida la suerte</h2></div><span class="picker-symbol">◎</span></div>
      <div class="dc-wheel-controls"><select data-dc="platform"><option value="">Cualquier consola</option>${platforms.map(p => `<option ${discover.platform === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
        <label class="studio-check"><input type="checkbox" data-dc-check="onlyUntouched" ${discover.onlyUntouched ? 'checked' : ''}> Solo juegos sin tocar</label>
        <label class="studio-check"><input type="checkbox" data-dc-check="skipRecent" ${discover.skipRecent ? 'checked' : ''}> Evitar lo jugado esta semana</label>
        <label class="studio-check"><input type="checkbox" data-dc-check="onlyPhysical" ${discover.onlyPhysical ? 'checked' : ''}> Solo físicos</label></div>
      ${discover.wheel.length ? `<div class="dc-wheel-wrap"><canvas id="dc-wheel" width="420" height="420"></canvas><i class="dc-pointer"></i></div>
      <div class="dc-actions"><button type="button" class="primary-button" data-dc-spin ${discover.spinning ? 'disabled' : ''}>◎ Girar la ruleta</button><button type="button" class="secondary-button dc-secondary" data-dc-shuffle>Otros juegos</button></div>` : '<p class="studio-hint">No hay juegos con estos filtros.</p>'}
      ${r ? `<div class="dc-result"><img src="${esc(gameThumbnailUrl(r) || '')}" alt="" onerror="this.remove()"><div><span class="result-label">✳ HOY TOCA</span><h3>${esc(r.title)}</h3><p>${esc(r.platform)} · ${esc(r.format)}${r.genre ? ` · ${esc(r.genre)}` : ''}</p><div class="dc-actions">${acceptButtons(r.id)}<button type="button" class="secondary-button dc-secondary" data-dc-reject="${esc(r.id)}">Hoy no, otro</button></div></div></div>` : ''}
    </section>
    <section class="dc-card"><div class="picker-head"><div><span class="stat-label">TU ARCHIVO EN NÚMEROS</span><h2>Estadísticas</h2></div></div>
      <div class="dc-tiles">${tile(s.total, 'copias')}${tile(s.physical, 'físicas')}${tile(formatPlaytime(s.minutes), 'jugadas en total')}${tile(formatPlaytime(s.last30), 'últimos 30 días')}${tile(s.finished, 'terminados')}${tile(s.never, 'sin tocar')}${tile(s.printed, 'con piezas impresas')}${tile(s.scanned, 'con escaneos')}</div>
      <div class="dc-cols"><div><span class="stat-label">MÁS JUGADOS</span>${bars(s.top.map(g => [g.title, playMinutes(g), g.id]), formatPlaytime)}</div><div><span class="stat-label">TIEMPO POR CONSOLA</span>${bars(s.byPlatform, formatPlaytime)}</div></div>
    </section>
    <section class="dc-card"><div class="picker-head"><div><span class="stat-label">TE ESTÁN ESPERANDO</span><h2>Juegos sin tocar</h2></div><span class="material-count">${s.never} en total</span></div>
      <div class="dc-forgotten">${forgotten.map(g => `<button type="button" class="dc-forgot" data-details="${esc(g.id)}">${gameThumbnailUrl(g) ? `<img src="${esc(gameThumbnailUrl(g))}" alt="" loading="lazy" onerror="this.remove()">` : '<span class="sc-noimg">▧</span>'}<span>${esc(g.title)}</span><small>${esc(g.platform)}</small></button>`).join('') || '<p class="studio-hint">¡Has tocado todos tus juegos!</p>'}</div>
    </section>`;
  drawWheel();
}
const WHEEL_COLORS = ['#74d9f5', '#f1ae78', '#9be3b0', '#c9a7f5', '#f5d76e', '#f29bb5', '#8fb8ff', '#ffb38a', '#7fe0c9', '#e0c27f'];
function drawWheel() {
  const cv = $('#dc-wheel'); if (!cv) return;
  const ctx = cv.getContext('2d'), n = discover.wheel.length, R = cv.width / 2, step = (Math.PI * 2) / n;
  ctx.clearRect(0, 0, cv.width, cv.height); ctx.save(); ctx.translate(R, R); ctx.rotate(discover.angle);
  discover.wheel.forEach((g, i) => {
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R - 4, i * step, (i + 1) * step); ctx.closePath();
    ctx.fillStyle = WHEEL_COLORS[i % WHEEL_COLORS.length]; ctx.fill(); ctx.strokeStyle = '#0d141b'; ctx.lineWidth = 2; ctx.stroke();
    ctx.save(); ctx.rotate(i * step + step / 2); ctx.textAlign = 'right'; ctx.fillStyle = '#102933'; ctx.font = '700 13px Manrope, Arial, sans-serif';
    const t = g.title.length > 24 ? `${g.title.slice(0, 23)}…` : g.title; ctx.fillText(t, R - 16, 4); ctx.restore();
  });
  ctx.restore(); ctx.beginPath(); ctx.arc(R, R, 26, 0, Math.PI * 2); ctx.fillStyle = '#0d141b'; ctx.fill(); ctx.strokeStyle = '#74d9f5'; ctx.lineWidth = 3; ctx.stroke();
}
// El juego ganador es el sector que queda bajo el puntero (arriba, en -90°).
function wheelWinner(angle, n) { const step = (Math.PI * 2) / n, a = ((-Math.PI / 2 - angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2); return Math.floor(a / step) % n; }
function spinWheel() {
  if (discover.spinning || !discover.wheel.length) return;
  discover.spinning = true; discover.result = null;
  const n = discover.wheel.length, target = Math.floor(Math.random() * n), step = (Math.PI * 2) / n;
  // Ángulo final para que el centro del sector elegido quede bajo el puntero, más 5 vueltas completas.
  const final = -Math.PI / 2 - (target * step + step / 2) - Math.PI * 2 * 5 - (Math.random() - 0.5) * step * 0.6;
  const start = discover.angle, t0 = performance.now(), dur = 4200, btn = $('[data-dc-spin]'); if (btn) btn.disabled = true;
  const frame = now => {
    const t = Math.min(1, (now - t0) / dur), ease = 1 - Math.pow(1 - t, 4);
    discover.angle = start + (final - start) * ease; drawWheel();
    if (t < 1) return requestAnimationFrame(frame);
    discover.spinning = false; discover.result = discover.wheel[wheelWinner(discover.angle, n)]; renderDiscover();
  };
  requestAnimationFrame(frame);
}
document.addEventListener('click', async e => {
  if (e.target.closest('[data-dc-spin]')) return spinWheel();
  if (e.target.closest('[data-dc-shuffle]')) { pickWheel(); return renderDiscover(); }
  const play = e.target.closest('[data-dc-play]');
  if (play) { const g = games.find(x => x.id === play.dataset.dcPlay); if (!g) return; try { await patchGame(g.id, { playTimerStartedAt: new Date().toISOString(), ...(g.status === 'Pendiente' ? { status: 'Jugando' } : {}) }); toast(`¡A jugar! Cronómetro iniciado · ${g.title}`); discover.result = null; pickWheel(); setView('playing'); window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (err) { toast(err.message); } return; }
  const prep = e.target.closest('[data-dc-prepare]'); if (prep) { const g = games.find(x => x.id === prep.dataset.dcPrepare); if (g) prepareInPlaying(g); return; }
  const rej = e.target.closest('[data-dc-reject]'); if (rej) { discover.rejected.add(rej.dataset.dcReject); pickWheel(); renderDiscover(); setTimeout(spinWheel, 150); }
});
document.addEventListener('change', e => {
  if (e.target.matches('[data-dc="platform"]')) { discover.platform = e.target.value; pickWheel(); renderDiscover(); }
  if (e.target.matches('[data-dc-check]')) { discover[e.target.dataset.dcCheck] = e.target.checked; pickWheel(); renderDiscover(); }
});
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.dc-bar[data-details]')) { e.preventDefault(); e.target.click(); } });
