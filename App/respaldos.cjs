'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const KEEP = 60;
const names = /^collection-(\d{8}-\d{6})-(?:(\d{3})-(\d{6})-)?(inicio|auto|antes-de-fusionar|antes-de-borrar|antes-importar-wii)\.json$/;
const pad = (n, width=2) => String(n).padStart(width, '0');

function backupStamp(d = new Date()) {
  return String(d.getFullYear()) + pad(d.getMonth()+1) + pad(d.getDate()) + '-' +
    pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
}

// Los nombres anteriores no incluían milisegundos. Conservar ambos formatos en la rotación.
async function rotate(folder, newest) {
  const previous = [];
  for (const entry of await fs.readdir(folder, {withFileTypes:true})) {
    if (!entry.isFile() || entry.name === newest) continue;
    const m = names.exec(entry.name);
    if (m) previous.push({name:entry.name, order:m[1] + (m[2] || '000') + (m[3] || '000000')});
  }
  previous.sort((a,b)=>b.order.localeCompare(a.order) || b.name.localeCompare(a.name));
  for (const old of previous.slice(KEEP-1)) await fs.unlink(path.join(folder,old.name));
}

async function saveBackup(folder, raw, reason, date = new Date()) {
  const bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
  const parsed = JSON.parse(bytes.toString('utf8'));
  if (!Array.isArray(parsed?.games)) throw new Error('El catálogo no tiene una lista de juegos válida.');
  const stamp = backupStamp(date) + '-' + pad(date.getMilliseconds(),3);
  await fs.mkdir(folder, {recursive:true});
  // Reservar cada nombre en el sistema de archivos, incluso si se repite el milisegundo.
  let next = 1;
  for (const name of await fs.readdir(folder)) {
    const m = names.exec(name);
    if (m && m[1] + '-' + m[2] === stamp) next = Math.max(next, Number(m[3]) + 1);
  }
  for (let n=next; n<1000000; n++) {
    const name = 'collection-' + stamp + '-' + pad(n,6) + '-' + reason + '.json';
    if (!names.test(name)) throw new Error('Motivo de respaldo no válido.');
    const file = path.join(folder,name);
    let handle;
    try { handle = await fs.open(file,'wx'); }
    catch (err) { if (err.code === 'EEXIST') continue; throw err; }
    try {
      try { await handle.writeFile(bytes); await handle.sync(); }
      finally { await handle.close(); }
      if (!(await fs.readFile(file)).equals(bytes)) throw new Error('El respaldo no coincide con el catálogo.');
    } catch (error) {
      // Solo se retira el archivo incompleto que esta llamada acaba de reservar.
      await fs.unlink(file).catch(()=>{});
      throw error;
    }
    await rotate(folder,name);
    return name;
  }
  throw new Error('No se pudo reservar un nombre para el respaldo.');
}
module.exports = { backupStamp, saveBackup };
