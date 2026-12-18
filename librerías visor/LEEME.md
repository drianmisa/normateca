# Visor con librerías alojadas en Liferay

La integración de esta carpeta carga las librerías por sus URL directas desde **Documentos y multimedia**. No hace falta crear fragmentos para las librerías. El visor sigue siendo un fragmento y conserva `window.abrirVisorDocumento(config)` y las llamadas actuales.

## Archivos que se suben a LIBRERIAS JS

Subir estos tres archivos, sin cambiar sus nombres ni su extensión:

| Archivo | Propiedad de configuración |
| --- | --- |
| `OFFICE-ENGINE-0.22.0.js` | `wordEngineUrl` |
| `PDFJS-3.11.174.js` | `pdfJsUrl` |
| `pdf.worker.min.js` | `pdfWorkerUrl` |

Office Engine incluye su propio motor, React y el worker de Word en un solo archivo. Expone `window.OfficeEngine` y no necesita cabeceras especiales del servidor. PDF.js conserva su adaptación para Liferay. El worker de PDF.js se inicia por separado; no se agrega como script de la página. SheetJS ya no se carga ni se utiliza en esta copia.

### Cambio del motor de Word

DOC y DOCX usan ahora **Office Engine 0.22.0**, alojado en Liferay. La copia del visor ya no utiliza Microsoft Office Online, JSZip ni DOCX Preview. Los archivos anteriores se conservan en esta carpeta como referencia, pero no hay que cargarlos para esta copia.

1. Subir `OFFICE-ENGINE-0.22.0.js` a **LIBRERIAS JS**.
2. Comprobar que su URL directa sea `/documents/d/normateca/office-engine-0-22-0`; ajustar `wordEngineUrl` si Liferay genera otra URL.
3. Reemplazar el fragmento por el contenido actualizado de `VISOR-DINAMICO-LIBRERIAS-LOCALES.html`.
4. Mantener las URL actuales de PDF.js y su worker. No hace falta volver a subirlos si ya están publicados.

El paquete lleva licencia MIT. Se incluyen `LICENCIA-OFFICE-ENGINE.txt` y `LICENCIAS-TERCEROS-OFFICE-ENGINE.txt`; conservar ambos avisos al distribuirlo. Fuente y SHA256 están en `FUENTES.json`.

## Subida y configuración

1. Abrir el sitio **Normateca → Contenido y datos → Documentos y multimedia → LIBRERIAS JS**.
2. Cargar los tres archivos anteriores. Dar acceso a los roles que usan el visor; según la versión, se requieren permisos de **Ver** y **Descargar**.
3. Copiar la URL directa de cada archivo desde sus detalles. No usar la URL de la carpeta, la administración o una página de vista previa.
4. Abrir `VISOR-DINAMICO-LIBRERIAS-LOCALES.html` y buscar `window.rutasLibreriasVisorNormateca`, al principio de su `<script>`. Pegar las tres URL entre las comillas correspondientes:

   ```js
   window.rutasLibreriasVisorNormateca = {
       wordEngineUrl: "/documents/d/normateca/office-engine-0-22-0",
       pdfJsUrl: "/documents/d/normateca/pdfjs-3-11-174",
       pdfWorkerUrl: "/documents/d/normateca/pdf-worker-min",
   };
   ```

   Se admite una URL completa o una ruta relativa desde `/documents/` que haya generado Liferay. Se recomienda el mismo dominio del sitio. El nombre `LIBRERIAS JS` no basta para calcular las URL: dependen de los identificadores y de la configuración real de Liferay.

5. Usar el contenido de esa copia en lugar del fragmento del visor original y publicar. No instalar ambos visores en la misma página porque comparten función e identificadores. No se necesitan fragmentos JavaScript para las librerías.
6. Probar DOC, DOCX y un PDF protegido con los roles habituales. En Red del navegador, comprobar que las librerías y el worker se descargan desde las URL internas configuradas. Excel conserva la información del archivo y las acciones permitidas, sin vista previa ni aviso de formato incompatible.

Las tres rutas relativas están configuradas con la estructura proporcionada para QA. La ruta de PDF.js fue proporcionada explícitamente; las otras siguen el mismo patrón a partir de sus nombres de archivo. Al subirlos, comprobar que sus URL amigables coincidan con estos valores y ajustar cualquier diferencia. Esta copia no intenta descargar las librerías ni el worker desde los CDN anteriores. Una ruta sin configurar produce un error en el flujo de visualización existente.

## Comportamiento de carga

- Las librerías se descargan cuando las requiere el tipo de archivo que se abre.
- DOC y DOCX cargan el mismo Office Engine. Ambos se obtienen con las credenciales y cabeceras del flujo actual y se procesan en el navegador, sin enviar el archivo a un servicio externo.
- El visor Word queda en modo lectura y ajustado al ancho. Sus menús de edición, apertura, descarga e impresión están desactivados; la descarga sigue pasando por el botón y los permisos del sistema.
- Al cerrar o sustituir el modal se desmonta el visor Word y se libera su worker.
- Excel no se renderiza ni carga SheetJS. Los formatos sin vista previa conservan sus datos y acciones permitidas; no se crea el aviso de formato no compatible.
- El flujo de PDF protegido carga PDF.js y configura la URL del worker. Ambos deben conservar la versión **3.11.174**.
- Las cargas simultáneas del mismo archivo comparten una promesa para evitar descargas duplicadas. Si una carga de red falla, un nuevo intento puede volver a solicitar el script. Una carga sin respuesta termina con error a los 15 segundos.
- Si los métodos de una librería ya están disponibles, se reutilizan.
- Los parámetros `wordEngineUrl`, `pdfJsUrl` y `pdfWorkerUrl` también se pueden enviar en la configuración de una llamada al visor para sustituir sus valores predeterminados.

### Compatibilidad de Word

El motor admite DOC de Word 97–2003 y DOCX. No admite documentos cifrados con contraseña ni DOC de Word 6/95 o anteriores; algunos elementos avanzados, fuentes o imágenes EMF/WMF pueden verse diferentes. Probar los documentos reales de Normateca antes de publicar el cambio en producción. La integración usa un worker creado con `blob:`; si el servidor ya aplica una política CSP que lo prohíbe, esa política debe permitirlo para esta vista.

Los archivos de Documentos y multimedia deben ser accesibles para el usuario y entregarse como JavaScript compatible, por ejemplo `text/javascript`. Si la instancia rechaza `.js` o devuelve un tipo incompatible, se deben publicar como recursos estáticos del tema, módulo o extensión de cliente y usar sus URL directas en el mismo bloque. No se resuelve renombrando los archivos como `.txt`.

## Alcance y originales

`MODALES/VISOR-DIMAMICO.html` se mantiene como original de referencia. Esta copia conserva las acciones, las protecciones, los permisos, las peticiones de documentos y el renderizado de PDF. Para Word sustituye los dos renderizadores anteriores por Office Engine; para Excel ya no crea una vista previa ni utiliza SheetJS.

La visualización de Word `.doc` y `.docx` es local al navegador. El archivo se obtiene desde su ruta de Liferay y no se envía a Microsoft ni a otro servicio de conversión.

`FUENTES.json` conserva las direcciones originales y los SHA-256 de las distribuciones descargadas antes de adaptar su carga. Los archivos `LICENCIA-*.txt` deben conservarse junto con las librerías. Se retiró la referencia al mapa de código fuente de DOCX porque no es necesario para ejecutarlo.

## Verificación

Tras retirar Excel se verificaron 18 comprobaciones locales: XLS/XLSX sin carga de SheetJS, sin vista previa ni aviso; otros formatos sin vista previa; datos y permisos de descarga conservados; DOC, DOCX, PDF normal/protegido y errores de Word inválido. La prueba no necesitó cabeceras de aislamiento ni servicios externos. La publicación, los permisos de acceso, las políticas CSP y el tipo de contenido de las URL generadas deben verificarse en la instancia de Liferay.

Motor Word: [Office Engine](https://github.com/p10node/office-engine). El paquete distribuido se fijó en la versión 0.22.0.

Referencias: [Subir archivos](https://learn.liferay.com/w/dxp/digital-asset-management/uploading-and-managing/uploading-files), [URL de documentos](https://learn.liferay.com/w/dxp/digital-asset-management/uploading-and-managing/configuring-document-urls), [Permisos](https://learn.liferay.com/w/dxp/digital-asset-management/publishing-and-sharing/managing-document-access/documents-and-media-permissions-reference).
