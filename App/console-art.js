// Fuente compartida por el servidor y la interfaz: nombre de consola -> PNG del mueble.
(function (root) {
  const artwork = {
    'Family': 'famicon.png', 'NES': 'NES.png', 'SNES': 'SNES.png', 'Nintendo 64': 'N64.png',
    'PS1': 'ps1.png', 'PS2': 'PS2-Fat.png', 'PS3': 'PS3 superslim.png', 'PS4': 'PS4Dorada.png',
    'Xbox': 'Xbox.png', 'Xbox 360': 'Xbox360.png', 'Nintendo Wii': 'NintendoWii.png',
    'Nintendo Wii U': 'NintendoWiiU.png', 'GameCube': 'GameCube.png',
    'Game Boy Advance': 'Gameboy Advance.png', 'PS Vita': 'PS VIta.png'
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = artwork;
  if (root) root.CONSOLE_ARTWORK = artwork;
})(typeof window !== 'undefined' ? window : globalThis);
