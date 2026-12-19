// Ensayo opcional con Playwright y Chromium. Solo usa datos ficticios y un puerto local temporal.
'use strict';
const path=require('node:path'),fs=require('node:fs/promises'),os=require('node:os'),http=require('node:http');
const assert=require('node:assert/strict'),{once}=require('node:events'),{spawn}=require('node:child_process');
const {chromium}=require('playwright'),wait=require('node:timers/promises').setTimeout;
const pub=path.resolve(__dirname,'..');
const temp=path.resolve(os.tmpdir());
const result={fecha:new Date().toISOString(),datos:'ficticios',erroresJS:[]};
let dir,port,child,browser,url,p,ctx,mutations=0;
async function stop(){
  if(child && child.exitCode===null && child.signalCode===null){const done=once(child,'close');child.kill();await done}
  child=null;
}
async function start(){
  if(!port){
    const probe=http.createServer().listen(0,'127.0.0.1');
    await once(probe,'listening');port=probe.address().port;
    await new Promise(r=>probe.close(r));assert.ok(![43817,43818,43827,43828].includes(port));
    url='http://127.0.0.1:'+port;
  }
  const env={...process.env,PORT:String(port),HOST:'127.0.0.1',SNES_DATA_DIR:dir,SNES_WII_ART_AUTO:'0',SNES_WII_ART_BASE:url+'/simulado',IGDB_CLIENT_ID:'',IGDB_CLIENT_SECRET:'',OPENXBL_KEY:'',RA_USER:'',RA_API_KEY:''};
  child=spawn(process.execPath,[path.join(pub,'App/server.js')],{cwd:dir,env,windowsHide:true,stdio:['ignore','ignore','inherit']});
  for(let i=0;i<150;i++){
    if(child.exitCode!==null)throw Error('Servidor de ensayo detenido');
    let r;try{r=await fetch(url+'/api/health');}catch{await wait(65);continue;}
    result.build=(await r.json()).build;
    assert.ok(result.build);return;
  }
  throw Error('Falló el arranque de la prueba');
}
const status=()=>p.locator('#catalog-status-local').textContent();
async function ready(n,state='online') {
  await p.waitForFunction(([n,state])=>document.documentElement.dataset.catalog===state &&
    document.querySelector('#nav-total')?.textContent.trim()===String(n)&&!document.querySelector('#catalog-retry').disabled,[n,state]);
  console.log('Vista',n,await status());
}
async function readDB(){
  return p.evaluate(()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('snes-manager-catalogo');
    req.onsuccess=()=>{const db=req.result; const q=db.transaction('catalogo').objectStore('catalogo').get('ultima');
      q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);db.close();};
    req.onerror=()=>reject(req.error);
  }));
}
async function open(width=1366){
  if(p)await p.close();
  p=await ctx.newPage();p.setDefaultTimeout(12000);
  await p.setViewportSize({width,height:844});
  p.on('pageerror',e=>{result.erroresJS.push(e.message.slice(0,140));console.log('JS',e.stack.slice(0,340))});
  p.on('dialog',dialog=>dialog.accept());
  p.on('request',r=>{if(r.method()!=='GET')mutations++;});
  const r=await p.goto(url,{waitUntil:'domcontentloaded',timeout:17000});
  assert.equal(r.ok(),true);
  return r.fromServiceWorker();
}
async function halt(){
  await stop();
  assert.equal(await fetch(url+'/api/health').then(()=>false,()=>true),true);
}
const sample=i=>({id:'demo-'+i,title:'Juego de muestra '+i,platform:i===2?'PS2':'SNES',format:i===2?'Digital':'Físico',status:'Pendiente',igdb:{name:'Prueba '+i},external:{},notes:'Ubicación de prueba '+i,caseType:'dvd'});
async function main(){
  dir=await fs.mkdtemp(path.join(temp,'snes-sin-red-'));assert.equal(path.dirname(dir),temp);
  const file=path.join(dir,'collection.json');
  await fs.writeFile(file,JSON.stringify({games:[1,2,3].map(sample)}),{flag:'wx'});
  await start();
  browser=await chromium.launch({headless:true,executablePath:process.env.SNES_BROWSER_PATH || undefined,args:['--disable-background-networking','--no-first-run','--disable-sync']});
  result.navegador=browser.version();
  ctx=await browser.newContext({locale:'es-CO'});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===url?r.continue():r.abort());
  await open();
  await ready(3);
  await p.waitForFunction(()=>document.querySelector("#catalog-status").textContent.includes("IGDB todavía no está configurado"));
  result.estadoIntegraciones=true;
  await p.waitForFunction(()=>Boolean(navigator.serviceWorker?.controller));
  const keys=await p.evaluate(async()=>{const k=(await caches.keys()).find(x=>x.startsWith('snesmanager-shell-'));return (await(await caches.open(k)).keys()).map(r=>new URL(r.url).pathname)});
  assert.ok(keys.includes('/catalogo-local.js')&&!keys.some(x=>x.startsWith('/api/')));
  result.shell=keys.length;
  const stored=await readDB();assert.equal(stored.games.length,3);
  assert.match(await status(),/Copia local del/);
  await halt();
  result.ventanaNueva=await open(390);assert.equal(result.ventanaNueva,true);
  await ready(3,'offline');
  assert.match(await status(),/Solo lectura/);
  assert.match(await status(),/Copia local del/);
  result.sinServidor=await p.locator('.game-card').count(); assert.equal(result.sinServidor,3);
  result.desbordeMovil=await p.evaluate(()=>document.querySelector('.catalog-local').getBoundingClientRect().right>innerWidth+1);
  assert.equal(result.desbordeMovil,false);
  assert.ok(await p.locator('#add-open').isDisabled());
  await p.locator('#search').fill('muestra 2');
  await p.waitForFunction(()=>document.querySelectorAll('.game-card').length===1);
  await p.locator('.game-card .detail-button').first().click();
  await p.waitForSelector('#detail-dialog[open]');
  assert.match(await p.locator('#detail-dialog').innerText(),/Ubicación de prueba 2/);
  assert.ok(await p.locator('#detail-dialog [data-locked]').count()>0);
  const old=mutations;
  assert.match(await p.evaluate(async()=>{try{await patchGame('demo-2',{notes:'Prohibido'});return 'falla';}catch(err){return err.message;}}),/Solo lectura/);
  assert.equal(mutations,old);
  result.soloLectura=result.busquedaYFicha=true;
  await p.locator('.detail-close').click();
  await p.locator('#search').fill('');
  await p.locator('#format-filter').selectOption({label:'Digital'});
  assert.equal(await p.locator('.game-card').count(),1);
  result.filtro=true;
  // Las preferencias de formato se conservan al volver a abrir la app.
  await p.locator('#format-filter').selectOption('');
  assert.equal(await p.locator('.game-card').count(),3);
  await ctx.setOffline(true);
  await fs.writeFile(file,JSON.stringify({games:[1,2,3,4].map(sample)}));
  await start();
  await ctx.setOffline(false);
  await ready(4);
  assert.ok(await p.locator('#add-open').isEnabled());
  assert.equal((await readDB()).games.length,4);
  result.reconexion=true;
  await p.evaluate(()=>patchGame('demo-2',{notes:'Cambio confirmado'}));
  const snapshot=await readDB();
  assert.equal(snapshot.games[1].notes,'Cambio confirmado');
  await p.route('**/api/games',r=>r.fulfill({status:200,json:{games:[{}]}}));
  await p.locator('#catalog-retry').click();
  await ready(4,'invalid');
  assert.deepEqual(await readDB(),snapshot);
  result.respuestaInvalidaProtegida=true;
  await p.unroute('**/api/games');
  await p.locator('#catalog-retry').click(); await ready(4);
  await halt();
  await ctx.setOffline(true);
  assert.ok(await open());
  await ready(4,'offline');
  await p.locator('.detail-button[data-details="demo-2"]').click();
  assert.match(await p.locator('#detail-dialog').innerText(),/Cambio confirmado/);
  result.edicionPersistente=true;
  await p.locator('.detail-close').click();
  await p.locator('#catalog-toggle').click();
  await ready('—','offline');
  assert.deepEqual(await readDB(),{disabled:true});
  assert.ok(await p.locator('#collection-view').isHidden());
  assert.ok(await open());await ready('—','offline');assert.match(await status(),/No hay copia/);
  const before=await fs.readFile(file,'utf8');
  await start();await ctx.setOffline(false);await ready(4);
  assert.match(await status(),/desactivada/);
  assert.equal(await fs.readFile(file,'utf8'),before);
  assert.deepEqual(await readDB(),{disabled:true});
  await p.locator('#catalog-toggle').click();
  await p.waitForFunction(()=>document.querySelector('#catalog-status-local').textContent.includes('Copia local del'));
  assert.equal((await readDB()).games.length,4);
  result.borradoYReactivacion=true;
  await p.addInitScript(()=>Object.defineProperty(window,'indexedDB',{get(){throw new Error('almacenamiento inaccesible')}}));
  await p.reload();await ready(4);assert.match(await status(),/No se pudo actualizar/);
  result.sinAlmacenamiento=true;
  await p.close();p=null;
  const many=Array.from({length:850},(_,i)=>({...sample(i+1),summary:'Catálogo de prueba. '.repeat(40)}));
  await fs.writeFile(file,JSON.stringify({games:many}));
  await open();await ready(850);
  const saved=await readDB();assert.equal(saved.games.length,850);
  await halt();
  assert.ok(await open(390));
  await ready(850,'offline');
  assert.deepEqual(await readDB(),saved);
  assert.equal(await p.locator('#format-filter').inputValue(),'');
  await p.locator('#search').fill('muestra 850');
  await p.waitForFunction(()=>document.querySelectorAll('.game-card').length===1);
  await p.locator('.detail-button[data-details="demo-850"]').click();
  assert.match(await p.locator('#detail-dialog').innerText(),/Ubicación de prueba 850/);
  await p.locator('.detail-close').click();
  result.consultaGrande=saved.games.length;
  // La conexión de red no cambia. Debe recuperarse al volver solo el servidor.
  await start();
  await p.waitForFunction(()=>document.documentElement.dataset.catalog==='online',null,{timeout:26000});
  await ready(850);
  result.retornoSoloServidor=true;
  await halt();
  await fs.writeFile(file,JSON.stringify({games:[]}));
  await start();
  await open(); await ready(0); assert.equal((await readDB()).games.length,0);
  await halt();await open();await ready(0,'offline');
  assert.match(await status(),/Copia local del/);
  result.vacioValido=true;
  assert.deepEqual(result.erroresJS,[]);
  result.ok=true;
  console.log(JSON.stringify(result));
}
main().catch(async e=>{ console.error(e.stack);console.log(await status().catch(()=>''));process.exitCode=1; }).finally(async()=>{
  if(browser)await browser.close();
  await stop();
  if(dir && path.dirname(dir)===temp && /^snes-sin-red-[a-z0-9]+$/i.test(path.basename(dir)))await fs.rm(dir,{recursive:true,force:true,maxRetries:4,retryDelay:200});
});
