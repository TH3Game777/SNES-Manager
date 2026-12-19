# SNES Manager 2.0

Aplicación web local para organizar una colección de videojuegos físicos y digitales, registrar sesiones y preparar carátulas, etiquetas y manuales.

## Pruebas

Usa Node.js 26. Las dependencias están incluidas en Node. Desde el directorio que contiene este README ejecuta `npm test` para las pruebas de componentes y `npm run carga` para el ensayo de concurrencia, copia y restauración. Ambos crean datos ficticios en carpetas temporales. La carga falla si un escaneo de una copia aparece en otra. También verifica la lectura directa en ambos sentidos después de restaurar y reiniciar.

## Arranque local

Desde este directorio, `npm start` o `node App/server.js` inicia el servidor. En Windows también puedes usar `Iniciar SNES Manager.bat`. Consulta desde el mismo equipo [la interfaz local](http://127.0.0.1:43827/). Cierra el proceso con Ctrl+C. El lanzador no cierra otros procesos.

El arranque normal usa la instalación situada junto a la distribución. Si contiene un catálogo existente, se abre ese catálogo y se genera un respaldo. No arranques una segunda copia sobre los mismos datos.

Para comenzar con datos ficticios, consulta la [guía de instalación](Documentaci%C3%B3n/README.md).

En un dispositivo de confianza puedes [preparar el catálogo para consulta sin conexión](Documentaci%C3%B3n/README.md#consulta-sin-conexión). La app guarda las fichas automáticamente en IndexedDB. Usa **Borrar copia** para desactivar el guardado en ese navegador.

Para el ensayo opcional de navegador ejecuta `node Pruebas/consulta.cjs` con el módulo Playwright disponible y Chromium instalado. Puedes definir `SNES_BROWSER_PATH` con la ruta del ejecutable compatible. Este ensayo usa una colección ficticia y un perfil temporal.
