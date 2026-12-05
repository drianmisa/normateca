(function () {
    window.controladorTipoEnciclopediaDetalle?.abort();
    const controlador = new AbortController();
    window.controladorTipoEnciclopediaDetalle = controlador;
    let enProceso = false;

    function idValido(valor) {
        return Number.isSafeInteger(Number(valor)) && Number(valor) > 0;
    }

    async function registrar(datos, convertir, status, mensaje, correcto, sustituta) {
        try {
            await window.bitacoraService?.operationLog(
                "POST", "Inventario", convertir ? "Convertir norma a Tipo enciclopedia" : "Revertir Tipo enciclopedia",
                `${correcto ? "Se realizó" : "No se pudo realizar"} la ${convertir ? "conversión a Tipo enciclopedia" : "reversión a norma normal"} de la norma "${datos.codigo} - ${datos.tituloNorma || ""}".${sustituta?.codigo ? ` Norma nueva: ${sustituta.codigo}.` : ""}`,
                Number(status || 500), mensaje || ""
            );
        } catch (error) {
            console.error("[Tipo enciclopedia] Error al registrar la bitácora:", error);
        }
    }

    function mostrarResultado(resultado, destino) {
        let navegado = false;
        function navegar() {
            if (!destino || navegado) return;
            navegado = true;
            document.removeEventListener("click", detectarCierre, true);
            window.location.href = destino;
        }
        function detectarCierre(event) {
            const boton = event.target.closest("button");
            if (boton?.id === "btn-aceptar") navegar();
        }
        if (destino) {
            // Compatibilidad con el botón del modal compartido de resultados.
            document.addEventListener("click", detectarCierre, { capture: true, signal: controlador.signal });
        }
        window.abrirModal({
            ...resultado,
            ...(destino ? { onAceptar: navegar, onCerrar: navegar, onCancelar: navegar } : {}),
        });
    }

    async function confirmar(check) {
        const datos = { ...check.dataset };
        const anterior = datos.tipoEnciclopedia === "true";
        const convertir = !anterior;
        let fase = "confirmando";
        function quitarCancelacion() {
            document.removeEventListener("click", detectarCancelacion, true);
            controlador.signal.removeEventListener("abort", cancelar);
        }
        function liberar(valor = anterior) {
            check.checked = valor;
            check.disabled = false;
            enProceso = false;
        }
        function cancelar() {
            if (fase !== "confirmando") return;
            fase = "finalizado";
            quitarCancelacion();
            liberar();
        }
        function detectarCancelacion(event) {
            const boton = event.target.closest("button");
            if (["cancelar", "no"].includes(String(boton?.textContent || "").trim().toLowerCase())) cancelar();
        }
        check.checked = anterior;
        if (controlador.signal.aborted) {
            fase = "finalizado";
            liberar();
            return;
        }
        controlador.signal.addEventListener("abort", cancelar, { once: true });
        try {
            const esAdmin = typeof window.usuarioEsAdminNormateca === "function"
                ? await window.usuarioEsAdminNormateca()
                : [2, 3].includes(Number(window.obtenerRolNORMATECA?.()?.permisos));
            if (controlador.signal.aborted || fase !== "confirmando") return;
            if (!esAdmin) throw new Error("Solo los administradores pueden modificar el tipo de la norma.");
            if (datos.tipoRegistro !== "NORMA" || !/^N-\d+$/i.test(String(datos.codigo || "").trim())) {
                throw new Error("Esta acción solo está disponible para normas principales.");
            }
            if (!idValido(datos.contenidoId) || !idValido(datos.versionId)) {
                throw new Error("No se encontró la norma o su versión vigente. Vuelva a consultar el detalle.");
            }
            if (typeof window.abrirModal !== "function") throw new Error("No se encuentra disponible el modal de confirmación.");
            document.addEventListener("click", detectarCancelacion, { capture: true, signal: controlador.signal });
            window.abrirModal({
                paso: 1,
                titulo: convertir ? "Tipo enciclopedia" : "Revertir Tipo enciclopedia",
                contenido: convertir
                    ? `¿Desea convertir en Tipo enciclopedia la norma ${datos.codigo}?`
                    : `Esta acción enviará al Histórico la norma ${datos.codigo} completa: la norma principal, sus normas hijas, sus leyendas de clasificación y sus formatos adjuntos. La norma dejará de estar vigente en el Inventario y en el PTA. ¿Desea continuar y generar una nueva norma para su posterior edición?`,
                btnAceptar: "Aceptar",
                btnCerrar: "Cancelar",
                onCancelar: cancelar,
                onCerrar: cancelar,
                onAceptar: async function (ok) {
                    if (fase !== "confirmando") return;
                    if (!ok) { cancelar(); return; }
                    fase = "enviando";
                    quitarCancelacion();
                    let status = 500;
                    let resultadoModal;
                    let destino;
                    let nuevoEstado = anterior;
                    window.mostrarLoaderPeticion?.();
                    try {
                        sessionStorage.setItem("functional-id", convertir ? "Convertir norma a Tipo enciclopedia" : "Revertir Tipo enciclopedia");
                        if (typeof window.tokenizerTransactionId !== "function" || typeof window.apiFetch !== "function") {
                            throw new Error("No se encuentran disponibles los servicios de la operación.");
                        }
                        await window.tokenizerTransactionId();
                        const endpoint = `/api/v1/inventario/normas/${encodeURIComponent(datos.contenidoId)}/enciclopedia${convertir ? "" : "/reversion"}?versionId=${encodeURIComponent(datos.versionId)}`;
                        // Conversión y reversión se envían sin cuerpo, conforme al contrato.
                        const response = await window.apiFetch("normativas", endpoint, "POST");
                        const resultado = response?.data;
                        status = Number(resultado?.errorMessageDTO?.statusCode || resultado?.statusCode || response?.status || 500);
                        if (!response || response.ok === false || status >= 400 || resultado?.errorMessageDTO) {
                            if (status < 400) status = Number(response?.status) >= 400 ? Number(response.status) : 500;
                            throw new Error(resultado?.errorMessageDTO?.message || resultado?.message || "No fue posible modificar el tipo de la norma.");
                        }
                        const sustituta = resultado?.dataResponse;
                        const texto = !convertir && sustituta?.codigo
                            ? `La norma ${sustituta.codigoOrigen || datos.codigo} pasó al Histórico. Se generó la norma ${sustituta.codigo}, asociada con ${sustituta.codigoOrigen || datos.codigo}; edítela desde el Inventario.`
                            : resultado?.message || (convertir ? "Norma convertida a Tipo enciclopedia correctamente." : "Enciclopedia archivada y norma normal creada.");
                        await registrar(datos, convertir, status, texto, true, sustituta);
                        nuevoEstado = convertir;
                        check.dataset.tipoEnciclopedia = String(nuevoEstado);
                        check.checked = nuevoEstado;
                        if (convertir) {
                            try {
                                await window.obtenerInformacionTabla?.();
                            } catch (error) {
                                console.error("[Tipo enciclopedia] La conversión terminó, pero falló la recarga:", error);
                            }
                        } else {
                            // El contenido original ya está archivado; regresar al Inventario.
                            destino = "/web/normateca/inventario";
                        }
                        resultadoModal = { paso: 2, tipo: "Aceptar", titulo: "Completado", contenido: texto, btnAceptar: "Cerrar" };
                    } catch (error) {
                        const texto = error.message || "No fue posible modificar el tipo de la norma.";
                        await registrar(datos, convertir, status, texto, false);
                        resultadoModal = { paso: 2, tipo: "Error", titulo: "Error", contenido: texto, btnAceptar: "Cerrar" };
                    } finally {
                        fase = "finalizado";
                        liberar(nuevoEstado);
                        // Evitar otra operación sobre el registro archivado mientras se muestra el resultado.
                        if (destino) check.disabled = true;
                        window.ocultarLoaderPeticion?.();
                    }
                    setTimeout(function () { mostrarResultado(resultadoModal, destino); }, 500);
                },
            });
        } catch (error) {
            cancelar();
            window.abrirModal?.({ paso: 2, tipo: "Error", titulo: "Error", contenido: error.message, btnAceptar: "Cerrar" });
            console.error("[Tipo enciclopedia] Error al abrir la confirmación:", error);
        }
    }

    document.addEventListener("click", function (event) {
        const check = event.target.closest(".check-tipo-enciclopedia");
        if (!check) return;
        event.preventDefault();
        event.stopPropagation();
        if (check.disabled || enProceso) return;
        enProceso = true;
        check.disabled = true;
        // Esperar a que el navegador restaure el checkbox por preventDefault.
        setTimeout(function () { confirmar(check); }, 0);
    }, { signal: controlador.signal });
})();
