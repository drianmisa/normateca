
(async () => {
    // Retirar el listener de la página anterior antes de cualquier petición.
    if (window.Liferay && window.informacionEventoNavigate) {
        window.Liferay.detach("endNavigate", window.informacionEventoNavigate);
    }
    if (!(window.detalleInventarioCargasIniciales instanceof WeakMap)) {
        window.detalleInventarioCargasIniciales = new WeakMap();
    }
    let cargaDetallePendiente = null;

    const rolNORMATECA = window.obtenerRolNORMATECA?.() || null;

    const rolUsuario = rolNORMATECA?.nombre || "";
    const nivelPermiso = Number(rolNORMATECA?.permisos ?? -1);

    const esLectorNORMATECA = nivelPermiso === 1;
    async function obtenerPermisoAdminNormateca() {
        try {
            if (typeof window.usuarioEsAdminNormateca === "function") {
                return await window.usuarioEsAdminNormateca();
            }

            const userGroupsStorage = sessionStorage.getItem("userGroups");

            if (!userGroupsStorage) {
                return false;
            }

            const userGroups = JSON.parse(userGroupsStorage);

            if (!Array.isArray(userGroups)) {
                return false;
            }

            return userGroups.some(function (grupo) {
                const codigo = String(grupo?.codigo || "")
                    .trim()
                    .toLowerCase();

                return (
                    codigo === "normateca-admin-principal" || codigo === "normateca-admin"
                );
            });
        } catch (error) {
            console.error(
                "No fue posible validar los permisos de administrador:",
                error
            );

            return false;
        }
    }

    async function obtenerPermisoNormaDetalle(contenidoId, intentos = 50) {
        const idBuscado = String(contenidoId ?? "").trim();

        if (!idBuscado) {
            return null;
        }

        for (let i = 0; i < intentos; i++) {
            const permisosStorage = sessionStorage.getItem("permisos");

            if (permisosStorage !== null) {
                try {
                    const permisos = JSON.parse(permisosStorage);

                    if (!Array.isArray(permisos)) {
                        return null;
                    }

                    return (
                        permisos.find(function (permiso) {
                            return (
                                permiso &&
                                String(permiso.contenidoId ?? "").trim() === idBuscado
                            );
                        }) || null
                    );
                } catch (error) {
                    console.error(
                        "[PERMISOS] No fue posible interpretar los permisos:",
                        error
                    );

                    return null;
                }
            }

            await new Promise(function (resolve) {
                setTimeout(resolve, 200);
            });
        }

        return null;
    }

    function obtenerInformacionTabla() {
        if (cargaDetallePendiente) return cargaDetallePendiente;
        cargaDetallePendiente = Promise.resolve().then(cargarInformacionDetalle).finally(function () {
            cargaDetallePendiente = null;
        });
        return cargaDetallePendiente;
    }

    function mostrarBotonRegresarDetalle() {
        const contenedor = document.getElementById("tabla-dinamica");
        if (!contenedor) return;
        let barra = contenedor.querySelector("#detalle-inventario-regresar");
        if (!barra) {
            barra = document.createElement("div");
            barra.id = "detalle-inventario-regresar";
            barra.className = "pt-5 mb-4 d-flex justify-content-start";
            barra.innerHTML = `<button type="button" class="btn btn-primary btn-regresar">
                <i class="bi bi-arrow-left"></i> Regresar
            </button>`;
            contenedor.prepend(barra);
        }
        barra.hidden = false;
    }

    async function cargarInformacionDetalle() {
        mostrarBotonRegresarDetalle();
        window.mostrarLoaderPeticion();

        try {
            sessionStorage.setItem("functional-id", "Consulta inventario Normativas");

            const params = new URLSearchParams(window.location.search);
            const esHistorico = params.get("historico") === "true";
            const idDocumento = esHistorico ? params.get("contenidoId") : params.get("id");
            const versionHistorica = esHistorico ? params.get("versionId") || params.get("id") : "";

            if (!idDocumento) {
                console.warn(esHistorico
                    ? "No se encontró el parámetro 'contenidoId' en la URL."
                    : "No se encontró el parámetro 'id' en la URL.");
                return;
            }

            if (esHistorico && !versionHistorica) {
                console.warn("No se encontró el identificador de la versión histórica en la URL.");
                return;
            }

            if (typeof window.tokenizerTransactionId !== "function") {
                return;
            }

            await window.tokenizerTransactionId();

            const response = await window.apiFetch(
                "normativas",
                esHistorico
                    ? `/api/v1/historico/normas/${encodeURIComponent(idDocumento)}/versiones/${encodeURIComponent(versionHistorica)}`
                    : `/api/v1/inventario/detalle/${idDocumento}`
            );

            const statusDetalle = Number(response?.data?.errorMessageDTO?.statusCode ||
                response?.data?.statusCode || response?.status);
            const contenidoNoEncontrado = statusDetalle === 404 &&
                String(response?.data?.errorMessageDTO?.message || response?.data?.message || "")
                    .trim().toLowerCase() === "contenido no encontrado";
            if (contenidoNoEncontrado) {
                response.data = { ...response.data, dataResponse: [] };
            }

            const esAdmin = await obtenerPermisoAdminNormateca();

            const dataResponse = response?.data?.dataResponse;

            const detalleRecibido = Array.isArray(dataResponse)
                ? dataResponse[0]
                : dataResponse;
            // En el 404 conocido continuar por el renderizado normal con filas vacías.
            const detalle = esHistorico && detalleRecibido ? {
                ...detalleRecibido,
                id: idDocumento,
                versionId: versionHistorica,
                tipo: detalleRecibido.tipo || "NORMA",
                vigencia: detalleRecibido.vigencia ?? detalleRecibido.fechaVigencia ?? "",
                fechaModificacion: detalleRecibido.fechaModificacion ?? detalleRecibido.ultimaActualizacion ?? "",
                documentoPrincipal: {
                    ...detalleRecibido.documentoPrincipal,
                    id: detalleRecibido.idDocumentoPrincipal ?? detalleRecibido.documentoPrincipal?.id ?? "",
                },
            } : detalleRecibido || (contenidoNoEncontrado ? {} : null);

            if (!detalle) {
                if (!contenidoNoEncontrado) console.warn("No se recibió información del detalle.");
                return response?.data;
            }

            if (!contenidoNoEncontrado) {
                pintarEncabezadoDetalle(detalle, esAdmin, esHistorico);
            } else {
                document.getElementById("detalle-documento-header")?.remove();
            }

            const tipo = contenidoNoEncontrado ? "NORMA" : String(detalle.tipo || "").trim().toUpperCase();
            const esVerdadero = (valor) => [true, "true", 1, "1"].includes(valor);
            let enciclopedia = null;
            if (tipo === "NORMA" && !contenidoNoEncontrado) {
                try {
                    const respuestaEnciclopedia = await window.apiFetch(
                        "normativas",
                        esHistorico
                            ? `/api/v1/historico/normas/${encodeURIComponent(idDocumento)}/versiones/${encodeURIComponent(versionHistorica)}/enciclopedia`
                            : `/api/v1/inventario/normas/${encodeURIComponent(detalle.id ?? idDocumento)}/enciclopedia`
                    );
                    const resultado = respuestaEnciclopedia?.data;
                    const status = Number(resultado?.errorMessageDTO?.statusCode || resultado?.statusCode || respuestaEnciclopedia?.status || 500);
                    if (!respuestaEnciclopedia || respuestaEnciclopedia.ok === false || status >= 400 ||
                        !resultado?.dataResponse || typeof resultado.dataResponse !== "object" || Array.isArray(resultado.dataResponse)) {
                        throw new Error(resultado?.errorMessageDTO?.message || resultado?.message || "No fue posible consultar las leyendas de clasificación.");
                    }
                    enciclopedia = resultado.dataResponse;
                } catch (error) {
                    console.error("[Detalle inventario] Consulta de Enciclopedia:", error);
                }
            }
            if (tipo === "NORMA" && !contenidoNoEncontrado) {
                pintarAsociacionDetalle(enciclopedia?.asociacion);
            }
            const mostrarLeyendas = enciclopedia?.tipoEnciclopedia === true &&
                (!esHistorico || (Array.isArray(enciclopedia.leyendas) && enciclopedia.leyendas.length > 0));
            const tipoEnciclopediaActual = typeof enciclopedia?.tipoEnciclopedia === "boolean"
                ? enciclopedia.tipoEnciclopedia
                : esVerdadero(detalle.tipoEnciclopedia);
            if (tipo === "NORMA" && /^N-\d+$/i.test(String(detalle.codigo || "").trim()) &&
                esAdmin && !esHistorico && !contenidoNoEncontrado) {
                pintarControlTipoEnciclopedia(detalle, tipoEnciclopediaActual, idDocumento);
            }
            const tieneNormas = esVerdadero(detalle.tieneNormasAdjuntas) ||
                (Array.isArray(detalle.normasAdjuntas) && detalle.normasAdjuntas.length > 0);
            const tieneFormatos = esVerdadero(detalle.tieneFormatosAdjuntos) ||
                (Array.isArray(detalle.formatosAdjuntos) && detalle.formatosAdjuntos.length > 0);
            const cargarFormatosNorma = tipo === "NORMA" && tieneFormatos && !esHistorico;
            const puedeEliminarFormatoNorma = esAdmin && !esHistorico;
            let recursosFormatos = esHistorico
                ? obtenerRecursosPorTipo({ tieneFormatosAdjuntos: true, formatosAdjuntos: detalle.formatosAdjuntos })
                : [];
            let errorFormatos = "";
            let normasHistoricas = [];
            if (esHistorico && tipo === "NORMA" && !contenidoNoEncontrado) {
                try {
                    const respuestaAdjuntas = await window.apiFetch(
                        "normativas",
                        `/api/v1/historico/normas/${encodeURIComponent(idDocumento)}/adjuntas`
                    );
                    const resultado = respuestaAdjuntas?.data;
                    const status = Number(resultado?.errorMessageDTO?.statusCode || resultado?.statusCode || respuestaAdjuntas?.status || 500);
                    if (!respuestaAdjuntas || respuestaAdjuntas.ok === false || status >= 400 || !Array.isArray(resultado?.dataResponse)) {
                        throw new Error(resultado?.errorMessageDTO?.message || resultado?.message || "No fue posible consultar las normas adjuntas históricas.");
                    }
                    normasHistoricas = resultado.dataResponse.map(function (norma) {
                        return {
                            ...norma,
                            id: norma.id ?? norma.contenidoId,
                            tipo: "NORMA_ADJUNTA",
                            vigencia: norma.vigencia ?? norma.fechaVigencia ?? "",
                            fechaModificacion: norma.fechaModificacion ?? norma.ultimaActualizacion ?? "",
                            documentoPrincipal: {
                                ...norma.documentoPrincipal,
                                id: norma.documentoPrincipal?.id ?? norma.idDocumentoPrincipal ?? "",
                            },
                        };
                    });
                } catch (error) {
                    console.error("[Detalle inventario] Consulta de adjuntas históricas:", error);
                }
            }

            if (typeof window.crearTablaDinamica !== "function") {
                console.error("crearTablaDinamica no existe");
                return;
            }

            const vistas = [];
            const mostrarTablas = !esHistorico || !contenidoNoEncontrado;
            const vistaSolicitada = !esHistorico && tipo === "NORMA"
                ? String(params.get("vistaAdjuntos") || "").trim().toLowerCase()
                : "";
            const vistaAdjuntos = ["ambos", "normas", "formatos", "ninguno"].includes(vistaSolicitada)
                ? vistaSolicitada : "ambos";
            if (mostrarTablas && tipo === "NORMA") {
                const normasAdjuntas = obtenerRecursosPorTipo({
                    ...detalle, tieneNormasAdjuntas: true, tieneFormatosAdjuntos: false,
                    ...(esHistorico ? { normasAdjuntas: normasHistoricas } : {}),
                });
                if ((vistaAdjuntos === "ambos" || vistaAdjuntos === "normas") &&
                    (!esHistorico || normasAdjuntas.length > 0)) {
                    vistas.push({ formatos: false, recursos: normasAdjuntas });
                }
                if (!esHistorico || recursosFormatos.length > 0) {
                    vistas.push({ formatos: true, recursos: recursosFormatos });
                }
            } else if (mostrarTablas) {
                const recursos = obtenerRecursosPorTipo(detalle);
                if (!esHistorico || recursos.length > 0) {
                    vistas.push({ formatos: false, recursos });
                }
            }
            const tieneVistaPrincipal = vistas.some((vista) => !vista.formatos);
            const tieneVistaFormatosNorma = tipo === "NORMA" && vistas.some((vista) => vista.formatos);
            const contenedorPrincipal = document.querySelector("#tabla-dinamica");
            prepararContenedoresLeyendas(contenedorPrincipal, mostrarLeyendas);
            document.getElementById("aviso-leyendas-clasificacion")?.remove();
            if (esHistorico || !tieneVistaPrincipal) {
                document.getElementById("mensaje-sin-resultados-detalle")?.remove();
                [contenedorPrincipal, document.getElementById("tabla-normas-adjuntas-detalle")].forEach(function (tabla) {
                    if (tabla?.eventoBusquedaTablaDetalle) {
                        document.removeEventListener("input", tabla.eventoBusquedaTablaDetalle);
                        delete tabla.eventoBusquedaTablaDetalle;
                    }
                });
            }
            // La ficha histórica aporta cabecera y formatos; las hijas se consultan por contenido padre.
            Array.from(contenedorPrincipal?.children || []).forEach(function (elemento) {
                if (elemento.id === "detalle-documento-header" || elemento.id === "detalle-inventario-regresar") return;
                if (elemento.id === "tabla-leyendas-clasificacion" && mostrarLeyendas) {
                    elemento.hidden = false;
                    delete elemento.dataset.ocultoPorHistorico;
                    return;
                }
                if (!tieneVistaPrincipal) {
                    if (!elemento.hidden) elemento.dataset.ocultoPorHistorico = "true";
                    elemento.hidden = true;
                    elemento.querySelectorAll("tbody").forEach((cuerpo) => cuerpo.replaceChildren());
                } else {
                    [elemento, ...elemento.querySelectorAll('[data-oculto-por-historico="true"]')].forEach(function (seccion) {
                        if (seccion.dataset.ocultoPorHistorico === "true") {
                            seccion.hidden = false;
                            delete seccion.dataset.ocultoPorHistorico;
                        }
                    });
                }
            });
            const tablaFormatosAnterior = document.getElementById("tabla-formatos-adjuntos-norma");
            if (!tieneVistaFormatosNorma) {
                if (tablaFormatosAnterior?.eventoBusquedaTablaDetalle) {
                    document.removeEventListener("input", tablaFormatosAnterior.eventoBusquedaTablaDetalle);
                }
                tablaFormatosAnterior?.remove();
            }
            if (tieneVistaFormatosNorma && contenedorPrincipal && !tablaFormatosAnterior) {
                const contenedorFormatos = document.createElement("div");
                contenedorFormatos.id = "tabla-formatos-adjuntos-norma";
                contenedorFormatos.className = "pt-5 pb-5 mt-4";
                // Evitar el ancho máximo y los márgenes automáticos de .container.
                contenedorFormatos.style.setProperty("width", "100%", "important");
                contenedorFormatos.style.setProperty("max-width", "100%", "important");
                contenedorFormatos.style.setProperty("margin-left", "0", "important");
                contenedorFormatos.style.setProperty("margin-right", "0", "important");
                contenedorFormatos.innerHTML = `
                    <h1 class="tabla-h1"></h1>
                    <hr class="red">
                    <div class="d-flex justify-content-end mb-5">
                        <div class="form-inline">
                            <label for="selectRows-formatos-norma" class="mr-2 font-weight-bold">Mostrar:</label>
                            <select id="selectRows-formatos-norma" class="form-control form-control-sm">
                                <option value="5" selected>5</option>
                                <option value="10">10</option>
                                <option value="50">50</option>
                            </select>
                        </div>
                    </div>
                    <div class="pestana activa mb-5">
                        <table><thead></thead><tbody></tbody></table>
                    </div>
                    <div id="paginador-formatos-norma"></div>
                `;
                contenedorPrincipal.insertAdjacentElement("afterend", contenedorFormatos);
            }
            if (mostrarLeyendas) {
                pintarTablaLeyendas(detalle, enciclopedia, esAdmin, idDocumento, esHistorico);
            }

            for (const vista of vistas) {
            const esVistaFormatosNorma = tipo === "NORMA" && vista.formatos;
            // Consultar formatos después de resolver Enciclopedia y pintar Normas adjuntas.
            if (esVistaFormatosNorma && cargarFormatosNorma) {
                try {
                    const respuestaFormatos = await window.apiFetch(
                        "normativas",
                        `/api/v1/inventario/normas/${encodeURIComponent(detalle.id ?? idDocumento)}/formatos`
                    );
                    const resultadoFormatos = respuestaFormatos?.data;
                    const statusFormatos = Number(resultadoFormatos?.errorMessageDTO?.statusCode || resultadoFormatos?.statusCode || respuestaFormatos?.status || 500);
                    const listaFormatos = resultadoFormatos?.dataResponse;
                    if (!respuestaFormatos || respuestaFormatos.ok === false || statusFormatos >= 400 || !Array.isArray(listaFormatos)) {
                        throw new Error(resultadoFormatos?.errorMessageDTO?.message || resultadoFormatos?.message || "No fue posible consultar los formatos de la norma.");
                    }
                    recursosFormatos = obtenerRecursosPorTipo({ tieneFormatosAdjuntos: true, formatosAdjuntos: listaFormatos });
                } catch (error) {
                    errorFormatos = error?.message || "No fue posible consultar los formatos de la norma.";
                    console.error("[Detalle inventario] Error al consultar formatos:", error);
                    recursosFormatos = obtenerRecursosPorTipo({ tieneFormatosAdjuntos: true, formatosAdjuntos: detalle.formatosAdjuntos });
                }
            }
            const recursos = esVistaFormatosNorma ? recursosFormatos : vista.recursos;
            const selectorTabla = esVistaFormatosNorma
                ? "#tabla-formatos-adjuntos-norma"
                : (mostrarLeyendas ? "#tabla-normas-adjuntas-detalle" : "#tabla-dinamica");
            /*
             * DOCUMENTOS conserva exactamente su tabla actual.
             * NORMA replica la estructura de la tabla principal de Inventario.
             */
            let filas = [];
            let configuracionTabla;

            if (tipo === "NORMA" && !esVistaFormatosNorma) {
                function semaforoNormas(frase) {
                    const colorTexto =
                        frase === "Restringida" || frase === "Confidencial"
                            ? "red"
                            : "green";

                    return `
                    <span style="color:${colorTexto}">
                      ${frase ?? ""}
                    </span>
                  `;
                }

                function semaforo(
                    frase,
                    color,
                    actualizarActivo = false,
                    vigenciaManual = false
                ) {
                    const colorTexto =
                        color === "rojo"
                            ? "red"
                            : color === "amarillo"
                                ? "#FFC107"
                                : "green";

                    return `
                    <span
                      data-color-original="${colorTexto}"
                      style="
                        color:${actualizarActivo ? "#FFFFFF" : colorTexto};
                        ${vigenciaManual
                            ? `text-decoration: underline; text-decoration-color: ${colorTexto}; text-decoration-thickness: 2px; text-underline-offset: 3px;`
                            : ""
                        }
                      "
                    >
                      ${frase ?? ""}
                    </span>
                  `;
                }

                function documentosUsoNorma(fila) {
                    const enlaceDetalle = esHistorico
                        ? `/web/normateca/detalle-inventario?id=${encodeURIComponent(fila.versionId ?? "")}&contenidoId=${encodeURIComponent(fila.id ?? "")}&historico=true`
                        : `/web/normateca/detalle-inventario?id=${encodeURIComponent(fila.id ?? "")}`;
                    const idDocumentoPrincipal =
                        fila.documentoPrincipal?.id ?? fila.idArchivo ?? "";

                    const tieneDocumentoPrincipal =
                        fila.tieneDocumentoPrincipal === true &&
                        idDocumentoPrincipal !== "";

                    const tieneAdjuntosNorma = fila.datosAdjuntos === true;

                    const tieneFormatosAdjuntos = fila.tieneFormatosAdjuntos === true;

                    if (tieneAdjuntosNorma) {
                        return `
                      <a
                        title="Ver adjuntos"
                        href="${enlaceDetalle}"
                      >
                        <i class="bi bi-folder-fill"></i>
                      </a>
              `;
                    }

                    if (!tieneDocumentoPrincipal) {
                        return `
                      <span
                        class="text-muted"
                        title="Este registro no tiene documento principal"
                        aria-label="Este registro no tiene documento principal"
                      >
                        Sin documento
                      </span>
                    `;
                    }

                    if (tieneFormatosAdjuntos) {
                        return `
                      <a
                        title="Ver formatos"
                        href="${enlaceDetalle}"
                      >
                        <i class="bi bi-paperclip"></i>
                      </a>
                    `;
                    }

                    return `
                    <button
                      type="button"
                      class="btn btn-link p-0 btn-vista-previa-inventario llamar-visor"
                      data-id="${fila.id ?? ""}"
                      data-id-padre="${fila.idPadre ?? ""}"
                      data-contenido-id="${fila.contenidoId ?? fila.id ?? ""}"
                      data-id-contenido="${fila.contenidoId ?? fila.id ?? ""}"
                      data-id-registro="${fila.contenidoId ?? fila.id ?? ""}"
                      data-tipo-registro="${fila.tipoOriginal ?? "NORMA_ADJUNTA"
                        }"
                      data-tiene-documento-principal="${tieneDocumentoPrincipal}"
                      data-datos-adjuntos="${fila.datosAdjuntos === true}"
                      data-tiene-formatos-adjuntos="${fila.tieneFormatosAdjuntos === true
                        }"
                      data-version-id="${fila.versionId ?? ""}"
                      data-id-archivo="${idDocumentoPrincipal}"
                      data-documento-id="${idDocumentoPrincipal}"
                      data-archivo-id="${idDocumentoPrincipal}"
                      data-codigo="${fila.codigo ?? ""}"
                      data-titulo="${fila.titulo ?? ""}"
                      data-titulo-norma="${fila.titulo ?? fila.nombre ?? ""}"
                      data-fecha-modificacion="${fila.fechaModificacion ?? fila.fechaActualizacion ?? ""
                        }"
                      data-clasificacion="${fila.clasificacion ?? ""}"
                      data-vigencia="${fila.vigencia ?? ""}"
                      data-semaforo="${fila.semaforo ?? ""}"
                      data-tipo="${fila.tipoOriginal ?? "NORMA_ADJUNTA"}"
                      data-fecha-vigencia="${fila.fechaVigencia ?? fila.vigencia ?? ""
                        }"
                      data-fhasta="${fila.fhasta ?? ""}"
                      data-fecha-desde="${fila.fechaVigencia ?? fila.vigencia ?? ""
                        }"
                      data-fecha-hasta="${fila.fhasta ?? ""}"
                      data-is-update="${fila.isUpdate === true}"
                      data-vigencia-manual="${fila.vigenciaManual === true}"
                      data-renovacion="${fila.renovacion === true}"
                      data-nombre-archivo="${fila.nombreArchivo ?? fila.nombre ?? ""
                        }"
                      data-ruta="${fila.ruta ?? ""}"
                      data-nombre="${fila.nombreArchivo ?? fila.nombre ?? ""}"
                      data-descarga-permitida="${fila.descargaPermitida !== false
                        }"
                      data-mostrar-descargar="true"
                      data-mostrar-actualizar="false"
                      data-mostrar-eliminar="false"
                      data-mostrar-agregar-formato="false"
                      data-mostrar-actualizar-norma="${esAdmin && !esHistorico}"
                      title="Ver documento"
                      aria-label="Ver documento"
                    >
                      Ver
                    </button>
                  `;
                }

                function tituloConVistaPreviaNorma(fila) {
                    const idDocumentoPrincipal =
                        fila.documentoPrincipal?.id ?? fila.idArchivo ?? "";

                    const tieneDocumentoPrincipal =
                        fila.tieneDocumentoPrincipal === true &&
                        idDocumentoPrincipal !== "";

                    const titulo = fila.titulo ?? fila.nombre ?? "";

                    if (!tieneDocumentoPrincipal) {
                        return titulo;
                    }

                    return `
                    <a
                      href="#"
                      class="btn btn-link p-0 btn-vista-previa-inventario llamar-visor"
                      data-id="${fila.id ?? ""}"
                      data-id-padre="${fila.idPadre ?? ""}"
                      data-contenido-id="${fila.contenidoId ?? fila.id ?? ""}"
                      data-id-contenido="${fila.contenidoId ?? fila.id ?? ""}"
                      data-id-registro="${fila.contenidoId ?? fila.id ?? ""}"
                      data-tipo-registro="${fila.tipoOriginal ?? "NORMA_ADJUNTA"
                        }"
                      data-tiene-documento-principal="${tieneDocumentoPrincipal}"
                      data-datos-adjuntos="${fila.datosAdjuntos === true}"
                      data-tiene-formatos-adjuntos="${fila.tieneFormatosAdjuntos === true
                        }"
                      data-version-id="${fila.versionId ?? ""}"
                      data-id-archivo="${idDocumentoPrincipal}"
                      data-documento-id="${idDocumentoPrincipal}"
                      data-archivo-id="${idDocumentoPrincipal}"
                      data-codigo="${fila.codigo ?? ""}"
                      data-titulo="${titulo}"
                      data-titulo-norma="${titulo}"
                      data-fecha-modificacion="${fila.fechaModificacion ?? fila.fechaActualizacion ?? ""
                        }"
                      data-clasificacion="${fila.clasificacion ?? ""}"
                      data-vigencia="${fila.vigencia ?? ""}"
                      data-semaforo="${fila.semaforo ?? ""}"
                      data-tipo="${fila.tipoOriginal ?? "NORMA_ADJUNTA"}"
                      data-fecha-vigencia="${fila.fechaVigencia ?? fila.vigencia ?? ""
                        }"
                        data-fhasta="${fila.fhasta ?? ""}"
                        data-fecha-desde="${fila.fechaVigencia ?? fila.vigencia ?? ""
                        }"
                        data-fecha-hasta="${fila.fhasta ?? ""}"
                      data-is-update="${fila.isUpdate === true}"
                      data-vigencia-manual="${fila.vigenciaManual === true}"
                      data-renovacion="${fila.renovacion === true}"
                      data-nombre-archivo="${fila.nombreArchivo ?? fila.nombre ?? ""
                        }"
                      data-ruta="${fila.ruta ?? ""}"
                      data-nombre="${fila.nombreArchivo ?? fila.nombre ?? ""}"
                      data-descarga-permitida="${fila.descargaPermitida !== false
                        }"
                      data-mostrar-descargar="true"
                      data-mostrar-actualizar="false"
                      data-mostrar-eliminar="false"
                      data-mostrar-agregar-formato="false"
                      data-mostrar-actualizar-norma="${esAdmin && !esHistorico}"
                      title="Ver documento"
                      aria-label="Ver documento"
                    >
                      ${titulo}
                    </a>
                  `;
                }

                filas = await Promise.all(
                    recursos.map(async (item, index) => {
                        const idDocumento = item.id ?? "";
                        const idArchivoPrincipal =
                            item.documentoPrincipal?.id ?? item.idArchivo ?? "";

                        const tieneDocumentoPrincipal =
                            item.tieneDocumentoPrincipal === true &&
                            idArchivoPrincipal !== "";

                        const descargaPermitida =
                            item.descargaPermitida !== false && tieneDocumentoPrincipal;

                        const isUpdate = item.isUpdate === true;
                        const vigenciaManual = item.vigenciaManual === true;
                        const clasificacionNormalizada = String(item.clasificacion ?? "")
                            .trim()
                            .toLowerCase();
                        const esClasificacionRestringida =
                            clasificacionNormalizada === "restringida" ||
                            clasificacionNormalizada === "confidencial";
                        const requiereValidarPermiso =
                            !esAdmin &&
                            item.tipoRecursoTabla === "NORMA_ADJUNTA" &&
                            esClasificacionRestringida;
                        const permisoNorma = requiereValidarPermiso
                            ? await obtenerPermisoNormaDetalle(
                                item.contenidoId ?? item.idContenido ?? item.id
                            )
                            : null;
                        const sinPermiso =
                            requiereValidarPermiso &&
                            ![true, "true", 1, "1"].includes(permisoNorma?.verPdf);
                        const estiloFila =
                            !esAdmin && item.tipoRecursoTabla === "NORMA_ADJUNTA"
                                ? `background-color: ${sinPermiso ? "#E9ECEF" : "#FFFFFF"
                                } !important;`
                                : "";
                        const estiloFilaClase = sinPermiso ? "estilo" : "";

                        const esNormaAdjunta = item.tipoRecursoTabla === "NORMA_ADJUNTA";

                        const botonEngraneNormaAdjunta = esNormaAdjunta
                            ? `
                      <div
                        class="acciones-engrane-inventario acciones-norma-adjunta"
                        data-tipo-registro="NORMA_ADJUNTA"
                        style="display:inline-flex !important;"
                      >
                        <button
                          type="button"
                          class="btn btn-link p-0 ${isUpdate ? "editar-norma-inv" : "text-muted"}"
                          aria-disabled="${!isUpdate}"
                          ${!isUpdate ? "disabled" : ""}
                          data-id="${idDocumento}"
                          data-version-id="${item.versionId ?? ""}"
                          data-id-padre="${item.idPadre ?? ""}"
                          data-contenido-id="${idDocumento}"
                          data-documento-id="${idArchivoPrincipal}"
                          data-id-archivo="${idArchivoPrincipal}"
                          data-archivo-id="${idArchivoPrincipal}"
                          data-codigo="${item.codigo ?? ""}"
                          data-titulo="${item.titulo ?? item.nombre ?? ""}"
                          data-clasificacion="${String(
                                item.clasificacion ?? ""
                            ).toLowerCase()}"
                          data-fecha-vigencia="${item.fechaVigencia ?? item.vigencia ?? ""
                            }"
                          data-fhasta="${item.fhasta ?? ""}"
                          data-fecha-desde="${item.fechaVigencia ?? item.vigencia ?? ""
                            }"
                          data-fecha-hasta="${item.fhasta ?? ""}"
                          data-vigencia="${item.vigencia ?? ""}"
                          data-is-update="${isUpdate}"
                          data-vigencia-manual="${vigenciaManual}"
                          data-renovacion="${item.renovacion === true}"
                          data-nombre-archivo="${item.nombreArchivo ?? item.nombre ?? ""
                            }"
                          data-tipo="${item.tipoOriginal ?? "NORMA_ADJUNTA"}"
                          title="Editar norma adjunta"
                          aria-label="Editar norma adjunta"
                        >
                          <i class="bi bi-gear"></i>
                        </button>
                      </div>
                    `
                            : "";

                        return `    
                    ${esAdmin
                                ? `<td>
                      ${item.codigo ?? ""}
                    </td>`
                                : ""
                            }
          
                    <td class="${estiloFilaClase}" style="${estiloFila}">
                      ${tituloConVistaPreviaNorma(item)}
                    </td>
          
                    <td style="${estiloFila}">
                      ${semaforoNormas(item.clasificacion) ?? ""}
                    </td>
          
                    <td
                      class="celda-vigencia-inventario"
                      data-tipo-registro="NORMA"
                      data-vigencia-manual="${vigenciaManual}"
                      data-fondo-restringido="${sinPermiso}"
                      style="
                        ${esAdmin && isUpdate
                                ? "background-color: #FF9800; color: #FFFFFF;"
                                : estiloFila
                            }
                      "
                    >
                      ${semaforo(
                                formatearFechaDetalle(item.vigencia),
                                item.semaforo,
                                esAdmin && isUpdate,
                                vigenciaManual
                            )}
                    </td>
        
                    ${esAdmin
                                ? `<td>
                      ${formatearFechaDetalle(item.fechaModificacion)}
                    </td>`
                                : ""
                            }
          
                    <td style="${estiloFila}">
                      ${documentosUsoNorma(item)}
                    </td>
      
                    ${esAdmin && esNormaAdjunta && !esHistorico
                                ? `
                        <td class="text-center" >
                          <div class="d-inline-flex align-items-center justify-content-center gap-2">
                            <input
                              type="checkbox"
                              class="check-acciones-inventario check-acciones-norma-adjunta"
                              data-id="${idDocumento}"
                              data-id-padre="${item.idPadre ?? ""}"
                              data-tipo-registro="NORMA_ADJUNTA"
                              data-is-update="${isUpdate}"
                              aria-label="Actualizar vigencia"
                              title="Actualizar vigencia"
                              data-titulo="${item.titulo ?? item.nombre ?? ""}"
                              ${isUpdate ? "checked" : ""}
                            >
                          </div>
                        </td>
                        <td class="text-center">${botonEngraneNormaAdjunta}</td>
                      `
                                : ""
                            }
          
                  `;
                    })
                );

                const columnasNorma = [
                    ...(esAdmin
                        ? [
                            {
                                titulo: "Código",
                                ordenar: true,
                            },
                        ]
                        : []),
                    {
                        titulo: "Nombre de la norma",
                        ordenar: true,
                    },
                    {
                        titulo: "Clasificación",
                        ordenar: true,
                    },
                    {
                        titulo: "Fecha de vigencia",
                        ordenar: true,
                    },
                    ...(esAdmin
                        ? [
                            {
                                titulo: "Última fecha de actualización",
                                ordenar: true,
                            },
                        ]
                        : []),
                    {
                        titulo: "Documentos",
                        ordenar: true,
                    },
                ];

                if (esAdmin && !esHistorico) {
                    columnasNorma.push({
                        titulo: "Actualizar",
                        ordenar: false,
                    }, {
                        titulo: "Acción",
                        ordenar: false,
                        centerText: true,
                    });
                }

                configuracionTabla = {
                    contenedor: "#tabla-dinamica",

                    titulo: `${obtenerTituloTabla(detalle, recursos.length)}`,

                    botonAccion: {
                        mostrar: false,
                    },

                    columnas: columnasNorma,

                    filas,
                };
            } else {
                /*
                 * DOCUMENTOS: BLOQUE ORIGINAL SIN CAMBIOS.
                 */
                filas = recursos.map((item, index) => {
                    const esNormaAdjunta = item.tipoRecursoTabla === "NORMA_ADJUNTA";

                    const tituloConVistaPrevia = esNormaAdjunta
                        ? `
                        <a
                          href="#"
                          class="btn btn-link p-0 btn-vista-previa-inventario llamar-visor"
                          data-id="${item.id ?? ""}"
                          data-contenido-id="${item.id ?? ""}"
                          data-version-id="${item.versionId ?? ""}"
                          data-id-archivo="${item.idArchivo ?? ""}"
                          data-documento-id="${item.idArchivo ?? ""}"
                          data-archivo-id="${item.idArchivo ?? ""}"
                          data-codigo="${item.codigo ?? ""}"
                          data-titulo="${item.titulo ?? item.nombre ?? ""}"
                          data-titulo-norma="${item.titulo ?? item.nombre ?? ""
                        }"
                          data-fecha-modificacion="${item.fechaModificacion ??
                        item.fechaActualizacion ??
                        ""
                        }"
                          data-clasificacion="${item.clasificacion ?? ""}"
                          data-vigencia="${item.vigencia ?? ""}"
                          data-tipo="${item.tipoOriginal ?? "NORMA_ADJUNTA"}"
                          data-fecha-vigencia="${item.fechaVigencia ?? item.vigencia ?? ""
                        }"
                            data-fhasta="${item.fhasta ?? ""}"
                            data-fecha-desde="${item.fechaVigencia ?? item.vigencia ?? ""
                        }"
                            data-fecha-hasta="${item.fhasta ?? ""}"
                          data-is-update="${item.isUpdate === true}"
                          data-vigencia-manual="${item.vigenciaManual === true}"
                          data-renovacion="${item.renovacion === true}"
                          data-nombre-archivo="${item.nombreArchivo ?? ""}"
                          data-ruta="${item.ruta ?? ""}"
                          data-nombre="${item.nombreArchivo ?? item.nombre ?? ""
                        }"
                          data-descarga-permitida="${item.descargaPermitida !== false
                        }"
                          data-mostrar-descargar="true"
                          data-mostrar-actualizar="false"
                          data-mostrar-eliminar="false"
                          data-mostrar-agregar-formato="false"
                          data-mostrar-actualizar-norma="${esAdmin && !esHistorico}"
                          title="Ver"
                          aria-label="Ver"
                        >
                          ${tipo === "DOCUMENTO" || tipo === "DOCUMENTOS"
                            ? quitarExtensionTitulo(
                                item.nombre ?? item.titulo ?? ""
                            )
                            : item.nombre ?? item.titulo ?? ""
                        }
                        </a>
                      `
                        : `
                        <a
                          href="#"
                          class="btn btn-link p-0 btn-vista-previa-inventario llamar-visor"
                          data-id="${detalle.id ?? ""}"
                          data-contenido-id="${detalle.id ?? ""}"
                          data-version-id="${esHistorico ? versionHistorica : ""}"
                          data-id-archivo="${item.idArchivo ?? item.id ?? ""}"
                          data-documento-id="${item.idArchivo ?? item.id ?? ""}"
                          data-archivo-id="${item.idArchivo ?? item.id ?? ""}"
                          data-id-registro="${detalle.id ?? ""}"
                          data-id-contenido="${detalle.id ?? ""}"
                          data-codigo="${detalle.codigo ?? ""}"
                          data-titulo="${item.nombre ?? ""}"
                          data-titulo-norma="${detalle.titulo ?? ""}"
                          data-fecha-modificacion="${item.fechaModificacion ??
                        item.fechaActualizacion ??
                        ""
                        }"
                          data-clasificacion="${detalle.clasificacion ?? ""}"
                          data-vigencia="${detalle.vigencia ?? ""}"
                          data-semaforo="${detalle.semaforo ?? ""}"
                          data-tipo="DOCUMENTO"
                          data-extension-archivo="${escaparDatoDocumento(
                            item.tipo ||
                            obtenerExtensionArchivo(item.nombre) ||
                            ""
                        )}"
                          data-peso-archivo="${escaparDatoDocumento(
                            item.tamanio ?? ""
                        )}"
                          data-fecha-creacion="${escaparDatoDocumento(
                            item.fechaCreacion ?? ""
                        )}"
                          data-tipo-archivo="${item.tipo ?? item.tipoRecurso ?? "DOCUMENTO"
                        }"
                          data-tipo-actualizacion="documento"
                          data-ruta="${item.ruta ?? ""}"
                          data-nombre="${item.nombre ?? ""}"
                          data-endpoint="/api/v1/inventario/${esVistaFormatosNorma ? "normas" : "documentos"}/${detalle.id ?? ""
                        }/formatos/${item.idArchivo ?? item.id ?? ""}"
                          data-mostrar-descargar="true"
                          data-mostrar-actualizar="false"
                          data-mostrar-eliminar="false"
                          data-mostrar-agregar-formato="false"
                          data-mostrar-actualizar-norma="false"
                          title="Ver"
                          aria-label="Ver"
                        >
                          ${tipo === "DOCUMENTO" || tipo === "DOCUMENTOS"
                            ? quitarExtensionTitulo(item.nombre ?? "")
                            : item.nombre ?? ""
                        }
                        </a>
                      `;

                    const idContenidoDescarga = esNormaAdjunta
                        ? item.id ?? ""
                        : detalle.id ?? "";

                    const idArchivoDescarga = item.idArchivo ?? item.id ?? "";

                    const codigoDescarga = esNormaAdjunta
                        ? item.codigo ?? ""
                        : detalle.codigo ?? "";

                    const tituloDescarga = item.titulo ?? item.nombre ?? codigoDescarga;

                    const tituloNormaDescarga = esNormaAdjunta
                        ? item.titulo ?? item.nombre ?? ""
                        : detalle.titulo ?? "";

                    const tipoDescarga = esNormaAdjunta
                        ? item.tipoOriginal ?? "NORMA_ADJUNTA"
                        : "DOCUMENTO";

                    const accionDescargar = `
                    <button
                      type="button"
                      class="btn btn-link p-0 btn-descargar descargar-registro-inventario"
                      data-id="${idContenidoDescarga}"
                      data-contenido-id="${idContenidoDescarga}"
                      data-version-id="${item.versionId ?? (esHistorico ? versionHistorica : "")}"
                      data-id-archivo="${idArchivoDescarga}"
                      data-documento-id="${idArchivoDescarga}"
                      data-archivo-id="${idArchivoDescarga}"
                      data-id-contenido="${idContenidoDescarga}"
                      data-id-registro="${idContenidoDescarga}"
                      data-tipo-registro="${tipoDescarga}"
                      data-clasificacion="${item.clasificacion ?? detalle.clasificacion ?? ""
                        }"
                      data-vigencia="${item.vigencia ?? detalle.vigencia ?? ""}"
                      data-semaforo="${item.semaforo ?? detalle.semaforo ?? ""}"
                      data-codigo="${codigoDescarga}"
                      data-titulo="${tituloDescarga}"
                      data-titulo-norma="${tituloNormaDescarga}"
                      data-fecha-modificacion="${item.fechaModificacion ?? item.fechaActualizacion ?? ""
                        }"
                      data-tipo="${tipoDescarga}"
                      data-ruta="${item.ruta ?? ""}"
                      data-nombre="${item.nombreArchivo ?? item.nombre ?? ""}"
                      data-descarga-permitida="${item.descargaPermitida !== false
                        }"
                      title="Descargar"
                      aria-label="Descargar"
                    >
                      <i class="bi bi-file-earmark-arrow-down"></i>
                    </button>
                  `;

                    const accionEliminar = esVistaFormatosNorma && puedeEliminarFormatoNorma
                        ? `<button
                            type="button"
                            class="btn btn-link p-0 btn-eliminar-formato-norma"
                            data-contenido-id="${escaparDatoDocumento(detalle.id ?? idDocumento)}"
                            data-documento-id="${escaparDatoDocumento(idArchivoDescarga)}"
                            data-nombre-formato="${escaparDatoDocumento(item.nombre ?? item.titulo ?? "")}"
                            data-titulo-norma="${escaparDatoDocumento(detalle.titulo ?? detalle.nombre ?? "")}"
                            title="Eliminar formato"
                            aria-label="Eliminar formato"
                          ><i class="bi bi-trash"></i></button>`
                        : "";

                    const datosAccionesDocumento = esAdmin && !esHistorico && !esVistaFormatosNorma && !esNormaAdjunta
                        ? `data-id="${escaparDatoDocumento(idArchivoDescarga)}"
                           data-contenido-id="${escaparDatoDocumento(idContenidoDescarga)}"
                           data-id-contenido="${escaparDatoDocumento(idContenidoDescarga)}"
                           data-id-registro="${escaparDatoDocumento(idContenidoDescarga)}"
                           data-documento-id="${escaparDatoDocumento(idArchivoDescarga)}"
                           data-id-archivo="${escaparDatoDocumento(idArchivoDescarga)}"
                           data-tipo="documento"
                           data-nombre="${escaparDatoDocumento(item.nombre ?? item.titulo ?? "")}"`
                        : "";
                    const accionesDocumento = datosAccionesDocumento
                        ? `<button type="button" class="btn btn-link p-0 btn-editar ml-2"
                             ${datosAccionesDocumento} title="Actualizar documento adjunto" aria-label="Actualizar documento adjunto">
                             <i class="bi bi-arrow-clockwise"></i>
                           </button>
                           <button type="button" class="btn btn-link p-0 btn-eliminar-formato ml-2"
                             ${datosAccionesDocumento} title="Eliminar documento adjunto" aria-label="Eliminar documento adjunto">
                             <i class="bi bi-trash"></i>
                           </button>`
                        : "";

                    return `
                    <td>
                      ${tituloConVistaPrevia}
                    </td>
          
                    <td class="text-center">
                      ${extensionArchivoPorTipo(item.tipo, item.nombre)}
                    </td>
          
                    <td>
                      ${item.tamanio ?? ""}
                    </td>
          
                    <td>
                      ${formatearFechaDetalle(item.fechaCreacion)}
                    </td>
        
                    ${esAdmin && !esVistaFormatosNorma
                            ? `<td>
                      ${formatearFechaDetalle(
                                item.fechaModificacion ?? item.fechaActualizacion
                            )}
                    </td>`
                            : ""
                        }
      
                    <td class="text-center">
                      ${accionDescargar}
                      ${accionEliminar}
                      ${accionesDocumento}
                    </td>
          
                  `;
                });

                configuracionTabla = {
                    contenedor: "#tabla-dinamica",

                    titulo: esVistaFormatosNorma ? "Formatos Adjuntos de Norma" : `${obtenerTituloTabla(detalle, recursos.length)}`,

                    botonAccion: {
                        mostrar: false,
                    },

                    columnas: [
                        {
                            titulo: "Nombre",
                            ordenar: true,
                        },
                        {
                            titulo: "Tipo",
                            ordenar: true,
                            centerText: true,
                        },
                        {
                            titulo: "Peso",
                            ordenar: true,
                        },
                        {
                            titulo: "Fecha de creación",
                            ordenar: true,
                        },
                        ...(esAdmin && !esVistaFormatosNorma
                            ? [
                                {
                                    titulo: "Última fecha de actualización",
                                    ordenar: true,
                                },
                            ]
                            : []),
                        {
                            titulo: "Acciones",
                            ordenar: false,
                            centerText: true,
                        },
                    ],

                    filas,
                };
            }

            configuracionTabla.contenedor = selectorTabla;
            if (esVistaFormatosNorma) {
                configuracionTabla.selectRows = "#selectRows-formatos-norma";
                configuracionTabla.paginador = "#paginador-formatos-norma";
            }
            if (tipo === "NORMA") configuracionTabla.titulo = vista.formatos ? "Formatos Adjuntos de Norma" : "Normas Adjuntas";
            window.crearTablaDinamica(configuracionTabla);
            aplicarEstilosDetalleTabla(selectorTabla);
            const contenedorVista = document.querySelector(selectorTabla);
            contenedorVista?.querySelector(".acciones-agregar-formato-norma")?.remove();
            contenedorVista?.querySelector(".acciones-cargar-documento-adjunto")?.remove();
            const esVistaDocumento = tipo === "DOCUMENTO" || tipo === "DOCUMENTOS";
            if ((esVistaFormatosNorma || esVistaDocumento) && esAdmin && !esHistorico && !contenidoNoEncontrado && contenedorVista) {
                const acciones = document.createElement("div");
                acciones.className = `${esVistaFormatosNorma ? "acciones-agregar-formato-norma" : "acciones-cargar-documento-adjunto"} d-flex justify-content-end mb-3`;
                acciones.innerHTML = esVistaFormatosNorma ? `
                    <button type="button" class="btn btn-primary btn-agregar-formato-norma"
                        data-contenido-id="${escaparDatoDocumento(detalle.id ?? idDocumento)}"
                        data-titulo-norma="${escaparDatoDocumento(detalle.titulo ?? "")}">
                        Agregar formato adjunto
                    </button>` : `
                    <button type="button" class="btn btn-primary btn-cargar-documento-adjunto"
                        data-contenido-id="${escaparDatoDocumento(detalle.id ?? idDocumento)}"
                        data-titulo-documento="${escaparDatoDocumento(detalle.titulo ?? "")}">
                        Cargar documento adjunto
                    </button>`;
                const separador = contenedorVista.querySelector("hr.red");
                if (separador) separador.insertAdjacentElement("afterend", acciones);
                else contenedorVista.prepend(acciones);
            }
            if (esVistaFormatosNorma && errorFormatos) {
                const aviso = document.createElement("div");
                aviso.className = "alert alert-warning";
                aviso.setAttribute("role", "alert");
                aviso.textContent = `${errorFormatos} La lista de formatos puede estar incompleta; vuelva a cargar el detalle.`;
                document.querySelector(selectorTabla)?.prepend(aviso);
            }
            }

            if (window.bitacoraService?.operationLog) {
                await window.bitacoraService.operationLog(
                    "GET",
                    "Consultar",
                    "Obtener detalle de inventario",
                    "Se consulta el detalle del documento",
                    response?.data?.statusCode ?? 200,
                    JSON.stringify(contenidoNoEncontrado
                        ? response.data.errorMessageDTO?.message || "Contenido no encontrado"
                        : response?.data?.message || "Consulta exitosa")
                );
            }

            return response?.data;
        } catch (e) {
            console.error(e);
        } finally {
            window.ocultarLoaderPeticion();
        }
    }

    function prepararContenedoresLeyendas(contenedor, mostrar) {
        if (!contenedor) return;
        let normas = contenedor.querySelector("#tabla-normas-adjuntas-detalle");
        const leyendas = contenedor.querySelector("#tabla-leyendas-clasificacion");
        function retirarBusqueda(tabla) {
            if (tabla?.eventoBusquedaTablaDetalle) {
                document.removeEventListener("input", tabla.eventoBusquedaTablaDetalle);
                delete tabla.eventoBusquedaTablaDetalle;
            }
        }
        // Conservar el control de búsqueda en el contenedor de cada tabla, no en el padre común.
        if (mostrar && !normas) {
            retirarBusqueda(contenedor);
            contenedor.classList.remove("tabla-detalle-oculta-por-busqueda");
            contenedor.querySelectorAll(".tabla-detalle-oculta-por-busqueda").forEach((elemento) => {
                elemento.classList.remove("tabla-detalle-oculta-por-busqueda");
            });
            normas = document.createElement("div");
            normas.id = "tabla-normas-adjuntas-detalle";
            Array.from(contenedor.children).forEach((elemento) => {
                if (!["detalle-documento-header", "detalle-inventario-regresar", "aviso-leyendas-clasificacion"].includes(elemento.id)) {
                    normas.appendChild(elemento);
                }
            });
            contenedor.appendChild(normas);
        }
        if (!mostrar) {
            retirarBusqueda(leyendas);
            leyendas?.remove();
            if (normas) {
                retirarBusqueda(normas);
                Array.from(normas.children).forEach((elemento) => contenedor.insertBefore(elemento, normas));
                normas.remove();
            }
        }
    }

    function pintarTablaLeyendas(detalle, enciclopedia, esAdmin, idDocumento, esHistorico = false) {
        const principal = document.getElementById("tabla-dinamica");
        const normas = document.getElementById("tabla-normas-adjuntas-detalle");
        if (!principal || !normas) return;
        let contenedor = document.getElementById("tabla-leyendas-clasificacion");
        if (!contenedor) {
            contenedor = document.createElement("div");
            contenedor.id = "tabla-leyendas-clasificacion";
            contenedor.className = "pt-5 pb-5";
            contenedor.innerHTML = `
                <h1 class="tabla-h1"></h1><hr class="red">
                <div class="d-flex justify-content-end mb-5"><div class="form-inline">
                    <label for="selectRows-leyendas-clasificacion" class="mr-2 font-weight-bold">Mostrar:</label>
                    <select id="selectRows-leyendas-clasificacion" class="form-control form-control-sm">
                        <option value="5">5</option><option value="10">10</option><option value="50">50</option>
                    </select>
                </div></div>
                <div class="pestana activa mb-5"><table><thead></thead><tbody></tbody></table></div>
                <div id="paginador-leyendas-clasificacion"></div>`;
            principal.insertBefore(contenedor, normas);
        }
        const contenidoId = detalle.id ?? idDocumento;
        const leyendas = Array.isArray(enciclopedia.leyendas) ? enciclopedia.leyendas : [];
        const filas = leyendas.map(function (leyenda) {
            const titulo = `Leyenda de clasificación ${leyenda.consecutivo ?? ""}`.trim();
            const datos = `data-contenido-id="${escaparDatoDocumento(contenidoId)}"
                data-historico="${esHistorico}"
                data-version-id="${escaparDatoDocumento(detalle.versionId ?? leyenda.versionContenidoId ?? "")}"
                data-leyenda-id="${escaparDatoDocumento(leyenda.id)}"
                data-documento-id="${escaparDatoDocumento(leyenda.idDocumento ?? "")}"
                data-consecutivo="${escaparDatoDocumento(leyenda.consecutivo ?? "")}"
                data-titulo="${escaparDatoDocumento(titulo)}"
                data-nombre-archivo="${escaparDatoDocumento(leyenda.nombreArchivo ?? "")}"
                data-titulo-norma="${escaparDatoDocumento(detalle.titulo ?? "")}"
                data-codigo="${escaparDatoDocumento(detalle.codigo ?? "")}"
                data-clasificacion="${escaparDatoDocumento(detalle.clasificacion ?? "")}"
                data-fecha-clasificacion="${escaparDatoDocumento(leyenda.fechaClasificacion ?? "")}"`;
            return `<td class="text-center">${escaparDatoDocumento(leyenda.consecutivo ?? "")}</td>
                <td>${formatearFechaDetalle(leyenda.fechaClasificacion)}</td>
                <td class="text-center">
                    <button type="button" class="btn btn-link p-0 btn-ver-leyenda-clasificacion" ${datos} title="Ver leyenda" aria-label="Ver leyenda"><i class="bi bi-eye"></i></button>
                    ${esAdmin && !esHistorico ? `<button type="button" class="btn btn-link p-0 btn-editar-leyenda-clasificacion ml-2" ${datos} title="Actualizar leyenda" aria-label="Actualizar leyenda"><i class="bi bi-pencil-square"></i></button>` : ""}
                    <button type="button" class="btn btn-link p-0 btn-descargar-leyenda-clasificacion ml-2" ${datos} title="Descargar leyenda" aria-label="Descargar leyenda"><i class="bi bi-file-earmark-arrow-down"></i></button>
                </td>`;
        });
        window.crearTablaDinamica({
            contenedor: "#tabla-leyendas-clasificacion",
            titulo: "Leyendas de Clasificación",
            mostrarFiltroAnio: false,
            selectRows: "#selectRows-leyendas-clasificacion",
            paginador: "#paginador-leyendas-clasificacion",
            columnas: [{ titulo: "#", ordenar: true, centerText: true }, { titulo: "Fecha de clasificación", ordenar: true }, { titulo: "Acciones", ordenar: false, centerText: true }],
            filas,
        });
        aplicarEstilosDetalleTabla("#tabla-leyendas-clasificacion");
        contenedor.querySelector(".tabla-h1")?.style.removeProperty("text-align");
        const columnaNumero = contenedor.querySelector("thead th:first-child");
        columnaNumero?.style.setProperty("text-align", "center", "important");
        columnaNumero?.querySelector(".btn-filtro")?.style.setProperty("justify-content", "center", "important");
        contenedor.querySelector(".acciones-agregar-leyenda")?.remove();
        if (esAdmin && !esHistorico) {
            const acciones = document.createElement("div");
            acciones.className = "acciones-agregar-leyenda d-flex justify-content-end mb-3";
            acciones.innerHTML = `<button type="button" class="btn btn-primary btn-agregar-leyenda-clasificacion"
                data-contenido-id="${escaparDatoDocumento(contenidoId)}"
                data-version-id="${escaparDatoDocumento(detalle.versionId ?? "")}"
                data-titulo-norma="${escaparDatoDocumento(detalle.titulo ?? "")}">Agregar leyenda</button>`;
            contenedor.querySelector("hr.red")?.insertAdjacentElement("afterend", acciones);
        }
    }

    function pintarAsociacionDetalle(asociacion) {
        const informacion = document.querySelector("#detalle-documento-header .bloque-inf");
        if (!informacion) return;
        informacion.querySelector(".detalle-asociacion")?.remove();
        const texto = typeof asociacion === "string" ? asociacion.trim() : "";
        if (!texto) return;
        const linea = document.createElement("div");
        linea.className = "detalle-meta detalle-asociacion mt-2";
        linea.style.fontWeight = "400";
        linea.innerHTML = `<strong>Asociación</strong>: ${escaparDatoDocumento(texto)}`;
        informacion.appendChild(linea);
    }

    function pintarControlTipoEnciclopedia(detalle, tipoEnciclopedia, idDocumento) {
        const tarjeta = document.querySelector("#detalle-documento-header .detalle-card-doc");
        if (!tarjeta) return;
        tarjeta.querySelector(".control-tipo-enciclopedia")?.remove();
        // Reservar un pie dentro de la tarjeta sin desplazar el icono del documento.
        tarjeta.style.paddingBottom = "50px";
        tarjeta.style.height = "auto";
        tarjeta.style.minHeight = "160px";
        const control = document.createElement("label");
        control.className = "control-tipo-enciclopedia d-inline-flex align-items-center mb-0";
        control.style.cssText = "position:absolute;right:16px;bottom:14px;gap:8px;font-size:14px;font-weight:400;white-space:nowrap;cursor:pointer;";
        control.innerHTML = `<input type="checkbox" class="check-tipo-enciclopedia" id="tipo-enciclopedia-detalle"
                data-contenido-id="${escaparDatoDocumento(detalle.id ?? idDocumento)}"
                data-version-id="${escaparDatoDocumento(detalle.versionId ?? "")}"
                data-codigo="${escaparDatoDocumento(detalle.codigo ?? "")}"
                data-titulo-norma="${escaparDatoDocumento(detalle.titulo ?? "")}"
                data-tipo-registro="NORMA"
                data-tipo-enciclopedia="${tipoEnciclopedia === true}"
                style="width:16px;height:16px;margin:0;accent-color:#8a3d62;">
            <span>Tipo enciclopedia</span>`;
        control.querySelector("input").checked = tipoEnciclopedia === true;
        tarjeta.appendChild(control);
    }

    function pintarEncabezadoDetalle(detalle, esAdmin, esHistorico) {
        const hrRed = document.querySelector("hr.red");

        if (!hrRed) {
            console.warn("No se encontró <hr class='red'>");
            return;
        }

        const encabezadoAnterior = document.querySelector(
            "#detalle-documento-header"
        );

        if (encabezadoAnterior) {
            encabezadoAnterior.remove();
        }

        const tipo = (detalle.tipo || "").toUpperCase();
        const icono = obtenerIconoEncabezado(tipo);
        const principal = detalle.documentoPrincipal || {};
        const fechaCreacion = principal.fechaCreacion;
        const tamanio = principal.tamanio;
        const idDocumentoPrincipal = principal.id ?? "";
        const tieneDocumentoPrincipal =
            detalle.tieneDocumentoPrincipal !== false && idDocumentoPrincipal !== "";

        const esDocumento = tipo === "DOCUMENTO" || tipo === "DOCUMENTOS";

        const esFormato = detalle.tieneFormatosAdjuntos === true;

        const botonVistaPreviaNormaPrincipal =
            (tipo === "NORMA" || esDocumento) && tieneDocumentoPrincipal
                ? `
                  <button
                    type="button"
                    class="btn btn-link p-0 btn-vista-previa-inventario llamar-visor"
                    data-id="${detalle.id ?? ""}"
                    data-id-padre="${detalle.idPadre ?? ""}"
                    data-id-registro="${detalle.id ?? ""}"
                    data-tipo-registro="${detalle.tipo ?? "NORMA"}"
                    data-tiene-documento-principal="${tieneDocumentoPrincipal}"
                    data-datos-adjuntos="${detalle.datosAdjuntos === true}"
                    data-tiene-formatos-adjuntos="${detalle.tieneFormatosAdjuntos === true
                }"
                    data-contenido-id="${detalle.id ?? ""}"
                    data-id-contenido="${detalle.id ?? ""}"
                    data-version-id="${detalle.versionId ?? ""}"
                    data-id-archivo="${idDocumentoPrincipal}"
                    data-documento-id="${idDocumentoPrincipal}"
                    data-archivo-id="${idDocumentoPrincipal}"
                    data-codigo="${detalle.codigo ?? ""}"
                    data-titulo="${detalle.titulo ?? ""}"
                    data-titulo-norma="${detalle.titulo ?? ""}"
                    data-fecha-modificacion="${detalle.fechaModificacion ??
                detalle.fechaActualizacion ??
                ""
                }"
                    data-clasificacion="${detalle.clasificacion ?? ""}"
                    data-vigencia="${detalle.vigencia ?? ""}"
                    data-semaforo="${detalle.semaforo ?? ""}"
                    data-tipo="${detalle.tipo ?? "NORMA"}"
                    ${esDocumento
                    ? `
                    data-extension-archivo="${escaparDatoDocumento(
                        principal.tipo ||
                        obtenerExtensionArchivo(principal.nombre) ||
                        ""
                    )}"
                    data-peso-archivo="${escaparDatoDocumento(
                        principal.tamanio ?? ""
                    )}"
                    data-fecha-creacion="${escaparDatoDocumento(
                        detalle.fechaCreacion ?? principal.fechaCreacion ?? ""
                    )}"
                    `
                    : ""
                }
                    data-fecha-vigencia="${detalle.fechaVigencia ?? detalle.vigencia ?? ""
                }"
                    data-fhasta="${detalle.fhasta ?? ""}"
                    data-fecha-desde="${detalle.fechaVigencia ?? detalle.vigencia ?? ""
                }"
                    data-fecha-hasta="${detalle.fhasta ?? ""}"
                    data-is-update="${detalle.isUpdate === true}"
                    data-vigencia-manual="${detalle.vigenciaManual === true}"
                    data-renovacion="${detalle.renovacion === true}"
                    data-nombre-archivo="${principal.nombre ?? ""}"
                    data-ruta="${principal.ruta ?? ""}"
                    data-nombre="${principal.nombre ?? ""}"
                    data-descarga-permitida="${detalle.descargaPermitida !== false
                }"
                    data-mostrar-descargar="true"
                    data-mostrar-actualizar="false"
                    data-mostrar-eliminar="false"
                    data-mostrar-agregar-formato="false"
                    data-mostrar-actualizar-norma="${tipo === "NORMA" && esAdmin && !esHistorico
                }"
                    title="${esDocumento
                    ? "Ver documento principal"
                    : "Ver norma principal"
                }"
                    aria-label="${esDocumento
                    ? "Ver documento principal"
                    : "Ver norma principal"
                }"
                    style="position: absolute; top: 2px; right: -10px; z-index: 2; font-size: 1.25rem; line-height: 1;"
                  >
                    <i class="bi bi-eye" aria-hidden="true"></i>
                  </button>
                `
                : "";

        const bloque = document.createElement("div");
        bloque.id = "detalle-documento-header";
        bloque.className = "pb-4";

        bloque.innerHTML = `
              <div class="d-flex align-items-start gap-3">
                <div class="detalle-card-doc d-flex align-items-center justify-content-between position-relative">
          
                  <div class="d-flex align-items-start gap-3">
                    <div class="icono-hdr mr-2">
                      <i class="${icono}"></i>
                    </div>
          
                    <div class="bloque-inf">
                      ${esAdmin
                ? `<h3 class="titulo-h3 mb-0">${detalle.codigo ?? ""
                }</h3>`
                : ""
            }
                      <h3 class="titulo-h3 mb-1">${esDocumento
                ? quitarExtensionTitulo(detalle.titulo)
                : detalle.titulo ?? ""
            }</h3>
          
                      ${tipo === "NORMA"
                ? `
                          <div class="detalle-meta">Clasificación: ${detalle.clasificacion ?? ""
                }</div>
                          <div class="detalle-meta">
                            Fecha vigencia:
                            ${{
                    ROJO: "#dc3545",
                    AMARILLO: "#ffc107",
                    VERDE: "#28a745",
                }[
                    String(detalle.semaforo ?? "")
                        .trim()
                        .toUpperCase()
                ]
                    ? `<span
                                  role="img"
                                  aria-label="Semáforo ${String(
                        detalle.semaforo
                    )
                        .trim()
                        .toLowerCase()}"
                                  style="display:inline-block;width:10px;height:10px;border-radius:50%;background-color:${{
                        ROJO: "#dc3545",
                        AMARILLO: "#ffc107",
                        VERDE: "#28a745",
                    }[
                    String(detalle.semaforo)
                        .trim()
                        .toUpperCase()
                    ]
                    };margin:0 6px;vertical-align:middle;"
                                ></span>`
                    : ""
                }
                            ${formatearFechaDetalle(detalle.vigencia)}
                          </div>
                        `
                : `
                          <div class="detalle-meta">
                            Fecha de creación: ${formatearFechaDetalle(
                    fechaCreacion
                )}
                          </div>
                          <div class="detalle-meta">
                          Tipo de documento: ${String(
                    principal.tipo ||
                    obtenerExtensionArchivo(principal.nombre) ||
                    "No disponible"
                ).toUpperCase()}
                          </div>
                          <div class="detalle-meta">Peso: ${tamanio ?? "10px"
                }</div>
                        `
            }
                    </div>
                  </div>
          
                  <div class="detalle-preview position-relative">
                    <i class="bi bi-file-earmark-text"></i>
                    ${botonVistaPreviaNormaPrincipal}
                  </div>
                </div>
              </div>
            `;

        // Conservar la cabecera dentro del contenedor original y antes del título de normas.
        const contenedorTabla = document.querySelector("#tabla-dinamica");
        if (contenedorTabla) {
            const barraRegresar = contenedorTabla.querySelector("#detalle-inventario-regresar");
            if (barraRegresar) barraRegresar.insertAdjacentElement("afterend", bloque);
            else contenedorTabla.prepend(bloque);
        } else {
            hrRed.insertAdjacentElement("afterend", bloque);
        }
    }

    function obtenerIconoEncabezado(tipo) {
        if (tipo === "NORMA") {
            return "bi bi-folder";
        }
        if (tipo === "DOCUMENTO" || tipo === "DOCUMENTOS") {
            return "bi bi-paperclip";
        }

        return "bi bi-file-earmark-fill";
    }

    function obtenerRecursosPorTipo(detalle) {
        const tieneNormasAdjuntas = detalle?.tieneNormasAdjuntas === true;

        const tieneFormatosAdjuntos = detalle?.tieneFormatosAdjuntos === true;

        const normasAdjuntas = Array.isArray(detalle?.normasAdjuntas)
            ? detalle.normasAdjuntas
            : [];

        const formatosAdjuntos = Array.isArray(detalle?.formatosAdjuntos)
            ? detalle.formatosAdjuntos
            : [];

        /*
         * Cuando el detalle indica normas adjuntas,
         * la tabla se alimenta de normasAdjuntas.
         */
        if (tieneNormasAdjuntas && normasAdjuntas.length > 0) {
            return normasAdjuntas.map(function (norma) {
                const archivo = norma?.documentoPrincipal || {};

                return {
                    tipoRecursoTabla: "NORMA_ADJUNTA",

                    id: norma?.id ?? "",

                    idPadre: detalle?.id ?? "",

                    contenidoId: norma?.id ?? "",

                    versionId: norma?.versionId ?? "",

                    codigo: norma?.codigo ?? "",

                    titulo: norma?.titulo ?? "",

                    clasificacion: norma?.clasificacion ?? "",

                    fechaVigencia: norma?.fechaVigencia ?? norma?.vigencia ?? "",

                    fhasta: norma?.fhasta ?? "",

                    fechaDesde: norma?.fechaVigencia ?? norma?.vigencia ?? "",

                    fechaHasta: norma?.fhasta ?? "",

                    vigencia: norma?.vigencia ?? "",

                    isUpdate: norma?.isUpdate === true,

                    vigenciaManual: norma?.vigenciaManual === true,

                    renovacion: norma?.renovacion === true,

                    tipoOriginal: norma?.tipo ?? "NORMA_ADJUNTA",

                    idArchivo: archivo?.id ?? "",

                    nombreArchivo: archivo?.nombre ?? "",

                    nombre: norma?.titulo ?? archivo?.nombre ?? norma?.codigo ?? "",

                    tipo:
                        archivo?.tipo ?? obtenerExtensionArchivo(archivo?.nombre) ?? "pdf",

                    tamanio: archivo?.tamanio ?? "",

                    fechaCreacion: norma?.fechaCreacion ?? archivo?.fechaCreacion ?? "",

                    fechaModificacion: norma?.fechaModificacion ?? "",

                    ruta: archivo?.ruta ?? "",

                    documentoPrincipal: archivo,

                    tieneDocumentoPrincipal:
                        norma?.tieneDocumentoPrincipal !== false && !!archivo?.id,

                    descargaPermitida: norma?.descargaPermitida !== false,

                    datosAdjuntos: norma?.datosAdjuntos === true,

                    tieneFormatosAdjuntos: norma?.tieneFormatosAdjuntos === true,

                    semaforo: norma?.semaforo ?? "",
                };
            });
        }

        /*
         * Cuando el detalle indica formatos adjuntos,
         * la tabla se alimenta de formatosAdjuntos.
         */
        if (tieneFormatosAdjuntos && formatosAdjuntos.length > 0) {
            return formatosAdjuntos.map(function (archivo) {
                return {
                    tipoRecursoTabla: "FORMATO_ADJUNTO",

                    id: archivo?.id ?? "",

                    idArchivo: archivo?.id ?? "",

                    nombre: archivo?.nombre ?? "",

                    tipo: archivo?.tipo ?? obtenerExtensionArchivo(archivo?.nombre) ?? "",

                    tamanio: archivo?.tamanio ?? "",

                    fechaCreacion: archivo?.fechaCreacion ?? "",

                    fechaActualizacion: archivo?.fechaActualizacion ?? "",

                    usuarioCreacion: archivo?.usuarioCreacion ?? "",

                    version: archivo?.version ?? "",

                    ruta: archivo?.ruta ?? "",

                    tipoRecurso: archivo?.tipoRecurso ?? "DOCUMENTO",
                };
            });
        }

        return [];
    }

    function obtenerTituloTabla(detalle, total = 0) {
        const tipo = String(detalle?.tipo || "").trim().toUpperCase();
        if (tipo === "DOCUMENTO" || tipo === "DOCUMENTOS") {
            return "Formatos Adjuntos de Documento";
        }
        if (detalle?.tieneNormasAdjuntas === true) {
            return "Normas Adjuntas";
        }

        if (detalle?.tieneFormatosAdjuntos === true) {
            return "Formatos Adjuntos de Norma";
        }

        return "Archivos Adjuntos";
    }

    function quitarExtensionTitulo(titulo) {
        return String(titulo ?? "").replace(/\.[a-z0-9]+\s*$/i, "");
    }

    function escaparDatoDocumento(valor) {
        return String(valor ?? "").replace(/[&<>"']/g, function (caracter) {
            return {
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;",
            }[caracter];
        });
    }

    function obtenerExtensionArchivo(nombre) {
        const valor = String(nombre || "")
            .trim()
            .toLowerCase();

        if (!valor || !valor.includes(".")) {
            return "";
        }

        return valor.split(".").pop();
    }

    function formatearFechaDetalle(fecha, separador = "-") {
        if (!fecha) {
            return "";
        }

        const valor = String(fecha).trim();

        const coincidencia = valor.match(/^(\d{4})[-\/](\d{2})[-\/](\d{2})/);

        if (coincidencia) {
            const [, anio, mes, dia] = coincidencia;

            return `${dia}${separador}${mes}${separador}${anio}`;
        }

        const fechaLocal = valor.match(/^(\d{2})[-\/](\d{2})[-\/](\d{4})(?:T|\s|$)/);
        if (fechaLocal) {
            return `${fechaLocal[1]}${separador}${fechaLocal[2]}${separador}${fechaLocal[3]}`;
        }

        const fechaObjeto = new Date(valor);

        if (Number.isNaN(fechaObjeto.getTime())) {
            return valor;
        }

        return fechaObjeto.toLocaleDateString("es-MX", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
        }).replace(/\//g, separador);
    }

    function extensionArchivoPorTipo(tipo, nombre) {
        const valor = String(tipo || "").trim().toLowerCase().replace(/^\.+/, "");
        const extensionesMime = {
            "application/pdf": "pdf",
            "application/msword": "doc",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
            "application/vnd.ms-excel": "xls",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
            "application/vnd.ms-powerpoint": "ppt",
            "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
        };
        const extension = extensionesMime[valor.split(";")[0].trim()] ||
            (/^[a-z0-9]+$/.test(valor) ? valor : obtenerExtensionArchivo(nombre));

        return extension ? escaparDatoDocumento(`.${extension}`) : "";
    }

    function aplicarEstilosDetalleTabla(selector = "#tabla-dinamica") {
        const tabla = document.querySelector(`${selector} table`);
        document.querySelector(`${selector} .tabla-h1`)?.style.setProperty("text-transform", "none", "important");

        if (!tabla) return;

        tabla.classList.add("table-hover");
        tabla.style.border = "1px solid #d9dff5";
        tabla.style.borderRadius = "4px";

        tabla.style.overflow = "visible";

        const responsive = document.querySelector(
            `${selector} .table-responsive`
        );

        if (responsive) {
            responsive.style.overflow = "visible";
        }

        tabla.querySelectorAll("thead th").forEach((th) => {
            th.style.fontWeight = "700";
            th.style.background = "#fff";
        });

        tabla.querySelectorAll("tbody tr").forEach((tr, index) => {
            tr.style.background = index % 2 === 0 ? "#f5f5f5" : "#fff";
        });

        tabla.querySelectorAll(".btn-link").forEach((btn) => {
            btn.style.color = "#8a3d62";
            btn.style.textDecoration = "none";
        });
    }

    /*************************************/
    /* EXPONER RECARGA DE TABLA */
    /*************************************/
    window.obtenerInformacionTabla = obtenerInformacionTabla;

    function inicializarDetalleInventario() {
        const contenedor = document.getElementById("tabla-dinamica");
        if (!contenedor) return Promise.resolve();
        const clave = window.location.pathname + window.location.search;
        const anterior = window.detalleInventarioCargasIniciales.get(contenedor);
        if (anterior?.clave === clave) return anterior.promesa;
        const promesa = obtenerInformacionTabla();
        window.detalleInventarioCargasIniciales.set(contenedor, { clave, promesa });
        return promesa;
    }

    if (window.Liferay) {
        window.informacionEventoNavigate = inicializarDetalleInventario;
        window.Liferay.on("endNavigate", window.informacionEventoNavigate);
    }
    await inicializarDetalleInventario();
})();

document.addEventListener("click", function (e) {
    const btnToggleMenu = e.target.closest(".btn-toggle-menu");

    if (btnToggleMenu) {
        e.stopPropagation();

        const wrapper = btnToggleMenu.closest(".menu-acciones-wrapper");
        const cardDoc = btnToggleMenu.closest(".detalle-card-doc");

        const menu = wrapper
            ? wrapper.querySelector(".menu-acciones-card")
            : cardDoc?.querySelector(".detalle-menu-principal");

        if (!menu) return;

        const estabaAbierto = !menu.classList.contains("d-none");

        document.querySelectorAll(".menu-acciones-card").forEach((menuAbierto) => {
            menuAbierto.classList.add("d-none");
        });

        if (!estabaAbierto) {
            menu.classList.remove("d-none");
        }

        return;
    }

    const btnRegresar = e.target.closest(".btn-regresar");

    if (btnRegresar) {
        e.preventDefault();
        window.history.back();
        return;
    }

    const btnHistorico = e.target.closest(".btn-historico");

    if (btnHistorico) {
        const idDocumento =
            btnHistorico.dataset.id ||
            new URLSearchParams(window.location.search).get("id") ||
            "";

        if (!idDocumento) {
            console.warn(
                "No se encontró el identificador para consultar el histórico."
            );
            return;
        }

        const parametros = new URLSearchParams();

        parametros.set("documento-prin", idDocumento);

        window.location.href =
            "/web/normateca/historico" + `?${parametros.toString()}`;

        return;
    }

    const btnPantallaPrincipal = e.target.closest(".btn-pantalla-principal");

    if (btnPantallaPrincipal) {
        window.location.href = "/web/normateca/inicio";
        return;
    }

    const btnVistaPrevia = e.target.closest(".btn-vista-previa");

    if (btnVistaPrevia) {
        console.log("Vista previa temporalmente deshabilitada:", {
            id: btnVistaPrevia.dataset.id,
            ruta: btnVistaPrevia.dataset.ruta,
        });
        return;
    }

    const btnDescargar = e.target.closest(".btn-descargar");

    if (btnDescargar) {
        console.log("Descargar archivo:", {
            id: btnDescargar.dataset.id,
            ruta: btnDescargar.dataset.ruta,
        });
        return;
    }

    const btnEditar = e.target.closest(".btn-editar");

    if (btnEditar) {
        console.log("Actualizar archivo:", btnEditar.dataset.id);
        return;
    }

    const btnEliminar = e.target.closest(".btn-eliminar-formato, .btn-eliminar");

    if (btnEliminar) {
        console.log("Eliminar archivo:", btnEliminar.dataset.id);
        return;
    }

    const btnVistaPreviaPrincipal = e.target.closest(
        ".btn-vista-previa-principal"
    );

    if (btnVistaPreviaPrincipal) {
        console.log("Vista previa principal:", {
            id: btnVistaPreviaPrincipal.dataset.id,
            ruta: btnVistaPreviaPrincipal.dataset.ruta,
        });
        return;
    }

    const btnDescargarPrincipal = e.target.closest(".btn-descargar-principal");

    if (btnDescargarPrincipal) {
        console.log("Descargar principal:", {
            id: btnDescargarPrincipal.dataset.id,
            ruta: btnDescargarPrincipal.dataset.ruta,
        });
        return;
    }

    document.querySelectorAll(".menu-acciones-card").forEach((menu) => {
        menu.classList.add("d-none");
    });
});

