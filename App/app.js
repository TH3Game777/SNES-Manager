const cabinetArtwork = window.CONSOLE_ARTWORK || {};
const platforms = Object.keys(cabinetArtwork);
const cabinetPortablePlatforms = ['Game Boy Advance','PS Vita'];
const cabinetAssetVersion = 'web-1'; // súbelo solo si cambian las imágenes del mueble
const fold = (s='') => String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLocaleLowerCase('es');
const physicalParts = [['front','Portada frontal'],['spine','Lomo'],['back','Contraportada'],['wrap','Carátula desplegada'],['disc','Etiqueta de disco'],['cartridge','Etiqueta de cartucho'],['cassette','Etiqueta de cassette'],['manual','Manual'],['inserts','Insertos']];
const physicalStates = [['pending','Por conseguir'],['unavailable','No he podido encontrar el archivo'],['saved','Archivo guardado'],['partial','Parcialmente reconstruido'],['printed','Impreso / listo']];
const catalogPlatformAliases={'Family':['family computer','famicom'],'NES':['nintendo entertainment system','nes'],'SNES':['super nintendo entertainment system','super nintendo','snes'],'Nintendo 64':['nintendo 64','n64'],'PS1':['playstation','playstation 1','ps1'],'PS2':['playstation 2','ps2'],'PS3':['playstation 3','ps3'],'PS4':['playstation 4','ps4'],'Xbox':['xbox'],'Xbox 360':['xbox 360'],'Nintendo Wii':['wii','nintendo wii'],'Nintendo Wii U':['wii u','nintendo wii u','wiiu'],'GameCube':['gamecube','nintendo gamecube'],'Game Boy Advance':['game boy advance','gba'],'PS Vita':['playstation vita','ps vita']};
let games = [];
let activeView = 'collection';
let activePlatform = '';
let catalogMatches = [];
let editingGameId = null;
const randomOrder = new Map();
const $ = (s) => document.querySelector(s);
const esc = (s='') => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function platformMark(name){const files={'NES':'NES.png','SNES':'SNES.png','Nintendo 64':'Nintendo 64.png','PS1':'PS1.png','PS2':'PS2.png','PS3':'PS3.png','PS4':'PS4.png','Xbox':'xbox.jpeg','Xbox 360':'xbox 360.png','Nintendo Wii':'Wii.png','Nintendo Wii U':'Wii_U-Logo.wine.png','GameCube':'gamecube.png'};const file=files[name];return file?`<img src="/logos/${encodeURIComponent(file)}" alt="Logo ${esc(name)}">`:`<span class="platform-monogram" aria-hidden="true">${esc(name.slice(0,4).toUpperCase())}</span>`;}
const toast = (message) => { const el=$('#toast'); el.textContent=message; el.classList.add('show'); setTimeout(()=>el.classList.remove('show'),2300); };
const readPhysicalAssets = (g) => { try{return typeof g?.physicalAssets==='string'?JSON.parse(g.physicalAssets):g?.physicalAssets||{};}catch{return{};} };
const auroraBoxParts = ['front','spine','back','wrap'];
function physicalAssetsForDisplay(game){const assets={...readPhysicalAssets(game)};const hasAuroraBoxart=game?.platform==='Xbox 360'&&Boolean(game.auroraAssets?.cover?.url||game.auroraAssets?.covers?.length);if(hasAuroraBoxart)for(const key of auroraBoxParts)if(!assets[key]||assets[key]==='pending')assets[key]='saved';return assets;}
const gameCoverUrl = (g) => g?.auroraAssets?.cover?.url || g?.coverUrl || g?.wiiArt?.front || g?.wiiCover || '';
// En la biblioteca manda el escaneo de tu copia impresa (coleccion.js); si no hay, la portada original.
const gameThumbnailUrl = (game) => (typeof scanUrl === 'function' && scanUrl(game, 'front')) || game?.auroraAssets?.thumb || game?.auroraAssets?.front?.[0]?.url || gameCoverUrl(game);
function auroraArtworkPanel(game){const art=game.auroraAssets;if(!art)return '';const cards=[];for(const [key,label] of [['covers','Carátula completa'],['background','Fondo'],['icon','Icono'],['banner','Banner'],['slot','Vista de ranura'],['screenshots','Captura']]){(art[key]||[]).forEach((item,index)=>cards.push(`<a class="aurora-art-card" href="${esc(item.url)}" target="_blank" rel="noopener"><img src="${esc(item.url)}" alt="${esc(label)} de ${esc(game.title)}" loading="lazy"><span><b>${esc(key==='screenshots'?`${label} ${index+1}`:index?`${label} ${index+1}`:label)}</b><small>${item.width} × ${item.height}</small></span></a>`));}if(!cards.length)return '';return `<section class="aurora-artwork"><div class="aurora-artwork-head"><div><span class="preview-kicker">XBOX 360 · TITLE ID ${esc(art.titleId)}</span><h3>Imágenes de Aurora</h3></div><span class="aurora-artwork-count">${cards.length} imágenes</span></div><div class="aurora-art-grid">${cards.join('')}</div></section>`;}
function physicalAssetsPanel(game){const recorded=readPhysicalAssets(game),assets=physicalAssetsForDisplay(game);const hasAuroraBoxart=game?.platform==='Xbox 360'&&Boolean(game.auroraAssets?.cover?.url||game.auroraAssets?.covers?.length);const entries=physicalParts.map(([key,label])=>{const state=assets[key]||'pending';const fromAurora=hasAuroraBoxart&&auroraBoxParts.includes(key)&&(!recorded[key]||recorded[key]==='pending');const stateLabel=fromAurora?'Archivo Aurora':physicalStates.find(x=>x[0]===state)?.[1]||'Por conseguir';return `<div class="material-row"><span>${esc(label)}</span><b class="material-state state-${esc(state)}">${esc(stateLabel)}</b></div>`;});const printed=Object.values(assets).filter(s=>s==='printed').length;const stored=Object.values(assets).filter(s=>s==='saved'||s==='partial'||s==='printed').length;const total=physicalParts.length;const note=hasAuroraBoxart?'La carátula completa de Aurora incluye portada, lomo y contraportada en un mismo archivo, que también queda registrado como carátula desplegada.':game?.wiiArt?.has?.full?`La carátula completa de GameTDB incluye portada, lomo y contraportada en un mismo archivo, que también queda registrado como carátula desplegada${game.wiiArt.has.disc?'; la imagen del disco también está guardada':''}.`:'Controla por separado lo pendiente, lo que no has podido localizar, los archivos guardados y cada pieza impresa.';return `<section class="physical-assets"><div class="physical-assets-head"><div><span class="preview-kicker">${esc(game.platform)} · ${esc(game.edition||game.region||'Standard')}</span><h3>Materiales y piezas</h3></div><span class="material-count">${stored}/${total} reunidos · ${printed} impresos</span></div><p class="physical-assets-note">${note}</p><div class="material-grid">${entries.join('')}</div><div class="material-buttons"><button type="button" class="secondary-button material-edit" data-copy-edit="${game.id}">Actualizar materiales</button><button type="button" class="primary-button material-edit" data-studio="${game.id}">Diseñar e imprimir ↗</button></div><div class="material-files" data-material-files="${game.id}">Buscando archivos de esta copia…</div></section>`;}
async function loadMaterialFiles(game){const box=$(`[data-material-files="${CSS.escape(game.id)}"]`);if(!box)return;if(!catalogoLocal.online){box.textContent='Conéctate para consultar los archivos de esta copia.';return;}try{const result=await api(`/api/games/${encodeURIComponent(game.id)}/materials`);if(!result.files.length){const note=game.auroraAssets?.cover?'El boxart de Aurora ya está vinculado arriba. No hay archivos locales adicionales en esta carpeta.':'Sin archivos todavía.';box.innerHTML=`<small>${note} Carpeta esperada: <code>${esc(result.folder)}</code></small>`;return;}box.innerHTML=`<div class="material-file-grid">${result.files.map(file=>file.type==='image'?`<a class="material-file image-file" href="${esc(file.url)}" target="_blank" rel="noopener"><img src="${esc(file.url)}" alt="${esc(file.name)}" loading="lazy"><span>${esc(file.path)}</span></a>`:`<a class="material-file pdf-file" href="${esc(file.url)}" target="_blank" rel="noopener"><b>PDF</b><span>${esc(file.path)}</span></a>`).join('')}</div>`;}catch{box.textContent='No se pudieron leer los archivos de esta copia.';}}
function renderPhysicalEditor(assets={}){$('#physical-assets-fields').innerHTML=physicalParts.map(([key,label])=>`<label>${esc(label)}<select data-physical-part="${key}">${physicalStates.map(([value,text])=>`<option value="${value}" ${assets[key]===value?'selected':''}>${esc(text)}</option>`).join('')}</select></label>`).join('');}
function playMinutes(game){const logged=(game.playSessions||[]).reduce((n,s)=>n+(Number(s.minutes)||0),0);return logged+(game.playTimerStartedAt?Math.max(0,Math.floor((Date.now()-new Date(game.playTimerStartedAt).getTime())/60000)):0);}
function formatPlaytime(minutes){const h=Math.floor(minutes/60),m=minutes%60;return h?`${h} h ${m} min`:`${m} min`;}
function playtimePanel(game){const sessions=[...(game.playSessions||[])].sort((a,b)=>(b.endedAt||'').localeCompare(a.endedAt||'')).slice(0,5);const total=playMinutes(game);const timer=game.playTimerStartedAt;return `<section class="playtime-panel"><div class="playtime-head"><div><span class="preview-kicker">${esc(game.platform)} · ${esc(game.format)}</span><h3>Tiempo de juego</h3></div><strong>${formatPlaytime(total)}</strong></div>${timer?`<p class="timer-live">Sesión en curso · <span data-play-elapsed="${game.id}" data-start="${esc(timer)}">${formatPlaytime(Math.max(0,Math.floor((Date.now()-new Date(timer).getTime())/60000)))}</span></p>`:''}<div class="playtime-actions">${timer?`<button type="button" class="play-stop" data-play-stop="${game.id}">Terminar sesión</button>`:`<button type="button" class="play-start" data-play-start="${game.id}">Iniciar cronómetro</button>`}<button type="button" class="play-manual" data-play-manual="${game.id}">Añadir tiempo</button></div>${sessions.length?`<div class="playtime-history">${sessions.map(s=>`<div><span>${new Date(s.endedAt||s.startedAt).toLocaleDateString('es-CO',{year:'numeric',month:'short',day:'numeric'})}${s.note?` · ${esc(s.note)}`:''}</span><b>${formatPlaytime(Number(s.minutes)||0)}</b></div>`).join('')}</div>`:'<p class="playtime-empty">Aún no hay sesiones registradas.</p>'}</section>`;}

async function api(url, options={}) {
  const r = await catalogoLocal.request(url, { headers:{'Content-Type':'application/json'}, ...options });
  const data = await r.json(); if(!r.ok) throw new Error(data.error || 'No se pudo completar la acción.');
  // Las consultas que completan una ficha también pueden modificarla en el servidor.
  if(options.method==='POST' && /\/(enrich|external|achievements\/(import|xbox))$/.test(url) && data?.id){
    const i=games.findIndex(g=>g.id===data.id);
    if(i>=0){
      games[i]={...games[i],...data};
      await catalogoLocal.remember(games);
    }
  }
  return data;
}
function setView(view) {
  if(view==='collection') randomOrder.clear();
  activeView=view;
  document.querySelectorAll('.nav-item').forEach(n=>n.classList.toggle('active',n.dataset.view===view));
  $('#collection-view').classList.toggle('hidden',view!=='collection'); $('#suggestion-view').classList.toggle('hidden',view!=='suggestions'); $('#duplicate-view').classList.toggle('hidden',view!=='duplicates'); $('#playing-view').classList.toggle('hidden',view!=='playing'); $('#showcase-view')?.classList.toggle('hidden',view!=='showcase'); $('#trophies-view')?.classList.toggle('hidden',view!=='trophies');
  $('#crumb-title').textContent={collection:activePlatform||'MI COLECCIÓN',suggestions:'¿QUÉ JUEGO HOY?',duplicates:'JUEGOS REPETIDOS',playing:'JUGANDO AHORA',showcase:'VITRINA',trophies:'LOGROS Y TROFEOS'}[view];
  if(view==='collection') renderGames(); if(view==='suggestions'&&typeof renderDiscover==='function') renderDiscover(); if(view==='duplicates') renderDuplicates(); if(view==='playing') renderPlayingNow(); if(view==='showcase'&&typeof renderShowcase==='function') renderShowcase(); if(view==='trophies'&&typeof renderTrophyRoom==='function') renderTrophyRoom();
}
function cabinetTitleCount(platform){const titles=new Set(games.filter(g=>g.platform===platform).map(g=>String(g.title||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es')).filter(Boolean));return titles.size;}
function cabinetCountText(count){return `${count} ${count===1?'JUEGO':'JUEGOS'}`;}
function cabinetChoice(platform,placement=''){
  const count=cabinetTitleCount(platform),image=cabinetArtwork[platform];
  return `<button type="button" class="cabinet-choice ${placement}" data-cabinet-platform="${esc(platform)}" aria-label="Abrir cajón ${esc(platform)} · ${cabinetCountText(count).toLocaleLowerCase('es')}"><span class="cabinet-drawer-face"><img src="/console-art/${encodeURIComponent(image)}?v=${cabinetAssetVersion}" alt="" decoding="async"></span><span class="cabinet-count-plaque">${cabinetCountText(count)}</span></button>`;
}
function cabinetPortable(platform){
  const count=cabinetTitleCount(platform),image=cabinetArtwork[platform];
  return `<button type="button" class="cabinet-portable" data-cabinet-platform="${esc(platform)}" aria-label="Ver ${esc(platform)} · ${cabinetCountText(count).toLocaleLowerCase('es')}"><span class="cabinet-portable-art"><img src="/console-art/${encodeURIComponent(image)}?v=${cabinetAssetVersion}" alt="" decoding="async"></span><span class="cabinet-count-plaque portable-count-plaque">${cabinetCountText(count)}</span></button>`;
}
function renderCabinet(){
  const root=$('#console-cabinet');if(!root)return;
  root.innerHTML=`<div class="cabinet-portables">${cabinetPortablePlatforms.map(cabinetPortable).join('')}</div><div class="cabinet-case"><div class="cabinet-inner"><div class="cabinet-top-rail" aria-hidden="true"></div><div class="cabinet-drawer-row cabinet-row-three">${['Family','NES','SNES'].map(p=>cabinetChoice(p)).join('')}</div><div class="cabinet-double-row">${cabinetChoice('Nintendo 64','cabinet-double-n64')}${cabinetChoice('PS1','cabinet-double-ps1')}${cabinetChoice('PS2','cabinet-double-ps2')}${cabinetChoice('GameCube','cabinet-double-gamecube')}${cabinetChoice('Xbox','cabinet-double-xbox')}</div><div class="cabinet-drawer-row cabinet-row-three">${['Nintendo Wii','Xbox 360','PS3'].map(p=>cabinetChoice(p)).join('')}</div><div class="cabinet-drawer-row cabinet-row-wide">${['Nintendo Wii U','PS4'].map(p=>cabinetChoice(p)).join('')}</div><button type="button" class="cabinet-total" data-cabinet-platform="" aria-label="Ver todos los videojuegos de la biblioteca · ${games.length}"><span class="cabinet-total-label"><span>Total Videojuegos</span><span>en Biblioteca</span></span><strong>${games.length}</strong></button></div></div>`;
}
function openCabinet(platform,button){
  button.classList.add('drawer-opening');
  window.setTimeout(()=>{
    $('#search').value='';$('#format-filter').value='';$('#status-filter').value='';$('#sort-filter').value='random';
    applyPlatformFilter(platform);
    button.classList.remove('drawer-opening');$('#library-heading').scrollIntoView({behavior:'smooth',block:'start'});
  },170);
}
function applyPlatformFilter(platform){
  activePlatform=platform||'';
  document.querySelectorAll('.platform-item').forEach(b=>b.classList.toggle('selected',b.dataset.platform===activePlatform));
  setView('collection');$('#crumb-title').textContent=activePlatform||'MI COLECCIÓN';
}
function mountPlatforms() {
  $('#platform-list').innerHTML=platforms.map(p=>`<button class="platform-item ${activePlatform===p?'selected':''}" data-platform="${esc(p)}">${esc(p)}</button>`).join('');
  const options=platforms.map(p=>`<option>${esc(p)}</option>`).join('');
  document.querySelector('#game-form [name="platform"]').innerHTML=options;
  $('#catalog-platform-filter').insertAdjacentHTML('beforeend',platforms.map(p=>`<option value="${esc(p)}">${esc(p)}</option>`).join(''));
  $('#pick-platform').insertAdjacentHTML('beforeend',options);
  $('#playing-platform').insertAdjacentHTML('beforeend',platforms.map(p=>`<option value="${esc(p)}">${esc(p)}</option>`).join(''));
}
function updateStats() {
  const nt=$('#nav-trophies');if(nt)nt.textContent=games.reduce((n,g)=>n+(g.achievements?.list||[]).filter(x=>x.unlocked).length,0);
  const dupes=games.filter(g=>g.duplicateOf).length;
  $('#nav-total').textContent=games.length; $('#nav-dupes').textContent=dupes;
  $('#nav-playing').textContent=games.filter(g=>g.playTimerStartedAt).length;
}
function visibleGames() {
  const query=fold($('#search').value.trim());
  const format=$('#format-filter').value, status=$('#status-filter').value, sort=$('#sort-filter').value, tag=$('#tag-filter').value, material=$('#material-filter')?.value||'';
  const matOk=g=>{if(!material)return true;const pa=Object.values(readPhysicalAssets(g));if(material==='printed')return pa.includes('printed');if(material==='scanned')return Object.keys(g.scans||{}).length>0;return !pa.some(s=>s!=='pending')&&!Object.keys(g.scans||{}).length;};
  let list=games.filter(g=>(!activePlatform||g.platform===activePlatform)&&(!format||g.format===format)&&(!status||g.status===status)&&(!tag||(g.tags||[]).includes(tag))&&matOk(g)&&(!query||[g.title,g.platform,g.edition,g.genre,g.developer,g.summary,g.year,g.notes,...(g.tags||[])].map(fold).join(' ').includes(query)));
  if(sort==='title') list.sort((a,b)=>a.title.localeCompare(b.title,'es'));
  if(sort==='rating') list.sort((a,b)=>(b.rating||0)-(a.rating||0));
  if(sort==='recent') list.sort((a,b)=>(b.addedAt||'').localeCompare(a.addedAt||''));
  if(sort==='critics') list.sort((a,b)=>(b.igdb?.critics?.score??b.igdb?.total?.score??-1)-(a.igdb?.critics?.score??a.igdb?.total?.score??-1));
  if(sort==='played') list.sort((a,b)=>playMinutes(b)-playMinutes(a));
  if(sort==='unplayed') list.sort((a,b)=>(playMinutes(a)>0)-(playMinutes(b)>0)||a.title.localeCompare(b.title,'es'));
  // Aleatorio que se baraja de nuevo al abrir cada cajón. Los juegos ya jugados o terminados
  // reciben un pequeño retraso para que los olvidados aparezcan antes con más frecuencia.
  if(sort==='random'){const key=g=>{if(!randomOrder.has(g.id))randomOrder.set(g.id,Math.random()+(playMinutes(g)>0?0.35:0)+(g.status==='Terminado'?0.35:0));return randomOrder.get(g.id);};list.sort((a,b)=>key(a)-key(b));}
  return list;
}
let libraryCards={cards:[],cardHtml:null,shown:0},libraryObserver=null;
const LIBRARY_BATCH=48;
function appendLibraryCards(){
  const grid=$('#game-grid'),{cards,cardHtml,shown}=libraryCards;if(!cardHtml)return;
  grid.querySelector('.library-more')?.remove();
  const next=cards.slice(shown,shown+LIBRARY_BATCH);
  grid.insertAdjacentHTML('beforeend',next.map((c,k)=>cardHtml(c,shown+k)).join(''));
  grid.querySelectorAll('.cover img:not([data-bound])').forEach(img=>{img.dataset.bound='1';img.addEventListener('error',()=>{img.parentElement.classList.remove('has-cover');img.remove();});});
  libraryCards.shown+=next.length;
  if(libraryCards.shown<cards.length){
    grid.insertAdjacentHTML('beforeend',`<div class="library-more" style="grid-column:1/-1"><button type="button" class="secondary-button" data-library-more>Mostrar más (${cards.length-libraryCards.shown} restantes)</button></div>`);
    libraryObserver?.disconnect();
    if('IntersectionObserver' in window){libraryObserver=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){libraryObserver.disconnect();appendLibraryCards();}},{rootMargin:'600px'});libraryObserver.observe(grid.querySelector('.library-more'));}
  }
}
// Chips de los filtros activos, cada uno con su × para quitarlo.
function renderActiveFilters(){
  const box=$('#active-filters');if(!box)return;
  const chips=[];const add=(label,clear)=>chips.push({label,clear});
  if(activePlatform)add(`Consola: ${activePlatform}`,'platform');
  if($('#search').value.trim())add(`Búsqueda: “${$('#search').value.trim()}”`,'search');
  for(const [id,name] of [['format-filter','Formato'],['status-filter','Estado'],['material-filter','Materiales'],['tag-filter','Etiqueta']]){const el=$('#'+id);if(el?.value)add(`${name}: ${el.selectedOptions[0]?.textContent||el.value}`,id);}
  box.innerHTML=chips.map(c=>`<button type="button" class="filter-chip" data-clear-filter="${esc(c.clear)}">${esc(c.label)} ×</button>`).join('')+(chips.length>1?'<button type="button" class="filter-chip clear-all" data-clear-filter="all">Limpiar todo</button>':'');
  box.classList.toggle('hidden',!chips.length);
}
function clearFilter(which){
  const ids=['format-filter','status-filter','material-filter','tag-filter'];
  if(which==='platform'||which==='all'){activePlatform='';document.querySelectorAll('.platform-item').forEach(b=>b.classList.remove('selected'));$('#crumb-title').textContent='MI COLECCIÓN';}
  if(which==='search'||which==='all')$('#search').value='';
  for(const id of ids)if(which===id||which==='all'){const el=$('#'+id);if(el)el.value='';}
  saveLibraryPrefs();renderGames();
}
// Preferencias de filtros y orden en este navegador (el orden aleatorio se recalcula siempre).
function saveLibraryPrefs(){try{localStorage.setItem('snes-library-prefs',JSON.stringify(Object.fromEntries(['format-filter','status-filter','material-filter','tag-filter','sort-filter'].map(id=>[id,$('#'+id)?.value||'']))));}catch{}}
function loadLibraryPrefs(){try{const p=JSON.parse(localStorage.getItem('snes-library-prefs')||'{}');for(const [id,v] of Object.entries(p)){const el=$('#'+id);if(el&&v&&[...el.options].some(o=>o.value===v||o.textContent===v))el.value=v;}}catch{}}
function libraryGroupKey(g) { return `${g.title.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es')}|${g.year||''}`; }
function renderGames() {
  const list=visibleGames();const grouped=new Map();for(const g of list){const key=libraryGroupKey(g);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(g);}const cards=[...grouped.values()];$('#result-count').textContent=`(${cards.length} juegos · ${list.length} copias)`; $('#game-grid').innerHTML='';
  $('#empty-state').classList.toggle('hidden',games.length>0);
  if(!games.length) return;
  const cardHtml=(copies,i)=>{const g=copies[0];
    const statusClass=g.status==='Terminado'?'done':g.status==='Jugando'?'playing':'';
    const icon=['✦','◈','❋','✳','☼','◇'][i%6];
    const totalPlay=copies.reduce((sum,c)=>sum+playMinutes(c),0);
    const coverUrl=gameThumbnailUrl(g);return `<article class="game-card"><div class="cover cover-${i%6} ${coverUrl?'has-cover':''}">${coverUrl?`<img src="${esc(coverUrl)}" alt="Portada de ${esc(g.title)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-details="${g.id}">`:''}${g.igdb?.critics?.score!=null?`<span class="critic-badge" title="Crítica profesional (IGDB)">★ ${g.igdb.critics.score}</span>`:''}<span class="format-badge">${esc(g.format)}</span><button class="card-menu" data-menu="${g.id}" title="Opciones">···</button><span class="cover-glyph">${icon}</span><span class="cover-platform">${esc(g.platform.toUpperCase())}</span></div><div class="card-body"><div class="card-meta"><span>${esc(g.genre||g.edition||'SIN CLASIFICAR')}</span><span class="card-status ${statusClass}">${esc(g.status||'Pendiente')}</span></div><h3 class="card-title" title="${esc(g.title)}" data-details="${g.id}">${esc(g.title)}</h3><div class="card-submeta">${g.year?`<span>${esc(g.year)}</span>`:''}${g.developer?`<span>${esc(g.developer)}</span>`:''}${totalPlay?`<span class="card-playtime">◷ ${formatPlaytime(totalPlay)}</span>`:''}${[...new Set(copies.flatMap(c=>c.tags||[]))].slice(0,3).map(t=>`<span class="card-tag">#${esc(t)}</span>`).join('')}</div><div class="card-actions"><button type="button" class="detail-button" data-details="${g.id}">Ver ficha <span>↗</span></button><span class="rating">${g.rating?`★ ${esc(g.rating)}<span>/10</span>`:'Sin calificar'}</span></div><div class="platform-logos">${copies.map(c=>`<button type="button" class="platform-logo platform-${esc(c.platform.toLowerCase().replace(/[^a-z0-9]/g,''))}" data-copy-edit="${c.id}" title="Editar ${esc(c.platform)} · ${esc(c.format)}">${platformMark(c.platform)}<span class="platform-copy"><b>${esc(c.platform)}</b><small>${esc(c.format)}</small></span></button>`).join('')}</div></div></article>`;
  };
  // Se pintan por tandas al hacer scroll: la biblioteca abre rápido aunque tenga cientos de juegos.
  libraryCards={cards,cardHtml,shown:0};appendLibraryCards();
  renderActiveFilters();
  if(!list.length) $('#game-grid').innerHTML='<div class="empty-state" style="grid-column:1/-1"><h3>No encontramos resultados</h3><p>Prueba otra búsqueda o cambia los filtros.</p></div>';
}
function renderDuplicates() {
  if(typeof renderDuplicatesPro==='function')return renderDuplicatesPro();
  const dupes=games.filter(g=>g.duplicateOf); const groups=new Map();
  for(const d of dupes){const original=games.find(g=>g.id===d.duplicateOf);if(!original)continue;const key=original.id;if(!groups.has(key))groups.set(key,[original]);groups.get(key).push(d);}
  $('#duplicate-list').innerHTML=Array.from(groups.values()).map(group=>`<div class="duplicate-group"><div><h3>${esc(group[0].title)}</h3><p>${esc(group[0].platform)} · ${group.map(g=>`${esc(g.format)}${g.edition?' · '+esc(g.edition):''}`).join(' + ')}</p></div><span>${group.length} COPIAS REGISTRADAS</span></div>`).join('');
  $('#dupe-empty').classList.toggle('hidden',groups.size>0);
}
function renderPlayingNow(){
  const platformSelect=$('#playing-platform'),gameSelect=$('#playing-game');
  const selectedPlatform=platformSelect.value;
  const availablePlatforms=[...new Set(games.map(g=>g.platform))];
  [...platformSelect.options].forEach(option=>{if(option.value)option.disabled=!availablePlatforms.includes(option.value);});
  if(selectedPlatform&&!availablePlatforms.includes(selectedPlatform))platformSelect.value='';
  const currentPlatform=platformSelect.value;
  const previousGame=gameSelect.value;
  const copies=games.filter(g=>g.platform===currentPlatform).sort((a,b)=>a.title.localeCompare(b.title,'es'));
  gameSelect.innerHTML=`<option value="">${currentPlatform?(copies.length?'Selecciona un juego':'No tienes juegos en esta consola'):'Primero selecciona la consola'}</option>`+copies.map(g=>`<option value="${esc(g.id)}" ${g.playTimerStartedAt?'disabled':''}>${esc(g.title)} · ${esc(g.format)}${g.edition?` · ${esc(g.edition)}`:''}${g.playTimerStartedAt?' · En curso':''}</option>`).join('');
  gameSelect.disabled=!currentPlatform||!copies.some(g=>!g.playTimerStartedAt);
  if(copies.some(g=>g.id===previousGame&&!g.playTimerStartedAt))gameSelect.value=previousGame;
  $('#playing-start').disabled=!gameSelect.value||Boolean(games.find(g=>g.id===gameSelect.value)?.playTimerStartedAt);
  const active=games.filter(g=>g.playTimerStartedAt).sort((a,b)=>a.title.localeCompare(b.title,'es'));
  $('#playing-count').textContent=active.length;
  $('#active-play-sessions').innerHTML=active.length?active.map(g=>`<article class="active-session"><div class="active-session-cover">${gameThumbnailUrl(g)?`<img src="${esc(gameThumbnailUrl(g))}" alt="" loading="lazy">`:'◷'}</div><div class="active-session-info"><span>${esc(g.platform)} · ${esc(g.format)}</span><h3>${esc(g.title)}</h3><p>Tiempo de esta copia: <b>${formatPlaytime(playMinutes(g))}</b></p><div class="timer-live">En curso · <span data-play-elapsed="${esc(g.id)}" data-start="${esc(g.playTimerStartedAt)}">${formatPlaytime(Math.max(0,Math.floor((Date.now()-new Date(g.playTimerStartedAt).getTime())/60000)))}</span></div></div><button type="button" class="play-stop" data-play-stop="${esc(g.id)}">Terminar sesión</button></article>`).join(''):'<div class="playing-empty"><span>◷</span><h3>Aún no hay sesiones activas</h3><p>Selecciona una copia arriba y pulsa Iniciar cronómetro.</p></div>';
  renderPlayingSearchResults();
  if(typeof enhancePlaying==='function')enhancePlaying();
}
function renderPlayingSearchResults(){
  const input=$('#playing-search'),box=$('#playing-search-results');if(!input||!box)return;
  const query=input.value.trim().toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  if(query.length<2){box.innerHTML='';box.classList.add('hidden');return;}
  const platform=$('#playing-platform').value;
  const matches=games.filter(g=>{const title=g.title.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');return title.includes(query)&&(!platform||g.platform===platform);}).sort((a,b)=>a.title.localeCompare(b.title,'es')).slice(0,10);
  box.innerHTML=matches.length?matches.map(g=>`<button type="button" class="playing-search-result" role="option" data-playing-choice="${esc(g.id)}" ${g.playTimerStartedAt?'disabled':''}>${gameThumbnailUrl(g)?`<img src="${esc(gameThumbnailUrl(g))}" alt="" loading="lazy">`:'<span class="playing-result-cover">▧</span>'}<span><b>${esc(g.title)}</b><small>${esc(g.platform)} · ${esc(g.format)}${g.edition?` · ${esc(g.edition)}`:''}</small></span>${g.playTimerStartedAt?'<i>En curso</i>':'<i>Elegir</i>'}</button>`).join(''):'<div class="playing-search-empty">No hay coincidencias en esa consola.</div>';
  box.classList.remove('hidden');
}
function renderTagFilter(){const sel=$('#tag-filter');if(!sel)return;const current=sel.value,tags=[...new Set(games.flatMap(g=>g.tags||[]))].sort((a,b)=>a.localeCompare(b,'es'));sel.innerHTML='<option value="">Todas las etiquetas</option>'+tags.map(t=>`<option value="${esc(t)}">${esc(t)}</option>`).join('');sel.value=tags.includes(current)?current:'';sel.classList.toggle('hidden',!tags.length);}
function rerender(){ renderTagFilter(); updateStats(); renderCabinet(); renderGames(); if(activeView==='duplicates')renderDuplicates(); renderPlayingNow(); if(activeView==='showcase'&&typeof renderShowcase==='function')renderShowcase(); }
async function refresh() { await catalogoLocal.sync(); }
// Guarda un cambio y actualiza solo esa copia en memoria. Si cambia algo que afecta a los
// repetidos (título, consola, edición) se recarga la colección completa.
async function patchGame(id,patch){
  const updated=await api(`/api/games/${encodeURIComponent(id)}`,{method:'PATCH',body:JSON.stringify(patch)});
  const i=games.findIndex(g=>g.id===id),before=games[i];
  const affectsDuplicates=!before||['title','platform','edition'].some(k=>k in patch&&String(patch[k]??'').trim()!==String(before[k]??''));
  if(affectsDuplicates){await refresh();return updated;}
  games[i]={...updated,auroraAssets:before.auroraAssets};rerender();await catalogoLocal.remember(games);return games[i];
}
async function savePlaytime(game,patch,reopenDetail=true){await patchGame(game.id,patch);if(reopenDetail&&$('#detail-dialog').open){$('#detail-dialog').close();showGameDetails(game.id);}}
function openDialog(game=null) { const form=$('#game-form');editingGameId=game?.id||null;form.reset();$('#catalog-platform-options').classList.add('hidden');$('#catalog-preview').classList.add('hidden');$('#catalog-results').classList.add('hidden');$('#catalog-query').value='';$('#catalog-platform-filter').value='';$('#catalog-status').textContent='Se mostrarán portadas, plataformas y datos cuando estén disponibles.';$('#save-status').className='save-status hidden';$('#save-status').textContent='';$('#game-dialog h2').textContent=game?'Editar copia':'Añadir a tu archivo';$('#game-dialog .eyebrow').textContent=game?'ACTUALIZAR COLECCIÓN':'NUEVA ADQUISICIÓN';form.querySelector('[type="submit"]').innerHTML=game?'Guardar cambios <span>↗</span>':'Guardar juego <span>↗</span>';if(game){for(const key of ['title','platform','format','playerMode','maxPlayers','status','rating','edition','genre','location','notes','tags','coverUrl','year','releaseDate','developer','publisher','catalogId','catalogTitle','catalogSource','summary'])if(form.elements[key])form.elements[key].value=game[key]??'';if(game.catalogId&&!game.catalogTitle)form.elements.catalogTitle.value=game.title;}const physicalAssets=physicalAssetsForDisplay(game);form.elements.physicalAssets.value=JSON.stringify(physicalAssets);renderPhysicalEditor(physicalAssets);$('#game-dialog').showModal();form.elements.title.focus(); }
async function searchCatalog() {
  let q=$('#catalog-query').value.trim();const status=$('#catalog-status'),container=$('#catalog-results');const suffix=q.match(/\s+-\s+(.+)$/);if(suffix){const wanted=platforms.find(p=>p.toLocaleLowerCase('es')===suffix[1].trim().toLocaleLowerCase('es'));if(wanted){q=q.slice(0,suffix.index).trim();$('#catalog-platform-filter').value=wanted;}}
  if(q.length<2){status.textContent='Escribe al menos dos caracteres.';return;}
  status.textContent='Buscando coincidencias en IGDB…';container.classList.add('hidden');
  try{const data=await api(`/api/catalog/search?q=${encodeURIComponent(q)}`);catalogMatches=data.results;renderCatalogResults();}
  catch(err){status.textContent=err.message;}
}
function consoleMatches(game,consoleName){if(!consoleName)return true;const wanted=catalogPlatformAliases[consoleName]||[consoleName.toLowerCase()];const actual=(game.platforms||[]).map(p=>p.toLocaleLowerCase('es').replace(/[^a-z0-9]+/g,' ').trim());return actual.some(p=>wanted.includes(p));}
function renderCatalogResults(){const filter=$('#catalog-platform-filter').value,container=$('#catalog-results'),matches=catalogMatches.map((g,i)=>({g,i})).filter(x=>consoleMatches(x.g,filter));$('#catalog-status').textContent=matches.length?`${matches.length} resultado(s)${filter?` para ${filter}`:''}. Elige una ficha para revisar sus datos.`:`No hay resultados${filter?` para ${filter}`:''}. Prueba otra consola o escribe solo el título.`;container.innerHTML=matches.map(({g,i})=>`<button type="button" class="catalog-result" data-catalog-index="${i}">${g.cover?`<img src="${esc(g.cover)}" alt="Portada de ${esc(g.title)}" loading="lazy">`:'<span class="catalog-no-cover">▧</span>'}<span class="catalog-result-copy"><strong>${esc(g.title)}</strong><small>${esc([g.year,...g.genres].filter(Boolean).join(' · '))}</small><span class="platform-chips">${g.platforms.map(p=>`<i>${esc(p)}</i>`).join('')}</span></span><b>Revisar ficha <span>→</span></b></button>`).join('');container.classList.toggle('hidden',!matches.length);}function applyCatalogMatch(index) {
  const g=catalogMatches[index];if(!g)return;const form=$('#game-form');
  form.elements.title.value=g.title;form.elements.genre.value=g.genres.join(', ');form.elements.year.value=g.year||'';form.elements.releaseDate.value=g.releaseDate||'';form.elements.developer.value=g.developers.join(', ');form.elements.publisher.value=g.publishers.join(', ');form.elements.catalogId.value=String(g.id);form.elements.catalogTitle.value=g.title;form.elements.catalogSource.value='IGDB';form.elements.summary.value=g.summary||'';form.elements.coverUrl.value=g.cover||'';
  const aliases={family:['family computer','famicom'],nes:['nintendo entertainment system','nes'],snes:['super nintendo entertainment system','super nintendo','snes'],n64:['nintendo 64','n64'],ps1:['playstation'],ps2:['playstation 2'],ps3:['playstation 3'],ps4:['playstation 4'],xbox:['xbox'],xbox360:['xbox 360'],wii:['wii'],wiiu:['wii u','wiiu'],gamecube:['gamecube','nintendo gamecube'],gba:['game boy advance'],vita:['playstation vita','ps vita']};
  const mapping={'Family':'family','NES':'nes','SNES':'snes','Nintendo 64':'n64','PS1':'ps1','PS2':'ps2','PS3':'ps3','PS4':'ps4','Xbox':'xbox','Xbox 360':'xbox360','Nintendo Wii':'wii','Nintendo Wii U':'wiiu','GameCube':'gamecube','Game Boy Advance':'gba','PS Vita':'vita'};
  const norm=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const matches=Object.entries(mapping).filter(([label,key])=>g.platforms.some(p=>aliases[key].includes(norm(p))||norm(p)===norm(label))).map(([label])=>label);
  if(matches.length)form.elements.platform.value=matches[0];
  $('#catalog-platform-list').innerHTML=matches.map(p=>`<label><input type="checkbox" name="selectedPlatforms" value="${esc(p)}">${esc(p)}</label>`).join('');
  $('#catalog-platform-options').classList.toggle('hidden',matches.length<2);
  $('#catalog-preview').innerHTML=`<div class="preview-cover">${g.cover?`<img src="${esc(g.cover)}" alt="Portada de ${esc(g.title)}">`:'<span>PORTADA NO DISPONIBLE</span>'}</div><div class="preview-copy"><div class="preview-heading"><span class="preview-kicker">CATÁLOGO · IGDB</span><span class="catalog-ref">#${esc(g.id)}</span></div><h3>${esc(g.title)}</h3><div class="preview-meta">${g.releaseDate?`<span>${esc(g.releaseDate)}</span>`:''}${g.developers.length?`<span>${esc(g.developers.join(', '))}</span>`:''}${g.publishers.length?`<span>${esc(g.publishers.join(', '))}</span>`:''}</div><div class="platform-chips">${g.platforms.map(p=>`<i>${esc(p)}</i>`).join('')}</div><div class="preview-genre">${g.genres.length?esc(g.genres.join(' · ')):'Género sin especificar'}</div><p id="catalog-summary" class="catalog-summary">${esc(g.summary||'Esta ficha de IGDB no incluye descripción.')}</p>${g.summary?'<button type="button" class="summary-toggle" data-summary-toggle>Leer descripción completa ↓</button>':''}</div>`;
  $('#catalog-preview').classList.remove('hidden');
  const previewImg=$('#catalog-preview img');if(previewImg)previewImg.addEventListener('error',()=>{previewImg.remove();$('.preview-cover').innerHTML='<span>PORTADA NO DISPONIBLE</span>';});
  $('#catalog-status').textContent=`Ficha aplicada. IGDB lista ${g.platforms.length} plataforma(s); ${matches.length} coincide(n) con tus consolas. Verifica edición y región.`;$('#catalog-results').classList.add('hidden');form.elements.title.focus();
}
function detailCopySelector(copies, active) {
  if (copies.length === 1) return `<i>${esc(active.platform)} · ${esc(active.format)}</i>`;
  return copies.map((g, i) => {
    const selected = g.id === active.id;
    const label = ['Copia ' + (i+1), g.platform, g.format, g.edition || g.region, g.catalogId].filter(Boolean).join(' · ');
    return `<button type="button" class="quick-chip${selected ? ' active' : ''}" data-detail-copy="${esc(g.id)}" aria-pressed="${selected}">${esc(label)}</button>`;
  }).join('');
}
function showGameDetails(id) {
  const game=games.find(g=>g.id===id);if(!game)return;
  const sameTitle=games.filter(g=>libraryGroupKey(g)===libraryGroupKey(game));
  const coverUrl=(typeof scanUrl==='function'&&scanUrl(game,'front'))||gameCoverUrl(game);
  $('#detail-content').innerHTML=`<button type="button" class="close-button detail-close" aria-label="Cerrar">×</button><div class="detail-layout"><div class="detail-cover">${coverUrl?`<img src="${esc(coverUrl)}" alt="Portada de ${esc(game.title)}">`:'<span>▧</span>'}</div><div class="detail-copy"><span class="preview-kicker">FICHA DE TU COLECCIÓN</span><h2>${esc(game.title)}</h2><div class="platform-chips">${detailCopySelector(sameTitle,game)}</div><div class="preview-meta">${game.releaseDate?`<span>Fecha de lanzamiento: ${esc(game.releaseDate)}</span>`:game.year?`<span>Año ${esc(game.year)}</span>`:''}${game.developer?`<span>Desarrollador: ${esc(game.developer)}</span>`:''}${game.publisher?`<span>Distribuidor: ${esc(game.publisher)}</span>`:''}${game.genre?`<span>Género: ${esc(game.genre)}</span>`:''}</div>${game.playerMode||game.maxPlayers?`<p class="detail-players"><b>Jugadores:</b> ${game.playerMode?esc(game.playerMode):''}${game.playerMode&&game.maxPlayers?' · ':''}${game.maxPlayers?`${esc(game.maxPlayers)} simultáneos`:''}</p>`:''}<p class="detail-summary">${esc(game.summary||'Esta ficha todavía no tiene resumen.')}</p>${game.edition||game.region?`<p><b>Edición / región:</b> ${esc([game.edition,game.region].filter(Boolean).join(' · '))}</p>`:''}${game.location?`<p><b>Ubicación:</b> ${esc(game.location)}</p>`:''}${game.notes?`<p><b>Notas:</b> ${esc(game.notes)}</p>`:''}<p class="detail-source">${game.catalogSource?`Datos de ${esc(game.catalogSource)}${game.catalogId?` · referencia ${esc(game.catalogId)}`:''}`:'Datos añadidos manualmente'} · los datos personales pertenecen a tu archivo.</p></div></div>${auroraArtworkPanel(game)}`;
  if(typeof copyPanel==='function')$('#detail-content .detail-summary').insertAdjacentHTML('beforebegin',copyPanel(game));
  $('#detail-content .detail-summary').insertAdjacentHTML('beforebegin',physicalAssetsPanel(game));
  $('#detail-content .detail-summary').insertAdjacentHTML('beforebegin',playtimePanel(game));
  loadMaterialFiles(game);
  if(typeof fichaPanel==='function'){$('#detail-content').insertAdjacentHTML('beforeend',fichaPanel(game));if(catalogoLocal.online)fichaAutoload(game);}
  if(typeof trophiesPanel==='function')$('#detail-content').insertAdjacentHTML('beforeend',trophiesPanel(game));
  if(coverUrl){const img=$('.detail-cover img');img?.addEventListener('error',()=>{img.remove();$('.detail-cover').innerHTML='<span>▧</span>';});}
  const dialog=$('#detail-dialog');
  dialog.dataset.gameId=id;
  if(!dialog.open) dialog.showModal();
}
function drawGame() {
  const type=$('#pick-type').value, platform=$('#pick-platform').value;
  let pool=games.filter(g=>(!platform||g.platform===platform));
  if(type==='pending')pool=pool.filter(g=>g.status==='Pendiente');
  if(type==='hidden')pool=pool.filter(g=>g.status==='Pendiente'&&g.rating);
  if(type==='hidden')pool.sort((a,b)=>b.rating-a.rating);
  const result=$('#pick-result'); result.classList.remove('hidden');
  if(!pool.length){result.innerHTML=`<span class="result-label">AÚN NO HAY CANDIDATOS</span><h3>Amplía tu universo.</h3><p>${type==='hidden'?'Califica algunos pendientes para que podamos encontrar tus favoritos por descubrir.':'Añade juegos con este filtro o cambia el tipo de sugerencia.'}</p>`;return;}
  const picked=pool[Math.floor(Math.random()*Math.min(pool.length,type==='hidden'?Math.min(4,pool.length):pool.length))];
  result.innerHTML=`<span class="result-label">${type==='hidden'?'★ JOYA PERSONAL POR DESCUBRIR':'✳ TU PRÓXIMA AVENTURA'}</span><h3>${esc(picked.title)}</h3><p>${esc(picked.platform)} · ${esc(picked.format)}${picked.genre?' · '+esc(picked.genre):''}${picked.rating?` · Tu nota: ${esc(picked.rating)}/10`:''}</p>${typeof acceptButtons==='function'?`<div class="dc-actions" style="justify-content:flex-start;margin-top:10px">${acceptButtons(picked.id)}</div>`:''}`;
}

document.addEventListener('click',async e=>{
  const cabinet=e.target.closest('[data-cabinet-platform]');if(cabinet){openCabinet(cabinet.dataset.cabinetPlatform||'',cabinet);return;}
  const nav=e.target.closest('[data-view]'); if(nav){activePlatform='';document.querySelectorAll('.platform-item').forEach(b=>b.classList.remove('selected'));setView(nav.dataset.view);return;}
  // Las consolas del menú lateral abren su estantería en la Vitrina (vitrina.js); el mueble sigue abriendo la biblioteca.
  const p=e.target.closest('[data-platform]');if(p){if(typeof openPlatformShelf==='function'){openPlatformShelf(p.dataset.platform);return;}applyPlatformFilter(activePlatform===p.dataset.platform?'':p.dataset.platform);return;}
  if(e.target.closest('#add-open')||e.target.closest('#empty-add')){openDialog();return;}
  if(e.target.closest('#close-dialog')){$('#game-dialog').close();return;}
  if(e.target.closest('.detail-close')){$('#detail-dialog').close();return;}
  const selectedCopy=e.target.closest('[data-detail-copy]');
  if(selectedCopy){
    if(selectedCopy.getAttribute('aria-pressed')!=='true'){
      showGameDetails(selectedCopy.dataset.detailCopy);
      $('#detail-dialog [data-detail-copy][aria-pressed="true"]')?.focus({preventScroll:true});
    }
    return;
  }
  if(e.target.closest('#draw-button')){drawGame();return;}
  if(e.target.closest('#playing-start')){const game=games.find(g=>g.id===$('#playing-game').value);if(!game)return;try{await savePlaytime(game,{playTimerStartedAt:new Date().toISOString(),...(game.status==='Pendiente'?{status:'Jugando'}:{})},false);toast(`Cronómetro iniciado · ${game.title}`);}catch(err){toast(err.message);}return;}
  const playingChoice=e.target.closest('[data-playing-choice]');if(playingChoice){const game=games.find(g=>g.id===playingChoice.dataset.playingChoice);if(!game||game.playTimerStartedAt)return;$('#playing-platform').value=game.platform;renderPlayingNow();$('#playing-game').value=game.id;$('#playing-search').value=game.title;$('#playing-search-results').classList.add('hidden');$('#playing-start').disabled=false;return;}
  const summaryToggle=e.target.closest('[data-summary-toggle]');if(summaryToggle){const p=$('#catalog-summary');const expanded=p.classList.toggle('expanded');summaryToggle.textContent=expanded?'Mostrar menos ↑':'Leer descripción completa ↓';return;}
  if(e.target.closest('#catalog-search-button')){searchCatalog();return;}
  const detail=e.target.closest('[data-details]');if(detail){showGameDetails(detail.dataset.details);return;}
  const copyEdit=e.target.closest('[data-copy-edit]');if(copyEdit){const copy=games.find(g=>g.id===copyEdit.dataset.copyEdit);if(copy)openDialog(copy);return;}
  const playStart=e.target.closest('[data-play-start]');if(playStart){const game=games.find(g=>g.id===playStart.dataset.playStart);if(game&&!game.playTimerStartedAt){try{await savePlaytime(game,{playTimerStartedAt:new Date().toISOString(),...(game.status==='Pendiente'?{status:'Jugando'}:{})},!playStart.closest('#playing-view'));toast(`Cronómetro iniciado · ${game.title}`);}catch(err){toast(err.message);}}return;}
  const playStop=e.target.closest('[data-play-stop]');if(playStop){const game=games.find(g=>g.id===playStop.dataset.playStop);if(game?.playTimerStartedAt){const endedAt=new Date(),startedAt=new Date(game.playTimerStartedAt),minutes=Math.max(1,Math.round((endedAt-startedAt)/60000));
    // Sesiones de más de 12 h suelen ser un cronómetro olvidado: jugando.js pide confirmar la duración.
    if(minutes>720&&typeof confirmLongSession==='function'){confirmLongSession(game,startedAt,minutes);return;}
    const playSessions=[...(game.playSessions||[]),{startedAt:startedAt.toISOString(),endedAt:endedAt.toISOString(),minutes,note:'Cronómetro'}];try{await savePlaytime(game,{playTimerStartedAt:null,playSessions},!playStop.closest('#playing-view'));toast(`Sesión guardada · ${formatPlaytime(minutes)}`);if(typeof afterSessionSaved==='function')afterSessionSaved(game.id);}catch(err){toast(err.message);}}return;}
  const playManual=e.target.closest('[data-play-manual]');if(playManual){const game=games.find(g=>g.id===playManual.dataset.playManual);if(game)openManualTime(game);return;}
  if(await handleQuickAction(e))return;
  const catalogChoice=e.target.closest('[data-catalog-index]');if(catalogChoice){applyCatalogMatch(Number(catalogChoice.dataset.catalogIndex));return;}
  if(e.target.closest('#export-btn')){location.href='/api/export';return;}
  const menu=e.target.closest('[data-menu]');if(menu){const game=games.find(g=>g.id===menu.dataset.menu);if(game)openCardMenu(game);return;}
});

// ---------- Menú rápido de la tarjeta y registro manual de tiempo (sustituyen a prompt()) ----------
const STATUSES=['Pendiente','Jugando','Terminado','En pausa'];
function quickDialog(html){$('#quick-dialog').classList.remove('qm-wide');delete $('#quick-dialog').dataset.menuGame;$('#quick-content').innerHTML=`<button type="button" class="close-button quick-close" data-quick-close aria-label="Cerrar">×</button>${html}`;const d=$('#quick-dialog');if(!d.open)d.showModal();}
// Menú rápido de la tarjeta: resumen del juego, acceso a la ficha completa y cambios rápidos.
function openCardMenu(game,confirmDelete=false){
  const copies=games.filter(g=>libraryGroupKey(g)===libraryGroupKey(game));
  const played=copies.reduce((n,c)=>n+playMinutes(c),0), minH=(typeof appSettings==='object'&&appSettings?.reviewMinHours!=null)?appSettings.reviewMinHours:2, canRate=played>=minH*60;
  // Portada en buena calidad: escaneo de tu copia, portada de Aurora o la de IGDB en alta resolución.
  const big=(typeof scanUrl==='function'&&scanUrl(game,'front'))||game.auroraAssets?.front?.[0]?.url||(game.coverUrl||'').replace('/t_cover_big/','/t_1080p/')||gameThumbnailUrl(game);
  const thumb=gameThumbnailUrl(game), d=game.igdb, press=(game.external?.scores||[]).find(s=>/metacritic/i.test(s.source));
  const stat=(v,l)=>`<div class="qm-stat"><b>${v}</b><span>${l}</span></div>`;
  const stats=[stat(formatPlaytime(played),'jugado'),stat(game.rating?`${esc(game.rating)}/10`:'—','tu nota'),d?.users?.score!=null?stat(`${d.users.score}/100`,`jugadores · ${d.users.count}`):'',d?.timeToBeat?.normally?stat(`${Math.round(d.timeToBeat.normally/3600)} h`,'duración'):'',game.achievements?.list?.length?stat(`🏆 ${game.achievements.list.filter(x=>x.unlocked).length}/${game.achievements.list.length}`,'logros'):''].join('');
  // Calificación profesional: media de la crítica en IGDB y notas de cada publicación (Wikidata).
  const pros=[...(d?.critics?.score!=null?[{score:`${d.critics.score}/100`,source:`Crítica IGDB · ${d.critics.count} reseñas`}]:[]),...(game.external?.scores||[])].slice(0,8);
  const loadingPro=(!d||!game.external)&&typeof ensureProData==='function'&&!(typeof proTried==='object'&&proTried.has(game.id));
  const proHtml=`<div class="quick-section"><span class="stat-label">CALIFICACIÓN PROFESIONAL</span>${pros.length?`<div class="qm-pros">${pros.map(p=>`<div class="qm-pro"><b>${esc(p.score)}</b><span>${esc(p.source)}</span></div>`).join('')}</div>`:`<p class="quick-note">${loadingPro?'Buscando calificaciones de la prensa…':'No hay calificaciones de la prensa para este juego.'}</p>`}</div>`;
  quickDialog(`<div class="qm-layout ${big?'':'qm-single'}"><div class="qm-cover">${big?`<img src="${esc(big)}" alt="Portada de ${esc(game.title)}" data-fallback="${esc(thumb||'')}" onerror="if(this.dataset.fallback&&this.src.indexOf(this.dataset.fallback)<0){this.src=this.dataset.fallback;}else{this.closest('.qm-layout').classList.add('qm-single');this.parentElement.classList.add('qm-nocover');this.remove();}">`:''}</div><div class="qm-body"><div class="qm-head">${thumb?`<img class="qm-mini" src="${esc(thumb)}" alt="" onerror="this.remove()">`:''}<div><span class="preview-kicker">${esc(game.platform)} · ${esc(game.format)}${game.edition?` · ${esc(game.edition)}`:''}</span><h2 class="quick-title">${esc(game.title)}</h2><p class="quick-note">${esc([game.year,(d?.genres||[game.genre]).filter(Boolean).slice(0,2).join(', ')].filter(Boolean).join(' · '))}</p></div></div>
  <div class="qm-stats">${stats}</div>
  ${proHtml}
  <button type="button" class="primary-button qm-details" data-quick-details="${esc(game.id)}"><b>Ver ficha completa ↗</b><small>Información ampliada, prensa y crítica, galería, videos, manuales, tu copia física y tu reseña</small></button>
  ${copies.length>1?`<p class="quick-note">Este título tiene ${copies.length} copias; estas opciones cambian solo la de ${esc(game.platform)}.</p>`:''}
  <div class="quick-section"><span class="stat-label">ESTADO</span><div class="quick-chips">${STATUSES.map(s=>`<button type="button" class="quick-chip ${game.status===s?'active':''}" data-quick-status="${esc(s)}" data-quick-id="${esc(game.id)}">${esc(s)}</button>`).join('')}</div></div>
  <div class="quick-section"><span class="stat-label">TU NOTA</span>${canRate?`<div class="quick-chips quick-rating">${Array.from({length:10},(_,i)=>i+1).map(n=>`<button type="button" class="quick-chip ${Number(game.rating)===n?'active':''}" data-quick-rating="${n}" data-quick-id="${esc(game.id)}">${n}</button>`).join('')}${game.rating?`<button type="button" class="quick-chip quick-clear" data-quick-rating="" data-quick-id="${esc(game.id)}">Quitar</button>`:''}</div>`:`<p class="quick-note qm-lock">🔒 Se desbloquea con ${formatPlaytime(minH*60)} jugadas. Llevas ${formatPlaytime(played)}.</p>`}</div>
  <div class="quick-actions"><button type="button" class="secondary-button" data-trophies-open="${esc(game.id)}">🏆 Logros</button><button type="button" class="secondary-button" data-studio="${esc(game.id)}">Diseñar e imprimir</button><button type="button" class="secondary-button" data-quick-edit="${esc(game.id)}">Editar esta copia</button>${confirmDelete?`<button type="button" class="danger-button" data-quick-delete-confirm="${esc(game.id)}">Sí, eliminar definitivamente</button><button type="button" class="secondary-button" data-quick-cancel-delete="${esc(game.id)}">Cancelar</button>`:`<button type="button" class="danger-outline" data-quick-delete="${esc(game.id)}">Eliminar…</button>`}</div></div></div>`);
  $('#quick-dialog').classList.add('qm-wide');
  $('#quick-dialog').dataset.menuGame=game.id;
  if(typeof autoTrophies==='function'&&!game.achievements?.list?.length)autoTrophies(game.id).then(ok=>{const dlg=$('#quick-dialog');if(ok&&dlg.open&&dlg.dataset.menuGame===game.id&&!confirmDelete)openCardMenu(games.find(g=>g.id===game.id)||game);});
  if(loadingPro)ensureProData(game.id).then(changed=>{const dlg=$('#quick-dialog');if(changed&&dlg.open&&dlg.dataset.menuGame===game.id&&!confirmDelete)openCardMenu(games.find(g=>g.id===game.id)||game);});
}
function openManualTime(game){
  quickDialog(`<span class="preview-kicker">${esc(game.platform)} · ${esc(game.format)}</span><h2 class="quick-title">Añadir tiempo a ${esc(game.title)}</h2>
  <form class="quick-time" data-quick-time="${esc(game.id)}"><label class="field-label">MINUTOS JUGADOS<input name="minutes" type="number" min="1" max="1440" step="1" value="60" required></label>
  <div class="quick-chips">${[30,60,90,120,180].map(m=>`<button type="button" class="quick-chip" data-quick-minutes="${m}">${formatPlaytime(m)}</button>`).join('')}</div>
  <label class="field-label">NOTA (OPCIONAL)<input name="note" maxlength="120" placeholder="Ej. Terminé el mundo 3"></label>
  <div class="quick-actions"><button type="submit" class="primary-button">Guardar tiempo</button></div></form>`);
  $('#quick-content [name="minutes"]').focus();
}
async function handleQuickAction(e){
  const t=e.target;const find=id=>games.find(g=>g.id===id);
  if(t.closest('[data-quick-close]')){$('#quick-dialog').close();return true;}
  const qd=t.closest('[data-quick-details]');if(qd){$('#quick-dialog').close();showGameDetails(qd.dataset.quickDetails);return true;}
  const st=t.closest('[data-quick-status]');if(st){const game=find(st.dataset.quickId);if(!game)return true;try{const g=await patchGame(game.id,{status:st.dataset.quickStatus});openCardMenu(g);toast(`Estado: ${g.status}`);}catch(err){toast(err.message);}return true;}
  const rt=t.closest('[data-quick-rating]');if(rt){const game=find(rt.dataset.quickId);if(!game)return true;const rating=rt.dataset.quickRating?Number(rt.dataset.quickRating):null;try{const g=await patchGame(game.id,{rating});openCardMenu(g);toast(rating?`Nota: ${rating}/10`:'Nota quitada');}catch(err){toast(err.message);}return true;}
  const ed=t.closest('[data-quick-edit]');if(ed){const game=find(ed.dataset.quickEdit);$('#quick-dialog').close();if(game)openDialog(game);return true;}
  const del=t.closest('[data-quick-delete]');if(del){const game=find(del.dataset.quickDelete);if(game)openCardMenu(game,true);return true;}
  const cancel=t.closest('[data-quick-cancel-delete]');if(cancel){const game=find(cancel.dataset.quickCancelDelete);if(game)openCardMenu(game);return true;}
  const delOk=t.closest('[data-quick-delete-confirm]');if(delOk){const game=find(delOk.dataset.quickDeleteConfirm);if(!game)return true;try{await api(`/api/games/${encodeURIComponent(game.id)}`,{method:'DELETE'});$('#quick-dialog').close();await refresh();toast(`${game.title} eliminado. Hay una copia de seguridad en data/backups.`);}catch(err){toast(err.message);}return true;}
  const mins=t.closest('[data-quick-minutes]');if(mins){const input=$('#quick-content [name="minutes"]');if(input)input.value=mins.dataset.quickMinutes;return true;}
  return false;
}
$('#quick-content').addEventListener('submit',async e=>{
  const form=e.target.closest('[data-quick-time]');if(!form)return;e.preventDefault();
  const game=games.find(g=>g.id===form.dataset.quickTime);if(!game)return;
  const minutes=Number(form.elements.minutes.value);if(!Number.isInteger(minutes)||minutes<1||minutes>1440){toast('Ingresa un número de minutos entre 1 y 1440.');return;}
  const endedAt=new Date(),startedAt=new Date(endedAt.getTime()-minutes*60000);
  const playSessions=[...(game.playSessions||[]),{startedAt:startedAt.toISOString(),endedAt:endedAt.toISOString(),minutes,note:form.elements.note.value.trim()||'Registro manual'}];
  try{$('#quick-dialog').close();await savePlaytime(game,{playSessions});toast(`Tiempo añadido · ${formatPlaytime(minutes)}`);}catch(err){toast(err.message);}
});
$('#quick-dialog').addEventListener('click',e=>{if(e.target===$('#quick-dialog'))$('#quick-dialog').close();});
$('#game-form').addEventListener('submit',async e=>{
  e.preventDefault();
  const form=e.currentTarget, status=$('#save-status'), button=form.querySelector('[type="submit"]');
  form.elements.physicalAssets.value=JSON.stringify(Object.fromEntries([...form.querySelectorAll('[data-physical-part]')].map(el=>[el.dataset.physicalPart,el.value])));
  const f=new FormData(form), base=Object.fromEntries(f.entries());const cleanTitle=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();if(base.catalogId&&base.catalogTitle&&cleanTitle(base.title)!==cleanTitle(base.catalogTitle)){for(const key of ['genre','year','releaseDate','developer','publisher','summary','catalogId','catalogTitle','catalogSource','coverUrl'])base[key]='';toast('Se quitaron los datos IGDB porque el título cambió.');}const selected=f.getAll('selectedPlatforms'), targets=selected.length?selected:[base.platform];
  if(editingGameId){status.className='save-status';status.textContent='Guardando cambios…';button.disabled=true;try{await patchGame(editingGameId,base);editingGameId=null;button.disabled=false;$('#game-dialog').close();toast('Cambios guardados.');}catch(err){button.disabled=false;status.classList.add('error');status.textContent=err.message;}return;}
  const created=[], failed=[];
  status.className='save-status';status.textContent=`Guardando ${targets.length} ficha(s)…`;button.disabled=true;button.textContent='Guardando…';
  for(const platform of targets){
    try{created.push(await api('/api/games',{method:'POST',body:JSON.stringify({...base,platform})}));}
    catch(err){failed.push({platform,message:err.message});}
  }
  button.disabled=false;button.innerHTML='Guardar juego <span>↗</span>';
  if(!created.length){status.classList.add('error');status.textContent=failed.map(x=>`${x.platform}: ${x.message}`).join(' · ')||'No se pudo guardar. Revisa que el servidor de SNES Manager esté actualizado y vuelve a intentarlo.';return;}
  form.reset();$('#catalog-platform-options').classList.add('hidden');$('#catalog-preview').classList.add('hidden');$('#catalog-results').classList.add('hidden');$('#game-dialog').close();
  const duplicates=created.filter(g=>g.duplicateOf).length;
  try{await refresh();}catch(err){console.error('Se guardó el juego, pero no se pudo actualizar la biblioteca:',err);}
  if(failed.length)toast(`${created.length} guardada(s); no se guardó ${failed.map(x=>x.platform).join(', ')}. ${failed[0].message}`);
  else toast(`${created.length} ficha(s) guardada(s)${duplicates?` · ${duplicates} posible(s) repetido(s)`:''}.`);
});
$('#game-form').addEventListener('change',e=>{if(e.target.matches('[data-physical-part]'))$('#game-form').elements.physicalAssets.value=JSON.stringify(Object.fromEntries([...$('#game-form').querySelectorAll('[data-physical-part]')].map(el=>[el.dataset.physicalPart,el.value])));});
$('#catalog-query').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();searchCatalog();}});
$('#catalog-platform-filter').addEventListener('change',()=>{if(catalogMatches.length)renderCatalogResults();});
let searchTimer=0;$('#search').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(renderGames,140);});
['format-filter','status-filter','material-filter','tag-filter','sort-filter'].forEach(id=>$('#'+id)?.addEventListener('change',()=>{if(id==='sort-filter'&&$('#sort-filter').value==='random')randomOrder.clear();saveLibraryPrefs();renderGames();}));
document.addEventListener('click',e=>{if(e.target.closest('[data-library-more]')){appendLibraryCards();return;}const c=e.target.closest('[data-clear-filter]');if(c)clearFilter(c.dataset.clearFilter);});
// Atajo: "/" enfoca la búsqueda de la biblioteca.
document.addEventListener('keydown',e=>{if(e.key==='/'&&!e.target.closest('input,textarea,select,[contenteditable]')&&activeView==='collection'&&!document.querySelector('dialog[open]')){e.preventDefault();$('#search').focus();}});
loadLibraryPrefs();
$('#game-dialog').addEventListener('click',e=>{if(e.target===$('#game-dialog'))$('#game-dialog').close();});
$('#detail-dialog').addEventListener('click',e=>{if(e.target===$('#detail-dialog'))$('#detail-dialog').close();});
$('#playing-platform').addEventListener('change',()=>{renderPlayingNow();$('#playing-game').value='';$('#playing-start').disabled=true;});
$('#playing-game').addEventListener('change',()=>{$('#playing-start').disabled=!$('#playing-game').value;});
$('#playing-search').addEventListener('input',renderPlayingSearchResults);
mountPlatforms();
function loadCatalogStatus(){
  api('/api/catalog/status').then(s=>{if(!s.igdb)$('#catalog-status').textContent='IGDB todavía no está configurado en el servidor. Puedes completar la ficha manualmente.';}).catch(()=>{});
}
catalogoLocal.start((list,reconnected) => {
  games=list;
  rerender();
  if(activeView==='suggestions'||activeView==='trophies')setView(activeView);
  if(reconnected){
    loadCatalogStatus();
    if(typeof loadSettings==='function')loadSettings();
  }
  const detail=$('#detail-dialog');
  if(detail.open){
    const id=detail.dataset.gameId;
    if(games.some(game=>game.id===id))showGameDetails(id);
    else detail.close();
  }
});
loadCatalogStatus();

if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('/service-worker.js').catch(err=>console.warn('SNES Manager offline shell unavailable:',err)));


setInterval(()=>document.querySelectorAll('[data-play-elapsed]').forEach(el=>{const minutes=Math.max(0,Math.floor((Date.now()-new Date(el.dataset.start).getTime())/60000));el.textContent=formatPlaytime(minutes);}),10000);
