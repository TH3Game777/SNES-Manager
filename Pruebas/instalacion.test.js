'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs/promises');
const {promisify}=require('node:util');
const run=promisify(require('node:child_process').execFile);
const app=path.resolve(__dirname,'../App');
const png=require('../App/png.cjs');

test('La configuración no mezcla datos con la distribución',async()=>{
  const env={...process.env,SNES_DATA_DIR:path.join(app,'data')};
  await assert.rejects(run(process.execPath,[path.join(app,'rutas.cjs')],{env}),/fuera del código/);
});

test('Wii y Aurora resuelven los datos fuera de App aunque cambie el directorio de trabajo',async t=>{
  const tmp=path.resolve(os.tmpdir());
  const d=await fs.mkdtemp(path.join(tmp,'snes-rutas-'));
  t.after(async()=>{
    if(path.dirname(d)===tmp && /^snes-rutas-[a-z0-9]+$/i.test(path.basename(d))) {
      await fs.rm(d,{recursive:true,force:true,maxRetries:4});
    }
  });
  const mock=require('node:http').createServer((req,res)=>{ res.writeHead(404); res.end('{}'); });
  await new Promise(resolve=>mock.listen(0,'127.0.0.1',resolve));
  t.after(()=>mock.close());
  const env={...process.env,SNES_DATA_DIR:d,PORT:String(mock.address().port),SNES_WII_ART_AUTO:'0'};
  const command=name=>run(process.execPath,[path.join(app,name)],{cwd:tmp,env,windowsHide:true,timeout:15000});
  const list=path.join(d,'Juegos Wii');
  const aurora=path.join(d,'Imagenes Juegos','Xbox360');
  await fs.mkdir(list,{recursive:true});await fs.mkdir(aurora,{recursive:true});
  await fs.writeFile(path.join(d,'collection.json'),'{"games":[]}');
  await fs.writeFile(path.join(list,'Juegos Wii Ejemplo.html'),'<a href="http://wiitdb.com/Game/ZZZE00">Ejemplo - 10 MB</a>');
  await command('wii-import.cjs');await command('wii-import.cjs');
  const {games}=JSON.parse(await fs.readFile(path.join(d,'collection.json'),'utf8'));
  assert.equal(games.length,1);
  assert.equal(games[0].catalogId,'ZZZE00');
  await command('aurora-assets.cjs');
  const output=path.join(aurora,'_PLAYROOM');
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(output,'manifest.json'),'utf8')).games,{});
  const game=path.join(output,'AABBCCDD');
  await fs.mkdir(game);
  const pixels=png.encodePNG({width:410,height:280,data:Buffer.alloc(410*280*4,160)});
  await fs.writeFile(path.join(game,'front.png'),pixels);
  await fs.writeFile(path.join(game,'cover.png'),pixels);
  await command('aurora-derivados.cjs');
  for(const artifact of ['thumb.png','spine.png'])assert.ok((await fs.stat(path.join(game,artifact))).size>8);
});
