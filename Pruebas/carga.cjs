'use strict';
// Solo ejercita una colección sintética creada bajo el temporal de esta ejecución.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: wait } = require('node:timers/promises');
const app = path.resolve(__dirname, '../App');
const png = require('../App/png.cjs');
const image = png.encodePNG({width:4,height:4,data:Buffer.alloc(64,175)});
const result = { fecha: new Date().toISOString(), datos:'ficticios', juegos:800, concurrencia:12 };
const tempBase = path.resolve(os.tmpdir());
let root, child, url, data, fake;
const hash = b => createHash('sha256').update(b).digest('hex');

async function stop() {
  if (child && child.exitCode === null && child.signalCode === null) {
    const closed = once(child,'close');
    child.kill();
    await closed;
  }
  child=null;
}
async function run(folder) {
  assert.equal(path.dirname(folder),root);
  data=folder;
  const probe = http.createServer().listen(0,'127.0.0.1');
  await once(probe,'listening');
  const port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  url='http://127.0.0.1:'+port;
  const env={...process.env,PORT:String(port),HOST:'127.0.0.1',SNES_DATA_DIR:data,
    SNES_WII_ART_BASE:'http://127.0.0.1:'+fake.address().port+'/wii',
    SNES_WII_ART_AUTO:'0',IGDB_CLIENT_ID:'',IGDB_CLIENT_SECRET:'',OPENXBL_KEY:'',RA_USER:'',RA_API_KEY:''};
  child=spawn(process.execPath,[path.join(app,'server.js')],{env,cwd:root,stdio:['ignore','ignore','inherit'],windowsHide:true});
  for (let n=0;n<100;n++) {
    if (child.exitCode!==null) throw Error('Servidor de prueba detenido');
    try {
      const r=await fetch(url+'/api/health',{signal:AbortSignal.timeout(800)});
      if(r.ok && (await r.json()).app==='SNES Manager')return;
    }catch{}
    await wait(50);
  }
  throw Error('Arranque agotado');
}
async function api(route,body,method=body?'POST':'GET',status=200) {
  const r=await fetch(url+route,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000)});
  assert.equal(r.status,status,method+' '+route+' respondió '+r.status);
  return r.json();
}
const sample = i=>({id:'demo-'+i,title:'Prueba '+i,year:'2000',edition:'Normal',platform:'SNES',format:'Físico',status:'Pendiente',notes:'Ejemplo '.repeat(70),tags:['Prueba'],scans:{},physicalAssets:{},playSessions:[]});
async function snapshot(folder) {
  const entries=await fs.readdir(folder,{recursive:true,withFileTypes:true});
  const sums={};
  for(const item of entries.filter(f=>f.isFile())) {
    const p=path.join(item.parentPath,item.name);
    sums[path.relative(folder,p)]=hash(await fs.readFile(p));
  }
  return sums;
}
async function checkAsset(route) {
  const r=await fetch(url+route);
  assert.ok(r.ok,route+' '+r.status);
  assert.equal(hash(Buffer.from(await r.arrayBuffer())),hash(image));
}
async function main(){
  root=await fs.mkdtemp(path.join(tempBase,'snes-m03-'));
  let remoteHits=0;
  fake=http.createServer((req,res)=>{remoteHits++;res.writeHead(404);res.end();}).listen(0,'127.0.0.1');
  await once(fake,'listening');
  const seed=path.join(root,'simulacion');
  await fs.mkdir(seed);
  const items=Array.from({length:result.juegos},(_,i)=>sample(i));
  items[1].title=items[0].title;
  items[0].catalogId='A';items[1].catalogId='B';
  const serialized=JSON.stringify({games:items});
  await fs.writeFile(path.join(seed,'collection.json'),serialized);
  result.bytesIniciales=Buffer.byteLength(serialized);
  await run(seed);
  result.version=(await api('/api/health')).build;
  const sw=await (await fetch(url+'/service-worker.js')).text();
  const files=JSON.parse(sw.match(/const SHELL = (\[.+?\]);/)[1].replaceAll("'",'"'));
  const failed=[];
  for(const f of files){
    const response=await fetch(url+f);
    if(!response.ok)failed.push(f);
    await response.arrayBuffer();
  }
  result.recursosInterfaz=files.length;
  result.faltantesInterfaz=failed.length;
  if(process.argv.includes('--solo-interfaz'))return;
  assert.equal(failed.length,0,'Faltan recursos de interfaz');
  const durations=[],failures=[];
  let id=0;
  const t0=performance.now();
  const routes=['/api/games','/api/health','/api/games','/api/export','/api/settings','/api/games'];
  await Promise.all(Array.from({length:result.concurrencia},async()=>{
    while(id<300){
      const req=id++,route=routes[req%routes.length],start=performance.now();
      try {
        const body=await api(route);
        if(route==='/api/games'||route==='/api/export')assert.equal(body.games.length,items.length);
        if(route==='/api/health')assert.equal(body.build,result.version);
        if(route==='/api/settings')assert.deepEqual(body.templateSizes,{});
        durations.push(performance.now()-start);
      }catch(e){failures.push([req,e.message.slice(0,90)])}
    }
  }));
  durations.sort((a,b)=>a-b);
  result.lecturas={solicitadas:id,correctas:durations.length,errores:failures.length,segundos:+((performance.now()-t0)/1000).toFixed(2),p50ms:Math.ceil(durations[149]),p95ms:Math.ceil(durations[284]),maxms:Math.ceil(durations.at(-1))};
  assert.deepEqual(failures.slice(0,3),[]);
  const added=await Promise.all(Array.from({length:24},(_,i)=>api('/api/games',sample(1000+i),'POST',201)));
  assert.equal(new Set(added.map(g=>g.id)).size,24);
  await Promise.all(added.map((g,i)=>api('/api/games/'+g.id,{notes:'cambio '+i},'PATCH')));
  const all=(await api('/api/games')).games;
  assert.equal(all.length,824);
  added.forEach((g,i)=>assert.equal(all.find(x=>x.id===g.id).notes,'cambio '+i));
  result.altas=added.length;result.ediciones=added.length;
  await api('/api/settings',{templateSizes:{dvd:{width:270,height:180,spine:14}}},'PATCH');
  const upload=async (id,side='front',bytes=image)=>{
    const r=await fetch(url+'/api/games/'+id+'/materials/upload?kind=scan&side='+side,{method:'POST',body:bytes,headers:{'content-type':'image/png'}});
    assert.equal(r.status,201); return r.json();
  };
  const original=await upload('demo-2');
  await checkAsset(original.url);
  const portada=await upload('demo-0');
  const seen=(await api('/api/games/demo-1/materials')).files;
  result.materialCompartidoEntreCodigosDiferentes=seen.length>0;
  assert.equal(result.materialCompartidoEntreCodigosDiferentes,false,'Un escaneo se filtró a la otra copia');
  const imageB=png.encodePNG({width:4,height:4,data:Buffer.alloc(64,97)});
  const reverso=await upload('demo-1','back',imageB);
  async function checkCopies(){
    const a=await api('/api/games/demo-0/materials'), b=await api('/api/games/demo-1/materials');
    assert.notEqual(a.folder,b.folder);
    assert.deepEqual(a.files.map(f=>f.path),[portada.path]);
    assert.deepEqual(b.files.map(f=>f.path),[reverso.path]);
    await checkAsset(portada.url);
    const second=await fetch(url+reverso.url);
    assert.equal(second.status,200);
    assert.equal(hash(Buffer.from(await second.arrayBuffer())),hash(imageB));
    await api(portada.url.replace('/demo-0/','/demo-1/'),null,'GET',404);
    await api(reverso.url.replace('/demo-1/','/demo-0/'),null,'GET',404);
  }
  await checkCopies();
  result.aislamientoBidireccional=true;

  const save=path.join(root,'respaldo'),restore=path.join(root,'restaurado');
  await stop();
  await fs.cp(seed,save,{recursive:true,errorOnExist:true,force:false});
  const sums=await snapshot(seed);
  assert.deepEqual(await snapshot(save),sums);
  await fs.cp(save,restore,{recursive:true,errorOnExist:true,force:false});
  assert.deepEqual(await snapshot(restore),sums);
  result.restaurados=Object.keys(sums).length;
  await run(restore);
  await checkCopies();
  assert.equal((await api('/api/games')).games.length,824);
  assert.equal((await api('/api/settings')).templateSizes.dvd.width,270);
  await checkAsset(original.url);
  await api('/api/games/demo-2',{notes:'tras el respaldo'},'PATCH');
  await stop();
  const back=path.join(root,'retorno');
  await fs.cp(restore,back,{recursive:true,errorOnExist:true,force:false});
  assert.deepEqual(await snapshot(back),await snapshot(restore));
  await run(back);
  await checkCopies();
  result.copiasSeparadasTrasRestaurar=true;
  const final=(await api('/api/games')).games;
  assert.equal(final.length,824);
  assert.equal(final.find(g=>g.id==='demo-2').notes,'tras el respaldo');
  await checkAsset(original.url);
  assert.deepEqual(await snapshot(seed),sums);
  result.reinicioYRetorno=true;
  result.peticionesSimulador=remoteHits;
}
main().catch(e=>{result.error=String(e.message).slice(0,280);process.exitCode=1;}).finally(async()=>{
  await stop();
  if(fake)fake.close();
  if(root && path.dirname(root)===tempBase && /^snes-m03-[A-Za-z0-9]+$/.test(path.basename(root))) {
    await fs.rm(root,{recursive:true,force:true,maxRetries:4,retryDelay:200});
  }
  console.log(JSON.stringify(result));
});
