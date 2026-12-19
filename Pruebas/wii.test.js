// Pruebas del importador de listas de Wii (wii-import.cjs): cada juego queda marcado con su disco duro.
const { test } = require('node:test');
const assert = require('node:assert/strict');
// No resolver configuración personal al cargar las funciones puras del importador.
process.env.SNES_DATA_DIR = require('node:os').tmpdir();
const { parseList, diskName, combine, applyToCollection } = require('../App/wii-import.cjs');

const row = (id, t, mb) => `<div class="content-message-table-dimension-text"><a href="http://wiitdb.com/Game/${id}">${t} - ${mb} MB</a></div>`;

test('lee ID, título y tamaño de la lista HTML', () => {
  const g = parseList(row('SM2E52', '10 Minute Solution', 1030) + row('R33E69', 'AC/DC LIVE &amp; more', 2690) + row('SM2E52', 'repetido', 1));
  assert.deepEqual(g, [{ id: 'SM2E52', title: '10 Minute Solution', sizeMB: 1030 }, { id: 'R33E69', title: 'AC/DC LIVE & more', sizeMB: 2690 }]);
});

test('el nombre del disco sale del archivo', () => {
  assert.equal(diskName('listas/Juegos Wii Gym.html'), 'Disco Gym');
  assert.equal(diskName('Juegos Wii Principal.html'), 'Disco Principal');
});

test('marca cada juego con su disco y los repetidos con los dos; reimportar no duplica', () => {
  const lists = [{ disk: 'Disco Gym', games: [{ id: 'AAAE01', title: 'A', sizeMB: 10 }, { id: 'BBBE01', title: 'B', sizeMB: 20 }] },
                 { disk: 'Disco Principal', games: [{ id: 'BBBE01', title: 'B', sizeMB: 20 }, { id: 'CCCP01', title: 'C', sizeMB: 30 }] }];
  const disks = lists.map(l => l.disk);
  const data = { games: [{ id: 'x', title: 'A', platform: 'Nintendo Wii', format: 'Físico', tags: [] }] };
  assert.deepEqual(applyToCollection(data, combine(lists), disks), { added: 3, updated: 0, missing: 0 });
  const by = id => data.games.find(g => g.catalogId === id);
  assert.equal(by('AAAE01').location, 'Disco Gym');
  assert.deepEqual(by('BBBE01').tags, ['Disco Gym', 'Disco Principal']);
  assert.equal(by('CCCP01').region, 'PAL');
  assert.equal(by('AAAE01').format, 'Digital');
  // Segunda vez: C se borró del disco Principal y pasó al Gym.
  const lists2 = [{ disk: 'Disco Gym', games: [{ id: 'AAAE01', title: 'A', sizeMB: 10 }, { id: 'CCCP01', title: 'C', sizeMB: 30 }] }, { disk: 'Disco Principal', games: [] }];
  assert.deepEqual(applyToCollection(data, combine(lists2), disks), { added: 0, updated: 2, missing: 1 });
  assert.equal(data.games.length, 4);
  assert.deepEqual(by('CCCP01').tags, ['Disco Gym']);
  assert.match(by('BBBE01').location, /^Ya no está/);
});
