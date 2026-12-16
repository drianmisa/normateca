(function () {
    window.controladorLeyendasPdfDetalle?.abort();
    const controlador = new AbortController();
    window.controladorLeyendasPdfDetalle = controlador;
    let enProceso = false;

    function esVerdadero(valor) {
        return [true, "true", 1, "1"].includes(valor);
    }

    function formatearFechaClasificacion(fecha) {
        const valor = String(fecha || "").trim();
        const fechaIso = valor.match(/^(\d{4})[-/](\d{2})[-/](\d{2})(?:T|\s|$)/);
        if (fechaIso) return `${fechaIso[3]}-${fechaIso[2]}-${fechaIso[1]}`;
        const fechaLocal = valor.match(/^(\d{2})[-/](\d{2})[-/](\d{4})(?:T|\s|$)/);
        return fechaLocal ? `${fechaLocal[1]}-${fechaLocal[2]}-${fechaLocal[3]}` : "";
    }

    async function obtenerPermisos(datos) {
        const esAdmin = typeof window.usuarioEsAdminNormateca === "function"
            ? await window.usuarioEsAdminNormateca()
            : [2, 3].includes(Number(window.obtenerRolNORMATECA?.()?.permisos));
        const protegida = ["restringida", "restringido", "confidencial"].includes(
            String(datos.clasificacion || "").trim().toLowerCase()
        );
        const permiso = !esAdmin && protegida
            ? await window.obtenerPermisoDocumentoNormateca?.(datos.contenidoId)
            : null;
        return {
            esAdmin,
            puedeVer: esAdmin || !protegida || esVerdadero(permiso?.verPdf),
            puedeDescargar: esAdmin || !protegida || esVerdadero(permiso?.descargarPdf),
        };
    }

    async function registrar(accion, datos, status, mensaje) {
        try {
            await window.bitacoraService?.operationLog(
                "GET", esVerdadero(datos.historico) ? "Histórico" : "Inventario", accion,
                `${accion}: "${datos.titulo}" de la norma "${datos.tituloNorma || datos.codigo || ""}".`,
                Number(status || 500), mensaje || ""
            );
        } catch (error) {
            console.error("[Leyendas] No fue posible registrar la bitácora:", error);
        }
    }

    async function ejecutar(boton, descargar) {
        if (enProceso) return;
        enProceso = true;
        const datos = { ...boton.dataset };
        datos.titulo = datos.titulo || `Leyenda de clasificación ${datos.consecutivo || ""}`.trim();
        const accion = descargar ? "Descargar leyenda de clasificación" : "Visualizar leyenda de clasificación";
        window.mostrarLoaderPeticion?.();
        try {
            if (!datos.contenidoId || !datos.leyendaId) {
                throw new Error("No se encontraron los identificadores de la norma y de la leyenda.");
            }
            const esHistorico = esVerdadero(datos.historico);
            if (esHistorico && !datos.versionId) {
                throw new Error("No se encontró el identificador de la versión histórica de la leyenda.");
            }
            const permisos = await obtenerPermisos(datos);
            if (!permisos.puedeVer || (descargar && !permisos.puedeDescargar)) {
                const error = new Error(descargar
                    ? "No tiene permiso para descargar esta leyenda."
                    : "No tiene permiso para ver esta leyenda.");
                error.statusCode = 403;
                throw error;
            }
            sessionStorage.setItem("functional-id", accion);
            if (typeof window.tokenizerTransactionId !== "function" || typeof window.apiFetch !== "function") {
                throw new Error("No se encuentran disponibles los servicios de consulta.");
            }
            await window.tokenizerTransactionId();
            const response = await window.apiFetch(
                "normativas",
                esHistorico
                    ? `/api/v1/historico/normas/${encodeURIComponent(datos.contenidoId)}/versiones/${encodeURIComponent(datos.versionId)}/leyendas/${encodeURIComponent(datos.leyendaId)}/url-descarga`
                    : `/api/v1/inventario/normas/${encodeURIComponent(datos.contenidoId)}/leyendas/${encodeURIComponent(datos.leyendaId)}/url-descarga`
            );
            const resultado = response?.data;
            const status = Number(resultado?.errorMessageDTO?.statusCode || resultado?.statusCode || response?.status || 500);
            if (!response || response.ok === false || status >= 400 || typeof resultado?.dataResponse !== "string" || !resultado.dataResponse.trim()) {
                const error = new Error(resultado?.errorMessageDTO?.message || resultado?.message || "No fue posible obtener el PDF de la leyenda.");
                error.statusCode = status >= 400 ? status : 500;
                throw error;
            }
            const url = new URL(resultado.dataResponse, window.apiConfig?.normativas || window.location.origin);
            if (!["http:", "https:"].includes(url.protocol)) throw new Error("La URL del PDF no es válida.");
            if (descargar) {
                url.searchParams.set("download", "true");
                const enlace = document.createElement("a");
                enlace.href = url.href;
                enlace.download = `${datos.titulo}.pdf`;
                enlace.target = "_blank";
                enlace.rel = "noopener";
                enlace.style.display = "none";
                document.body.appendChild(enlace);
                enlace.click();
                enlace.remove();
            } else {
                if (typeof window.abrirVisorDocumento !== "function") throw new Error("El visor de documentos no está disponible.");
                url.searchParams.delete("download");
                const tituloLeyenda = String(datos.nombreArchivo ?? "").trim() ||
                    ["Leyenda clasificación", formatearFechaClasificacion(datos.fechaClasificacion)].filter(Boolean).join(" ");
                await window.abrirVisorDocumento({
                    tipo: "NORMA", id: datos.contenidoId, contenidoId: datos.contenidoId,
                    idContenido: datos.contenidoId, versionId: datos.versionId,
                    idArchivo: datos.documentoId, documentoId: datos.documentoId,
                    titulo: tituloLeyenda, tituloNorma: tituloLeyenda, codigo: datos.codigo,
                    nombre: datos.titulo, nombreArchivo: `${datos.titulo}.pdf`, extensionArchivo: "pdf",
                    clasificacion: datos.clasificacion, icono: "bi bi-file-earmark-pdf",
                    rutaPdf: url.href, ruta: url.href,
                    mostrarCodigo: false, mostrarClasificacion: false, mostrarTituloNorma: true,
                    mostrarFechaVigencia: false, mostrarFechaActualizacion: false,
                    mostrarActualizar: false, mostrarEliminar: false, mostrarActualizarNorma: false,
                    mostrarAgregarFormato: false, mostrarBoton: false,
                    mostrarDescargar: permisos.puedeDescargar,
                    mostrarHome: true, tipoHome: "icono", iconoHome: "bi bi-house-fill",
                    textoHome: "Pantalla principal", rutaHome: "/web/normateca/inicio",
                });
                // El botón del visor usa el servicio de leyendas, no el de archivos de Inventario.
                const botonDescarga = document.querySelector("#modal-visor-documento .btn-descargar");
                if (botonDescarga) {
                    botonDescarga.classList.remove("btn-descargar", "descargar-registro-inventario");
                    botonDescarga.classList.add("btn-descargar-leyenda-clasificacion");
                    Object.assign(botonDescarga.dataset, datos);
                }
            }
            await registrar(accion, datos, status, resultado.message || "Consulta exitosa");
        } catch (error) {
            await registrar(accion, datos, error?.statusCode || 500, error.message);
            window.abrirModal?.({
                paso: 2, tipo: "Error", titulo: Number(error?.statusCode) === 403 ? "Sin permiso" : "Error",
                contenido: error.message || "No fue posible consultar la leyenda.", btnAceptar: "Cerrar",
            });
        } finally {
            enProceso = false;
            window.ocultarLoaderPeticion?.();
        }
    }

    document.addEventListener("click", function (event) {
        const boton = event.target.closest(".btn-ver-leyenda-clasificacion, .btn-descargar-leyenda-clasificacion");
        if (!boton) return;
        event.preventDefault();
        event.stopPropagation();
        ejecutar(boton, boton.classList.contains("btn-descargar-leyenda-clasificacion"));
    }, { signal: controlador.signal });
})();
