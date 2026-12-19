'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs/promises');
const {saveBackup}=require('../App/respaldos.cjs');
const date=new Date(2026,11,10,12,12,10,500);
const sample=id=>JSON.stringify({games:[{id}]});
async function fixture(t){
  const temp=path.resolve(os.tmpdir());
  const dir=await fs.mkdtemp(path.join(temp,'snes-bak-'));
  t.after(async()=>{
    if (path.dirname(dir)===temp && /^snes-bak-[a-z0-9]+$/i.test(path.basename(dir)))
      await fs.rm(dir,{recursive:true,force:true,maxRetries:4});
  });
  return dir;
}
for (const reason of ['antes-de-fusionar','antes-de-borrar','antes-importar-wii']) {
  test(reason+' conserva dos estados distintos del mismo milisegundo', async t=>{
    const dir=await fixture(t);
    const a=await saveBackup(dir,sample('primero'),reason,date);
    const b=await saveBackup(dir,sample('segundo'),reason,date);
    assert.notEqual(a,b);
    assert.equal(await fs.readFile(path.join(dir,a),'utf8'),sample('primero'));
    assert.equal(await fs.readFile(path.join(dir,b),'utf8'),sample('segundo'));
  });
}
test('rotación de 60 respaldos combina ambos formatos y respeta archivos ajenos', async t=>{
  const dir=await fixture(t);
  for(let i=0;i<60;i++)await fs.writeFile(path.join(dir,'collection-20260101-0101'+String(i).padStart(2,'0')+'-auto.json'),sample(i));
  const other='collection-20240101-000000-manual.json';
  await fs.writeFile(path.join(dir,other),sample('ajeno'));
  const a=await saveBackup(dir,sample('a'),'antes-de-fusionar',date);
  const b=await saveBackup(dir,sample('b'),'antes-de-fusionar',date);
  const files=await fs.readdir(dir);
  assert.equal(files.length,61);
  assert.ok(files.includes(a)&&files.includes(b)&&files.includes(other));
  assert.ok(!files.includes('collection-20260101-010101-auto.json'));
  assert.ok(files.includes('collection-20260101-010102-auto.json'));
});
test('rotación mantiene los últimos 60 estados aunque se repita la hora exacta', async t=>{
  const dir=await fixture(t);
  for(let i=0;i<64;i++)await saveBackup(dir,sample(i),i%2?'antes-de-borrar':'antes-de-fusionar',date);
  const files=(await fs.readdir(dir)).sort();
  assert.equal(files.length,60);
  for (const [i,file] of files.entries()) assert.equal(await fs.readFile(path.join(dir,file),'utf8'),sample(i+4));
});
test('no desplaza respaldos válidos si el catálogo es inválido', async t=>{
  const dir=await fixture(t);
  const first=await saveBackup(dir,sample(1),'auto',date);
  await assert.rejects(saveBackup(dir,'{}','auto',date));
  await assert.rejects(saveBackup(dir,'{','auto',date));
  assert.deepEqual(await fs.readdir(dir),[first]);
  assert.equal(await fs.readFile(path.join(dir,first),'utf8'),sample(1));
});
