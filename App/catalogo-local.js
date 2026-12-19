// La copia de consulta solo contiene fichas. Nunca se envía al servidor como una colección.
const catalogoLocal = (() => {
  'use strict';
  const el = id => document.getElementById(id);
  const root = document.documentElement;
  const status = el('catalog-status-local');
  const retry = el('catalog-retry');
  const toggle = el('catalog-toggle');
  const format = new Intl.DateTimeFormat('es', { dateStyle:'medium', timeStyle:'short' });
  const dbName = 'snes-manager-catalogo';
  const changes = typeof BroadcastChannel === 'function' ? new BroadcastChannel(dbName) : null;
  let render, current, savedAt, disabled = false, storageFailed = false;
  let state, version = 0, busy = false, shell = false;
  const valid = data => Array.isArray(data?.games) && data.games.every(g =>
    typeof g?.id === 'string' && g.id && typeof g.title === 'string' && typeof g.platform === 'string');

  // La preferencia de borrado y los datos comparten una sola transacción, incluso entre pestañas.
  function local(action, value) {
    return new Promise((resolve,reject) => {
      const open = indexedDB.open(dbName,1);
      open.onupgradeneeded = () => open.result.createObjectStore('catalogo');
      open.onerror = () => reject(open.error);
      open.onblocked = () => reject(new Error('Almacenamiento ocupado'));
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('catalogo', action === 'read' ? 'readonly' : 'readwrite');
        const store = tx.objectStore('catalogo');
        const get = store.get('ultima');
        let result;
        get.onsuccess = () => {
          result = get.result;
          if (action === 'clear') result = {disabled:true};
          else if (action === 'enable' || (action === 'save' && !result?.disabled)) result = value;
          else return;
          store.put(result,'ultima');
        };
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error);
        db.close();
      };
    });
  }

  const edits = [
    '#add-open','#empty-add','#export-btn','#playing-start','#game-form [type=submit]',
    '#catalog-search-button','[data-menu]','[data-copy-edit]','[data-studio]','[data-queue-open]',
    '[data-cal-open]','[data-play-start]','[data-play-stop]','[data-play-manual]','[data-session-delete]',
    '[data-dc-play]','[data-dc-prepare]','[data-dup-keep]','[data-dup-merge]','[data-dup-edition]',
    '[data-scan-file]','[data-scan-recrop]','[data-tag-add]','[data-tag-remove]','[data-case-type]',
    '[data-case-color]','[data-rate-open]','[data-enrich]','[data-external-load]','[data-manual-search]',
    '[data-repick-open]','[data-trophies] button','[data-trophy-batch]','[data-review] :is(input,button,textarea,select)',
    '[data-ficha] :is(input,textarea,select)','[data-crit-add]','[data-similar-add]','[data-similar-del]',
    '#quick-dialog button:not(.close-button,[data-quick-close],[data-quick-details])',
    '#studio-dialog button:not(.close-button)','#scan-dialog button:not(.close-button)'
  ].join(',');
  function lock(node) {
    if (node.nodeType !== 1) return;
    function disable(control) {
      if (control.disabled) return;
      if (control.hasAttribute('data-locked')) {
        if ('disabled' in control) control.disabled = true;
        return;
      }
      control.setAttribute('data-locked','');
      control.setAttribute('inert','');
      if ('disabled' in control) control.disabled = true;
    }
    if (node.matches(edits)) disable(node);
    node.querySelectorAll(edits).forEach(disable);
  }
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') {
        if (record.target.matches(edits)) lock(record.target);
      } else record.addedNodes.forEach(lock);
    }
  });
  function setState(next) {
    if (state === next) return;
    state = next;
    const readonly = next !== 'online';
    observer.disconnect();
    if (readonly) {
      lock(document.body);
      observer.observe(document.body,{subtree:true,childList:true,attributeFilter:['disabled']});
    } else {
      document.querySelectorAll('[data-locked]').forEach(node => {
        node.removeAttribute('data-locked');
        node.removeAttribute('inert');
        if ('disabled' in node) node.disabled = false;
      });
    }
  }
  function message() {
    const online = state === 'online';
    root.dataset.catalog = state;
    root.toggleAttribute('data-no-catalog', !current);
    if (!current) document.querySelectorAll('.nav-count').forEach(n => n.textContent = '—');
    const label = online ? 'En línea' : state === 'loading' ? 'Conectando…' :
      state === 'invalid' ? 'Catálogo no disponible' : 'Sin conexión';
    el('library-status').textContent = label;
    el('connection-label').textContent = label;
    const stamp = savedAt ? 'Copia local del ' + format.format(savedAt) : '';
    let detail;
    if (state === 'loading') detail = 'Cargando biblioteca…';
    else if (!online && !current) detail = 'No hay copia local disponible. Conéctate al servidor para cargar la biblioteca.';
    else if (!online) detail = 'Solo lectura · ' + (stamp && !storageFailed ? stamp : 'Datos de esta sesión') +
      '. Las imágenes y los manuales pueden requerir conexión.';
    else if (storageFailed) detail = 'No se pudo actualizar la copia local. Revisa el espacio y los permisos del navegador.';
    else if (disabled) detail = 'Copia local desactivada en este navegador.';
    else detail = stamp || 'Guardando la copia local…';
    if (online && !disabled && !shell) detail += ' · Apertura sin conexión aún no disponible.';
    status.textContent = label + ' · ' + detail;
    retry.disabled = busy;
    retry.textContent = online ? 'Actualizar' : 'Reintentar';
    toggle.hidden = disabled ? !online : !savedAt;
    toggle.textContent = disabled ? 'Guardar en este dispositivo' : 'Borrar copia';
  }
  async function remember(games,fromServer = false) {
    // Una edición confirmada invalida una lectura que hubiera comenzado antes.
    if (!fromServer && busy) { ++version; busy = false; message(); }
    current = games;
    if (disabled) return;
    try {
      const result = await local('save',{games,savedAt:Date.now()});
      savedAt = result.savedAt;
      disabled = !!result.disabled;
      storageFailed = false;
    } catch { storageFailed = true; }
    message();
  }
  function clearView() {
    disabled = true;
    savedAt = undefined;
    storageFailed = false;
    if (state !== 'online') {
      current = null;
      document.querySelectorAll('dialog[open]').forEach(d => d.close());
      render([]);
    }
    message();
  }
  toggle.onclick = async () => {
    toggle.disabled = true;
    try {
      if (!disabled) {
        if (!confirm('¿Borrar la copia local y desactivar el guardado en este navegador? La biblioteca del servidor se conserva.')) return;
        await local('clear');
        clearView();
        changes?.postMessage('clear');
      } else if (state === 'online' && current) {
        const result = await local('enable',{games:current,savedAt:Date.now()});
        disabled = storageFailed = false;
        savedAt = result.savedAt;
        changes?.postMessage('enable');
      }
    } catch { alert('No se pudo cambiar la copia. Revisa el almacenamiento del navegador.'); }
    finally { toggle.disabled = false; message(); }
  };
  if (changes) changes.onmessage = e => {
    if (e.data === 'clear') clearView();
    if (e.data === 'enable') { disabled = false; sync(); }
  };

  async function readServer(url,ms) {
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(),ms);
    try {
      const response = await fetch(url,{cache:'no-store',signal:control.signal});
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return await response.json();
    } finally { clearTimeout(timer); }
  }
  async function fallback(id, reason) {
    let copy;
    if (!current) {
      try { copy = await local('read'); }
      catch { storageFailed = true; }
    }
    if (version !== id) return;
    if (copy?.disabled) disabled = true;
    if (valid(copy) && Number.isFinite(copy.savedAt)) {
      current = copy.games;
      savedAt = copy.savedAt;
    }
    setState(reason);
    if (copy && current) render(current);
    message();
  }
  async function sync() {
    const id = ++version;
    busy = true;
    message();
    try {
      let data;
      try { data = await readServer('/api/games',8000); }
      catch (error) { return await fallback(id, error instanceof TypeError || error.name === 'AbortError' ? 'offline' : 'invalid'); }
      if (id !== version) return;
      if (!valid(data)) return await fallback(id,'invalid');
      const reconnect = state !== 'online' && state !== 'loading';
      setState('online');
      current = data.games;
      render(current,reconnect);
      await remember(current,true);
    } finally {
      if (id === version) { busy = false; message(); }
    }
  }
  async function check() {
    if (busy || document.hidden) return;
    if (state !== 'online') return sync();
    const id = version;
    try { if (!(await readServer('/api/health',3500)).ok) throw new Error(); }
    catch { if (id === version) await fallback(id,'offline'); }
  }
  async function request(url, options = {}) {
    if (state !== 'online' && (state !== 'loading' || (options.method || 'GET') !== 'GET'))
      throw new Error('Solo lectura. Vuelve a conectar el servidor.');
    const id = version;
    try { return await fetch(url,options); }
    catch (err) {
      if (state === 'online' && id === version && err.name !== 'AbortError') await fallback(id,'offline');
      throw err;
    }
  }
  function start(onData) {
    render = onData;
    setState('loading');
    retry.onclick = sync;
    window.addEventListener('offline', () => { busy = false; fallback(++version,'offline'); });
    window.addEventListener('online',sync);
    window.addEventListener('pageshow',e => { if (e.persisted) check(); });
    document.addEventListener('visibilitychange',check);
    setInterval(check,15000);
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then(() => { shell = true; message(); });
    }
    sync();
  }
  return {start,sync,request,remember,get online(){return state === 'online';}};
})();
