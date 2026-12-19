# Instalación y conservación de datos

La carpeta de distribución contiene App, Pruebas, Ejemplos y Documentación. La carpeta hermana Privado conserva los archivos del usuario. Puedes cambiar de ubicación el conjunto, manteniendo ambas carpetas al mismo nivel.

## Probar sin tocar la instalación

Ejecuta `npm test` y `npm run carga` desde la raíz de la distribución en un entorno local. Para una demostración manual usa una carpeta temporal nueva. En PowerShell puedes abrir otra ventana y ejecutar lo siguiente desde esa raíz.

```powershell
$demo = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
$env:SNES_DATA_DIR = $demo.FullName
$env:PORT = '43999'
$env:HOST = '127.0.0.1'
$env:SNES_WII_ART_AUTO = '0'
Copy-Item -LiteralPath '.\Ejemplos\collection.example.json' -Destination (Join-Path $demo.FullName 'collection.json')
node App/server.js
```

Usa el puerto elegido en el navegador. Para terminar, pulsa Ctrl+C y cierra esa ventana de PowerShell. El ejemplo no copia ilustraciones ni cuentas. Cuando faltan imágenes del mueble se muestra el nombre de la consola.

## Consulta sin conexión

Abre la app con el servidor disponible en un navegador de confianza. Para volver a abrirla sin red usa HTTPS con certificado de confianza o la dirección de bucle local en el propio equipo. En el teléfono abre la misma dirección HTTPS también la primera vez. Espera a que aparezca la **fecha de la copia local** y desaparezca el aviso de apertura sin conexión.

La primera lectura válida guarda automáticamente las fichas, incluidas las notas y las ubicaciones, en IndexedDB de ese navegador. La interfaz se guarda por separado. Cada navegador, perfil y dirección tiene su propia copia. **Borrar copia** elimina las fichas locales y desactiva el guardado en ese navegador. Para reactivarlo, usa **Guardar en este dispositivo** con el servidor conectado.

Al perder la conexión puedes consultar fichas, buscar y filtrar en modo de solo lectura. Las imágenes, los escaneos, los manuales y las consultas externas pueden necesitar conexión. La app comprueba el servidor mientras está visible y vuelve a leer la colección al reconectar. También puedes pulsar **Reintentar**. No se encolan ediciones. Si el navegador borra datos, se queda sin espacio o bloquea el almacenamiento, abre de nuevo la app con conexión y comprueba la fecha de la copia.

Para verificarlo, anota el número de copias, cierra la vista, desconecta el dispositivo y abre la misma dirección. Comprueba el total, una búsqueda y las notas de una ficha. Al volver a conectar revisa la fecha y confirma que la edición se habilita.

## Respaldos del servidor

La copia del navegador solo sirve para consulta. El servidor reserva un nombre exclusivo para cada respaldo del catálogo y verifica el contenido antes de borrar o fusionar. La importación de Wii comparte esta protección. Si falla la verificación, la operación se cancela. Se conservan hasta 60 respaldos automáticos reconocidos en ambos formatos de nombre. Para recuperar también imágenes y ajustes, respalda la raíz de datos completa.

## Rutas y configuración

- La raíz de datos predeterminada es `../Privado/Instalación/Datos`. Contiene `collection.json`, `settings.json` cuando existen ajustes, `backups`, `Imagenes Juegos`, `Juegos Wii`, `logos consolas` y `Pngs Consolas`. Se conservan los nombres internos.
- `SNES_DATA_DIR` permite indicar otra raíz de datos externa. Si viene definida en el entorno, se omite el archivo de configuración local. Usa una ruta absoluta y no uses enlaces a la carpeta de código.
- La configuración opcional está en `../Privado/Instalación/Configuración/.env`. En Ejemplos hay una plantilla sin claves. El servidor escucha en el equipo local, puerto 43827. HTTPS requiere configurar un certificado y una clave en `local-tls` dentro de la raíz de datos, con puerto 43828 por defecto.
- Las integraciones de IGDB, RetroAchievements y OpenXBL son opcionales. El catálogo manual funciona sin ellas. La descarga masiva de arte de Wii al inicio solo se habilita con `SNES_WII_ART_AUTO=1`. Consultar fichas y arte concretos puede requerir red.
- `node App/wii-import.cjs` lee las listas HTML de Wii y puede escribir el catálogo. No importes mientras haya otro escritor. `node App/aurora-assets.cjs` y `node App/aurora-derivados.cjs` procesan los materiales de Xbox 360 en la misma raíz de datos.

## Respaldo y actualización

El respaldo automático guarda hasta 60 archivos del catálogo. Conserva por separado una copia íntegra de la instalación privada con sus ajustes, imágenes, listas y manifiestos. Comprueba la restauración en una carpeta nueva antes de cambiar de versión. Al actualizar sustituye solo la distribución y conserva la carpeta privada. Las preferencias del navegador dependen de su origen.

## Materiales de cada copia

Cuando varias copias comparten un título y año, elige la copia en la parte superior de su ficha. Solo aparecen las imágenes, escaneos y materiales de la seleccionada. Cada nueva subida queda en `Materiales por copia` dentro de la raíz de datos, en una carpeta estable que depende del identificador interno. Corregir el título, el año o el código no cambia esa ubicación.

Se mantiene la lectura de los archivos anteriores en `Imagenes Juegos` cuando la carpeta identifica una sola ficha de origen. Si varias fichas coinciden, los archivos quedan en el disco sin asignación automática. Revisa su procedencia antes de volver a subirlos a la copia correcta. Una fusión explícita reúne los archivos en la copia elegida, sin sobrescribir los del mismo nombre.

Conserva toda la raíz de datos en el respaldo. Versiones anteriores a `2.0.0-pre.2` desconocen la nueva ruta. Para volver a una de ellas conserva el respaldo anterior al cambio y guarda por separado los archivos y modificaciones posteriores.

La ficha muestra la información disponible aunque IGDB omita listas. Sin credenciales, la consulta opcional a IGDB puede responder 503. Las pruebas locales no requieren cuentas externas.
