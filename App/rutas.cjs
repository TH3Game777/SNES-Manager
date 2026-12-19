'use strict';
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.resolve(__dirname, '..');
const INSTALL = path.resolve(ROOT, '..', 'Privado', 'Instalación');
// Los ensayos con una raíz explícita nunca cargan la configuración de la instalación.
if (!process.env.SNES_DATA_DIR) {
  const file = path.join(INSTALL, 'Configuración', '.env');
  if (fs.existsSync(file)) process.loadEnvFile(file);
}
const DATA_DIR = process.env.SNES_DATA_DIR ? path.resolve(process.env.SNES_DATA_DIR) : path.join(INSTALL, 'Datos');
const relative = path.relative(ROOT, DATA_DIR);
if (relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep))) {
  throw new Error('La carpeta de datos debe estar fuera del código distribuible.');
}
module.exports = { DATA_DIR, DEFAULT_PORT: 43827 };
