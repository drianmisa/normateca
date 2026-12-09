# Visor con librerías alojadas en Liferay

La integración de esta carpeta carga las librerías por sus URL directas desde **Documentos y multimedia**. No hace falta crear fragmentos para las librerías. El visor sigue siendo un fragmento y conserva `window.abrirVisorDocumento(config)` y las llamadas actuales.

## Archivos que se suben a LIBRERIAS JS

Subir estos cinco archivos, sin cambiar sus nombres ni su extensión:

| Archivo | Propiedad de configuración |
| --- | --- |
| `JSZIP-3.10.1.js` | `jsZipUrl` |
| `DOCX-PREVIEW-0.3.6.js` | `docxPreviewUrl` |
| `SHEETJS-0.18.5.js` | `sheetJsUrl` |
| `PDFJS-3.11.174.js` | `pdfJsUrl` |
| `pdf.worker.min.js` | `pdfWorkerUrl` |

Los primeros cuatro incluyen las librerías y su adaptación para exponer los métodos en `window` aunque Liferay disponga de AMD/CommonJS. Se ejecutan como scripts cargados por el visor. El worker conserva el contenido distribuido por PDF.js y se inicia por separado; no se agrega como script de la página.

## Subida y configuración

1. Abrir el sitio **Normateca → Contenido y datos → Documentos y multimedia → LIBRERIAS JS**.
2. Cargar los cinco archivos anteriores. Dar acceso a los roles que usan el visor; según la versión, se requieren permisos de **Ver** y **Descargar**.
3. Copiar la URL directa de cada archivo desde sus detalles. No usar la URL de la carpeta, la administración o una página de vista previa.
4. Abrir `VISOR-DINAMICO-LIBRERIAS-LOCALES.html` y buscar el bloque **CONFIGURAR AQUÍ**, al principio de su `<script>`. Pegar las cinco URL entre las comillas correspondientes:

   ```js
   window.rutasLibreriasVisorNormateca = {
       jsZipUrl: "/documents/d/normateca/jszip-3-10-1",
       docxPreviewUrl: "/documents/d/normateca/docx-preview-0-3-6",
       sheetJsUrl: "/documents/d/normateca/sheetjs-0-18-5",
       pdfJsUrl: "/documents/d/normateca/pdfjs-3-11-174",
       pdfWorkerUrl: "/documents/d/normateca/pdf-worker-min",
   };
   ```

   Se admite una URL completa o una ruta relativa desde `/documents/` que haya generado Liferay. Se recomienda el mismo dominio del sitio. El nombre `LIBRERIAS JS` no basta para calcular las URL: dependen de los identificadores y de la configuración real de Liferay.

5. Usar el contenido de esa copia en lugar del fragmento del visor original y publicar. No instalar ambos visores en la misma página porque comparten función e identificadores. No se necesitan los cuatro fragmentos JavaScript de la propuesta anterior.
6. Probar DOCX, XLS/XLSX y un PDF protegido con los roles habituales. En Red del navegador, comprobar que las librerías y el worker se descargan desde las URL internas configuradas.

Las cinco rutas relativas están configuradas con la estructura proporcionada para QA. La ruta de PDF.js fue proporcionada explícitamente; las otras cuatro siguen el mismo patrón a partir de sus nombres de archivo. Al subirlos, comprobar que sus URL amigables coincidan con estos valores y ajustar cualquier diferencia. Esta copia no intenta descargar las librerías ni el worker desde los CDN anteriores. Una ruta sin configurar produce un error en el flujo de visualización existente.

## Comportamiento de carga

- Las librerías se descargan cuando las requiere el tipo de archivo que se abre.
- DOCX carga primero JSZip y después DOCX Preview.
- Excel carga SheetJS.
- El flujo de PDF protegido carga PDF.js y configura la URL del worker. Ambos deben conservar la versión **3.11.174**.
- Las cargas simultáneas del mismo archivo comparten una promesa para evitar descargas duplicadas. Si una carga de red falla, un nuevo intento puede volver a solicitar el script. Una carga sin respuesta termina con error a los 15 segundos.
- Si los métodos de una librería ya están disponibles, se reutilizan.
- Los parámetros existentes `jsZipUrl`, `docxPreviewUrl`, `sheetJsUrl`, `pdfJsUrl` y `pdfWorkerUrl` también se pueden enviar en la configuración de una llamada al visor para sustituir sus valores predeterminados.

Los archivos de Documentos y multimedia deben ser accesibles para el usuario y entregarse como JavaScript compatible, por ejemplo `text/javascript`. Si la instancia rechaza `.js` o devuelve un tipo incompatible, se deben publicar como recursos estáticos del tema, módulo o extensión de cliente y usar sus URL directas en el mismo bloque. No se resuelve renombrando los archivos como `.txt`.

## Alcance y originales

`MODALES/VISOR-DIMAMICO.html` se mantiene sin modificaciones. Esta copia conserva el renderizado, las acciones, las protecciones, los permisos y las peticiones de documentos del visor; cambia la obtención de sus librerías.

La visualización de Word `.doc` conserva Microsoft Office Online: es un servicio externo y no forma parte de los cinco archivos. DOCX usa la librería local.

`FUENTES.json` conserva las direcciones originales y los SHA-256 de las distribuciones descargadas antes de adaptar su carga. Los archivos `LICENCIA-*.txt` deben conservarse junto con las librerías. Se retiró la referencia al mapa de código fuente de DOCX porque no es necesario para ejecutarlo.

## Verificación

Se comprueba localmente la sintaxis y la carga mediante scripts en un entorno simulado, con las librerías reales. La publicación, los permisos de acceso y el tipo de contenido de las URL generadas deben verificarse en la instancia de Liferay.

Referencias: [Subir archivos](https://learn.liferay.com/w/dxp/digital-asset-management/uploading-and-managing/uploading-files), [URL de documentos](https://learn.liferay.com/w/dxp/digital-asset-management/uploading-and-managing/configuring-document-urls), [Permisos](https://learn.liferay.com/w/dxp/digital-asset-management/publishing-and-sharing/managing-document-access/documents-and-media-permissions-reference).
