(async () => {
    const CONFIGURACION_PERMISOS_NORMAS = {
        functionalId: "Consultar permisos de normas por usuario",
        nombreOperacion: "Obtener permisos de normas por usuario",
    };

    /*
      |--------------------------------------------------------------------------
      | OBTENER DATOS DE LA URL
      |--------------------------------------------------------------------------
      */

    function obtenerParametrosUsuario() {
        const params = new URLSearchParams(window.location.search);

        return {
            idUsuario: params.get("idUsuario") || "",
            criterioBusqueda: params.get("criterioBusqueda") || "",
            nombre: params.get("nombre") || "",
            usuario: params.get("usuario") || "",
            area: params.get("area") || "",
            expediente: params.get("expediente") || "",
            rol: params.get("rol") || "",
            puesto: params.get("puesto") || "",
            correo: params.get("correo") || "",
            idUserGroup: params.get("idUserGroup") || "",
        };
    }

    /*
      |--------------------------------------------------------------------------
      | UTILIDADES DE LA CONSULTA
      |--------------------------------------------------------------------------
      */

    function obtenerDetalleError(error) {
        const resultado = {
            statusCode: Number(error?.statusCode) || 500,
            message: error?.message || "Error desconocido al consultar los permisos",
        };

        const mensajeError = String(error?.message ?? "");
        const indiceJson = mensajeError.indexOf("{");

        if (indiceJson === -1) {
            return resultado;
        }

        try {
            const errorObj = JSON.parse(mensajeError.substring(indiceJson));

            resultado.statusCode =
                Number(
                    errorObj?.errorMessageDTO?.statusCode ?? errorObj?.statusCode ?? 500
                ) || 500;

            resultado.message =
                errorObj?.errorMessageDTO?.message ||
                errorObj?.message ||
                resultado.message;
        } catch (errorParseo) {
            console.error(
                "[GESTIÓN PERMISOS] No fue posible interpretar el error:",
                errorParseo
            );
        }

        return resultado;
    }

    function obtenerDataResponse(response) {
        const dataResponse =
            response?.data?.dataResponse ?? response?.dataResponse ?? [];

        if (Array.isArray(dataResponse)) {
            return dataResponse;
        }

        if (Array.isArray(dataResponse?.normas)) {
            return dataResponse.normas;
        }

        return [];
    }

    function convertirBooleano(valor) {
        if (valor === true || valor === 1) {
            return true;
        }

        const texto = String(valor ?? "")
            .trim()
            .toLowerCase();

        return (
            texto === "true" || texto === "si" || texto === "sí" || texto === "1"
        );
    }

    function normalizarNormaPermiso(norma) {
        const registro = norma && typeof norma === "object" ? norma : {};

        const verPdf =
            registro.verPdf ??
            registro.ver ??
            registro.visualizar ??
            registro.permisoVer ??
            registro.permisoVisualizacion ??
            false;

        const verPdfActivo = convertirBooleano(verPdf);

        const descargarActivo = false;

        return {
            ...registro,
            id:
                registro.id ??
                registro.normaId ??
                registro.idNorma ??
                registro.contenidoId ??
                "",
            codigo: registro.codigo ?? "",
            nombre: registro.nombre ?? registro.titulo ?? "",
            clasificacion: registro.clasificacion ?? "",
            verPdf: verPdfActivo,
            descargar: descargarActivo,
            permisoActivo:
                convertirBooleano(
                    registro.permisoActivo ?? registro.activo ?? registro.asignado
                ) ||
                verPdfActivo ||
                descargarActivo,
        };
    }

    async function registrarBitacoraConsultaPermisos(
        usuarioId,
        statusCode,
        mensaje
    ) {
        if (!window.bitacoraService?.operationLog) {
            console.warn("[GESTIÓN PERMISOS] bitacoraService no está disponible");
            return;
        }

        await window.bitacoraService.operationLog(
            "GET",
            "Consultar",
            CONFIGURACION_PERMISOS_NORMAS.nombreOperacion,
            `Se consultan los permisos de normas del usuario ${usuarioId}`,
            Number(statusCode) || 500,
            JSON.stringify(mensaje || "Consulta exitosa")
        );
    }

    /*
      |--------------------------------------------------------------------------
      | ESTADO LOCAL
      |--------------------------------------------------------------------------
      */

    let normasGestion = [];
    let clasificacionEnProceso = false;
    let clasificacionesDesactualizadas = false;

    function obtenerNormasClasificacion(clasificacion, normas = normasGestion) {
        return normas.filter((norma) =>
            normalizarBusquedaPermisos(norma.clasificacion).toUpperCase() === clasificacion
        );
    }

    function actualizarChecksClasificacion() {
        document.querySelectorAll(".check-permiso-clasificacion").forEach(function (check) {
            const normas = obtenerNormasClasificacion(check.dataset.clasificacion);
            const asignadas = normas.filter((norma) => norma.verPdfOriginal === true).length;
            check.checked = normas.length > 0 && asignadas === normas.length;
            check.indeterminate = false;
            check.disabled = clasificacionEnProceso || clasificacionesDesactualizadas || !normas.length;
        });
    }

    function establecerNormasGestion(normas) {
        normasGestion = normas.map((norma) => ({
            ...norma,
            verPdfOriginal: norma.verPdf,
            descargarOriginal: norma.descargar,
        }));
    }

    /*
      |--------------------------------------------------------------------------
      | RELACIONAR NORMAS POR CÓDIGO
      |--------------------------------------------------------------------------
      */

    function normalizarCodigoPermiso(codigo) {
        return String(codigo || "").trim().toUpperCase();
    }

    function obtenerCodigoPadrePermiso(codigo) {
        return normalizarCodigoPermiso(codigo).match(/^(N-\d+)-\d+$/)?.[1] || "";
    }

    function agruparNormasPermisos() {
        const grupos = new Map();
        normasGestion.forEach(function (norma) {
            const codigoPadre = obtenerCodigoPadrePermiso(norma.codigo);
            const codigoGrupo = codigoPadre || normalizarCodigoPermiso(norma.codigo) || String(norma.id);
            if (!grupos.has(codigoGrupo)) {
                grupos.set(codigoGrupo, { codigo: codigoGrupo, padres: [], hijas: [] });
            }
            grupos.get(codigoGrupo)[codigoPadre ? "hijas" : "padres"].push(norma);
        });

        const compararCodigo = (a, b) => a.codigo.localeCompare(b.codigo, "es", { numeric: true });
        const ordenados = Array.from(grupos.values()).sort(compararCodigo);
        ordenados.forEach((grupo) => grupo.hijas.sort(compararCodigo));
        return ordenados;
    }

    function escaparTextoPermiso(valor) {
        const caracteres = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
        return String(valor ?? "").replace(/[&<>"']/g, (caracter) => caracteres[caracter]);
    }

    /*
      |--------------------------------------------------------------------------
      | CONTAR CAMBIOS
      |--------------------------------------------------------------------------
      */

    function obtenerCantidadCambios() {
        return normasGestion.filter((norma) => {
            return (
                norma.verPdf !== norma.verPdfOriginal ||
                norma.descargar !== norma.descargarOriginal
            );
        }).length;
    }

    /*
      |--------------------------------------------------------------------------
      | RENDERIZAR RESUMEN
      |--------------------------------------------------------------------------
      */

    function actualizarResumenPermisos() {
        actualizarChecksClasificacion();
        const resumen = document.querySelector("#resumen-permisos-cantidad");

        if (!resumen) {
            return;
        }

        const cantidad = obtenerCantidadCambios();

        resumen.textContent =
            cantidad === 1
                ? "1 norma modificada pendiente"
                : `${cantidad} normas modificadas pendientes`;
    }

    /*
      |--------------------------------------------------------------------------
      | CREAR FILA DE NORMA
      |--------------------------------------------------------------------------
      */

    function crearFilaNormaPermiso(norma, permiteSeleccion = true) {
        const codigoPadre = obtenerCodigoPadrePermiso(norma.codigo);
        return `
          <tr class="${codigoPadre ? "norma-permiso-hija" : "norma-permiso-padre"}">
            <td class="permiso-ver-pdf">
              ${permiteSeleccion ? `<input type="checkbox" class="check-permiso-ver"
                data-id="${escaparTextoPermiso(norma.id)}"
                aria-label="Ver PDF de ${escaparTextoPermiso(norma.codigo)}: ${escaparTextoPermiso(norma.nombre)}"
                ${norma.verPdf ? "checked" : ""}>` : ""}
            </td>
            <td class="permiso-codigo">
              ${codigoPadre ? '<span aria-hidden="true">↳</span> ' : ""}${escaparTextoPermiso(norma.codigo)}
            </td>
            <td>${escaparTextoPermiso(norma.nombre)}</td>
            <td>${codigoPadre ? `Norma extendida de ${escaparTextoPermiso(codigoPadre)}` : "Norma principal"}</td>
            <td>${escaparTextoPermiso(norma.clasificacion)}</td>
            <td class="permiso-estado">${norma.permisoActivo ? "Asignado" : ""}</td>
          </tr>`;
    }

    /*
      |--------------------------------------------------------------------------
      | RENDERIZAR NORMAS
      |--------------------------------------------------------------------------
      */

    function obtenerFiltroBusquedaPermisos() {
        const buscador = document.querySelector("#txtBuscar") ||
            document.querySelector(".buscador-normateca");
        return buscador?.value || "";
    }

    function normalizarBusquedaPermisos(valor) {
        return String(valor || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .trim();
    }

    function renderizarNormas(filtro = "") {
        const contenedor = document.querySelector("#lista-normas-permisos");

        if (!contenedor) {
            return;
        }

        const busqueda = normalizarBusquedaPermisos(filtro);

        const coincide = (norma) => {
            if (!busqueda) {
                return true;
            }

            return (
                normalizarBusquedaPermisos(norma.codigo).includes(busqueda) ||
                normalizarBusquedaPermisos(norma.nombre).includes(busqueda) ||
                normalizarBusquedaPermisos(norma.clasificacion).includes(busqueda)
            );
        };

        const filas = [];
        agruparNormasPermisos().forEach(function (grupo) {
            const coincidePadre = grupo.padres.some(coincide);
            const hijas = coincidePadre ? grupo.hijas : grupo.hijas.filter(coincide);
            if (!coincidePadre && !hijas.length) return;
            // Una hija encontrada conserva a su padre como contexto de la relación.
            if (!grupo.padres.length) {
                // El padre ausente es solo visual; no se agrega al estado ni al guardado.
                filas.push(crearFilaNormaPermiso({ codigo: grupo.codigo, nombre: "", clasificacion: "" }, false));
            }
            grupo.padres.forEach((norma) => filas.push(crearFilaNormaPermiso(norma)));
            hijas.forEach((norma) => filas.push(crearFilaNormaPermiso(norma)));
        });

        contenedor.innerHTML = `
          <table class="tabla-permisos-normas">
            <thead><tr>
              <th scope="col" class="permiso-ver-pdf">Ver PDF</th>
              <th scope="col">Código</th>
              <th scope="col">Norma</th>
              <th scope="col">Tipo</th>
              <th scope="col">Clasificación</th>
              <th scope="col">Estado</th>
            </tr></thead>
            <tbody>${filas.join("") || '<tr><td colspan="6" class="text-center">No se encontraron normas.</td></tr>'}</tbody>
          </table>`;
    }

    /*
      |--------------------------------------------------------------------------
      | CREAR PANTALLA
      |--------------------------------------------------------------------------
      */

    function crearGestionPermisos() {
        const contenedor = document.querySelector("#tabla-dinamica");

        if (!contenedor) {
            console.error("[GESTIÓN PERMISOS] No existe #tabla-dinamica");
            return;
        }

        const datosUsuario = obtenerParametrosUsuario();

        contenedor.innerHTML = `
        <style>
          .gestion-permisos #lista-normas-permisos {
            max-height: 430px;
            overflow: auto;
            border: 1px solid #d9dce4;
          }
          .gestion-permisos .tabla-permisos-normas {
            width: 100%;
            min-width: 900px;
            border-collapse: collapse;
            font-size: 13px;
          }
          .gestion-permisos .tabla-permisos-normas th,
          .gestion-permisos .tabla-permisos-normas td {
            padding: 12px 14px;
            text-align: left;
            vertical-align: middle;
            white-space: normal;
            border-bottom: 1px solid #e1e3e6;
          }
          .gestion-permisos .tabla-permisos-normas th {
            position: sticky;
            top: 0;
            z-index: 1;
            background: #fff;
          }
          .gestion-permisos .tabla-permisos-normas tbody tr:nth-child(odd) {
            background: #f7f7f7;
          }
          .gestion-permisos .tabla-permisos-normas .permiso-ver-pdf {
            width: 70px;
            text-align: center;
          }
          .gestion-permisos .tabla-permisos-normas .permiso-codigo {
            min-width: 130px;
            white-space: nowrap;
          }
          .gestion-permisos .norma-permiso-padre .permiso-codigo {
            font-weight: 600;
          }
          .gestion-permisos .norma-permiso-hija .permiso-codigo {
            padding-left: 34px;
          }
          .gestion-permisos .permiso-estado {
            color: #68737d;
          }
        </style>
        <div
          class="gestion-permisos"
          style="
            width: 100%;
            background: #fff;
          "
        >
          <!-- ENCABEZADO -->

          <div class="d-flex justify-content-start mb-3">
            <button
              type="button"
              id="btn-regresar-permisos"
              class="btn btn-primary"
            >
              <i class="bi bi-arrow-left"></i>
              Regresar
            </button>
          </div>
  
          <div
            style="
              display: flex;
              justify-content: space-between;
              align-items: center;
              margin-bottom: 15px;
            "
          >
            <h1 class="tabla-h1">
              Gestión de Permisos por Norma / Clasificación
            </h1>
          </div>
  
          <hr class="red">
  
          <!-- INFORMACIÓN DEL USUARIO -->
  
          <div
            style="
              background: #f5f5f5;
              padding: 14px 16px;
              margin-bottom: 18px;
            "
          >
            <div
              style="
                font-weight: 700;
                margin-bottom: 8px;
              "
            >
              ${datosUsuario.usuario || "Usuario"}
            </div>
  
            <div
              style="
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 5px 30px;
                font-size: 13px;
              "
            >
              <div>
                <strong>Área:</strong>
                ${datosUsuario.area || "-"}
              </div>
  
              <div>
                <strong>Expediente:</strong>
                ${datosUsuario.expediente || "-"}
              </div>
  
              <div>
                <strong>Puesto:</strong>
                ${datosUsuario.puesto || "-"}
              </div>
  
              <div>
                <strong>Rol:</strong>
                ${datosUsuario.rol || "-"}
              </div>
            </div>
          </div>
  
          <!-- CUERPO -->
  
          <div
            style="
              display: grid;
              grid-template-columns: minmax(0, 1fr) 230px;
              gap: 15px;
              align-items: start;
            "
          >
            <!-- LISTADO -->
  
            <div style="min-width: 0;">
              <div
                style="
                  font-weight: 600;
                  margin-bottom: 8px;
                "
              >
                Panel de Asignación - Normas Sensibles
              </div>
              <p style="font-size: 13px; color: #666; margin-bottom: 12px;">
                Normas confidenciales y restringidas, principales y extendidas (hijas).
                El permiso asignable es Ver PDF. Los formatos adjuntos no se gestionan aquí.
              </p>
  
              <div style="border: 1px solid #d9dce4; border-radius: 2px; padding: 12px 20px; margin-bottom: 12px;">
                <div style="font-weight: 600; margin-bottom: 8px;">Asignar permisos por clasificación</div>
                <div style="display: flex; flex-wrap: wrap; gap: 12px 30px;">
                  <label style="display: inline-flex; align-items: center; gap: 8px; margin: 0; font-weight: normal;">
                    <input type="checkbox" class="check-permiso-clasificacion" data-clasificacion="RESTRINGIDA">
                    Ver PDF · Todas las Restringidas
                  </label>
                  <label style="display: inline-flex; align-items: center; gap: 8px; margin: 0; font-weight: normal;">
                    <input type="checkbox" class="check-permiso-clasificacion" data-clasificacion="CONFIDENCIAL">
                    Ver PDF · Todas las Confidenciales
                  </label>
                </div>
              </div>

              <div id="lista-normas-permisos"></div>
            </div>
  
            <!-- RESUMEN -->
  
            <div>
              <div
                style="
                  font-weight: 600;
                  margin-bottom: 8px;
                "
              >
                Resumen de permisos:
              </div>
  
              <div
                style="
                  border: 1px solid #d9dce4;
                  min-height: 95px;
                  padding: 15px;
                  box-shadow: 0 1px 5px rgba(0,0,0,.08);
                  font-size: 13px;
                "
              >
                <span id="resumen-permisos-cantidad">
                  0 normas modificadas pendientes
                </span>
              </div>
            </div>
          </div>
  
          <!-- BOTONES -->
  
          <div
            style="
              display: flex;
              justify-content: flex-end;
              gap: 15px;
              margin-top: 30px;
            "
          >
            <button
              type="button"
              class="btn btn-outline-secondary"
              id="btn-cancelar-permisos"
            >
              Cancelar
            </button>
  
            <button
              type="button"
              class="btn btn-primary"
              id="btn-guardar-permisos"
            >
              Guardar permisos
            </button>
          </div>
        </div>
      `;

        renderizarNormas(obtenerFiltroBusquedaPermisos());
        actualizarResumenPermisos();
    }

    /*
      |--------------------------------------------------------------------------
      | CAMBIAR PERMISO
      |--------------------------------------------------------------------------
      */

    function actualizarPermiso(idNorma, campo, valor) {
        const norma = normasGestion.find(
            (item) => String(item.id) === String(idNorma)
        );

        if (!norma) {
            return;
        }

        norma[campo] = valor;

        actualizarResumenPermisos();
    }

    function cancelarGestionPermisos() {
        if (obtenerCantidadCambios() === 0) {
            window.location.href = "/web/normateca/administracion";
            return;
        }

        abrirModal({
            paso: 1,
            titulo: "Salir sin guardar",
            contenido: "Tiene cambios sin guardar. ¿Desea salir sin guardar los permisos asignados?",
            btnAceptar: "Aceptar",
            btnCerrar: "Cancelar",
            onAceptar: function (ok) {
                if (ok) window.location.href = "/web/normateca/administracion";
            },
        });
    }

    /*
      |--------------------------------------------------------------------------
      | EVENTOS
      |--------------------------------------------------------------------------
      */

    function configurarEventosGestionPermisos() {
        const contenedor = document.querySelector("#tabla-dinamica");

        if (!contenedor) {
            return;
        }

        /*
          |--------------------------------------------------------------------------
          | CHANGE
          |--------------------------------------------------------------------------
          */

        contenedor.onchange = function (event) {
            const checkVer = event.target.closest(".check-permiso-ver");

            if (checkVer) {
                actualizarPermiso(checkVer.dataset.id, "verPdf", checkVer.checked);

                return;
            }
        };

        /*
          |--------------------------------------------------------------------------
          | INPUT BUSCADOR
          |--------------------------------------------------------------------------
          */

        if (window.gestionPermisosEventoBusqueda) {
            document.removeEventListener("input", window.gestionPermisosEventoBusqueda);
        }

        window.gestionPermisosEventoBusqueda = function (event) {
            if (!document.contains(contenedor) || !contenedor.querySelector(".gestion-permisos")) {
                return;
            }
            if (!event.target.matches?.("#txtBuscar, .buscador-normateca")) {
                return;
            }

            event.target.value = event.target.value.slice(0, 40);
            renderizarNormas(event.target.value);
        };
        document.addEventListener("input", window.gestionPermisosEventoBusqueda);

        /*
          |--------------------------------------------------------------------------
          | CLICK
          |--------------------------------------------------------------------------
          */

        contenedor.onclick = function (event) {
            const checkClasificacion = event.target.closest(".check-permiso-clasificacion");
            if (checkClasificacion) {
                event.preventDefault();
                event.stopPropagation();
                confirmarPermisosClasificacion(checkClasificacion);
                return;
            }

            /*
              |--------------------------------------------------------------------------
              | CANCELAR O REGRESAR
              |--------------------------------------------------------------------------
              */

            if (event.target.closest("#btn-cancelar-permisos, #btn-regresar-permisos")) {
                event.preventDefault();
                event.stopPropagation();
                cancelarGestionPermisos();

                return;
            }

            /*
              |--------------------------------------------------------------------------
              | GUARDAR
              |--------------------------------------------------------------------------
              */

            const botonGuardar = event.target.closest("#btn-guardar-permisos");

            if (botonGuardar) {
                event.preventDefault();
                event.stopPropagation();

                guardarPermisos(botonGuardar);
            }
        };
    }

    /*
      |--------------------------------------------------------------------------
      | GUARDAR PERMISOS
      |--------------------------------------------------------------------------
      */

    function obtenerDatoUsuariosLog(valor) {
        const dato = String(valor ?? "").trim();

        return dato || "Sin dato";
    }

    async function registrarBitacoraGuardarPermisos(
        statusCode,
        respuestaOperacion,
        detalleOperacion,
        datosUsuario,
        metodo = "PUT",
        nombreOperacion = "Actualizar permisos de normas"
    ) {
        if (!window.bitacoraService?.usuariosLog) {
            console.warn("[GESTIÓN PERMISOS] usuariosLog no está disponible");
            return;
        }

        await window.bitacoraService.usuariosLog(
            metodo,
            nombreOperacion,
            detalleOperacion,
            Number(statusCode) || 500,
            respuestaOperacion,
            {
                nombreUsuario: obtenerDatoUsuariosLog(
                    datosUsuario.nombre || datosUsuario.usuario
                ),
                expedienteUsuario: obtenerDatoUsuariosLog(datosUsuario.expediente),
                rfcUsuario: "Sin dato",
                areaUsuario: obtenerDatoUsuariosLog(datosUsuario.area),
                puestoUsuario: obtenerDatoUsuariosLog(datosUsuario.puesto),
                usuario: obtenerDatoUsuariosLog(datosUsuario.criterioBusqueda),
            },
            "Usuarios"
        );
    }

    function validarRespuestaPermisos(response, mensajeAlternativo) {
        const resultado = response?.data;
        const status = Number(resultado?.errorMessageDTO?.statusCode || resultado?.statusCode || response?.status || 500);
        const statusHttp = Number(response?.status || status);
        if (!response || response.ok === false || status >= 400 || statusHttp >= 400) {
            const error = new Error(resultado?.errorMessageDTO?.message || resultado?.message ||
                (typeof resultado === "string" ? resultado : mensajeAlternativo));
            error.statusCode = status >= 400 ? status : statusHttp >= 400 ? statusHttp : 500;
            throw error;
        }
        return status;
    }

    function confirmarPermisosClasificacion(check) {
        const contenedor = document.querySelector("#tabla-dinamica");
        const botonGuardar = contenedor?.querySelector("#btn-guardar-permisos");
        if (clasificacionEnProceso || clasificacionesDesactualizadas || botonGuardar?.disabled) return;

        const clasificacion = check.dataset.clasificacion;
        if (!["RESTRINGIDA", "CONFIDENCIAL"].includes(clasificacion)) return;
        const normas = obtenerNormasClasificacion(clasificacion);
        if (!normas.length) return;
        const asignar = !normas.every((norma) => norma.verPdfOriginal === true);
        const nombreClasificacion = clasificacion === "RESTRINGIDA" ? "Restringida" : "Confidencial";
        const datosUsuario = obtenerParametrosUsuario();
        const usuarioId = String(datosUsuario.idUsuario || "").trim();
        if (!/^[1-9]\d*$/.test(usuarioId)) {
            setTimeout(actualizarChecksClasificacion, 0);
            abrirModal({ paso: 2, tipo: "Error", titulo: "Error", contenido: "No se encontró un identificador válido del usuario.", btnAceptar: "Cerrar" });
            return;
        }

        const cambiosPendientes = normasGestion.filter((norma) =>
            norma.verPdf !== norma.verPdfOriginal || norma.descargar !== norma.descargarOriginal
        ).map((norma) => ({ id: norma.id, clasificacion: norma.clasificacion, verPdf: norma.verPdf, descargar: norma.descargar }));
        const controles = Array.from(contenedor.querySelectorAll('.gestion-permisos input[type="checkbox"], .gestion-permisos button'))
            .map((control) => ({ control, disabled: control.disabled }));
        clasificacionEnProceso = true;
        controles.forEach(({ control }) => { control.disabled = true; });
        let fase = "confirmando";
        function vigente() {
            return obtenerParametrosUsuario().idUsuario === datosUsuario.idUsuario && document.contains(contenedor) &&
                Boolean(contenedor.querySelector(".gestion-permisos"));
        }
        function liberar() {
            clasificacionEnProceso = false;
            controles.forEach(({ control, disabled }) => { control.disabled = disabled; });
            if (vigente()) actualizarChecksClasificacion();
        }
        function cancelar() {
            if (fase !== "confirmando") return;
            fase = "finalizado";
            liberar();
        }

        // Esperar a que preventDefault restaure el checkbox antes de abrir el modal.
        setTimeout(function () {
            if (!vigente()) { cancelar(); return; }
            actualizarChecksClasificacion();
            try {
                abrirModal({
                    paso: 1,
                    titulo: asignar ? "Asignar permisos por clasificación" : "Quitar permisos por clasificación",
                    contenido: `¿Desea ${asignar ? "asignar" : "quitar"} el permiso Ver PDF ${asignar ? "a" : "de"} todas las normas de clasificación ${nombreClasificacion} para ${obtenerDatoUsuariosLog(datosUsuario.nombre || datosUsuario.usuario)}?`,
                    btnAceptar: "Aceptar", btnCerrar: "Cancelar",
                    onCancelar: cancelar, onCerrar: cancelar,
                    onAceptar: async function (ok) {
                        if (fase !== "confirmando") return;
                        if (!ok || !vigente()) { cancelar(); return; }
                        fase = "enviando";
                        const metodo = asignar ? "POST" : "PUT";
                        const nombreOperacion = asignar ? "Asignar permisos por clasificación" : "Quitar permisos por clasificación";
                        const detalleOperacion = `${asignar ? "Asignación" : "Revocación"} del permiso Ver PDF para todas las normas de clasificación ${nombreClasificacion}, usuario ${obtenerDatoUsuariosLog(datosUsuario.nombre || datosUsuario.usuario)} (${obtenerDatoUsuariosLog(datosUsuario.usuario || datosUsuario.criterioBusqueda)}).`;
                        let escrituraEnviada = false;
                        let escrituraExitosa = false;
                        let resultadoModal;
                        async function registrar(status, mensaje) {
                            try {
                                await registrarBitacoraGuardarPermisos(status, mensaje, detalleOperacion, datosUsuario, metodo, nombreOperacion);
                            } catch (error) {
                                console.error("[GESTIÓN PERMISOS] No fue posible registrar la operación por clasificación:", error);
                            }
                        }
                        window.mostrarLoaderPeticion?.();
                        try {
                            let permisos = [];
                            if (!asignar) {
                                sessionStorage.setItem("functional-id", CONFIGURACION_PERMISOS_NORMAS.functionalId);
                                await window.tokenizerTransactionId();
                                const consulta = await window.apiFetch("normativas", `/api/v1/administracion/usuarios/${encodeURIComponent(usuarioId)}/permisos/normas`);
                                validarRespuestaPermisos(consulta, "No fue posible consultar las normas para quitar sus permisos.");
                                const coincidencias = obtenerNormasClasificacion(clasificacion, obtenerDataResponse(consulta).map(normalizarNormaPermiso));
                                if (!coincidencias.length) {
                                    const error = new Error(`No se encontraron normas de clasificación ${nombreClasificacion} para actualizar.`);
                                    error.statusCode = 404;
                                    throw error;
                                }
                                if (coincidencias.some((norma) => !/^[1-9]\d*$/.test(String(norma.id)))) {
                                    throw new Error("No se encontraron identificadores válidos para todas las normas de la clasificación.");
                                }
                                permisos = Array.from(new Map(coincidencias.map((norma) =>
                                    [String(norma.id), { contenidoId: norma.id, verPdf: false, descargarPdf: false }]
                                )).values());
                            }
                            sessionStorage.setItem("functional-id", nombreOperacion);
                            await window.tokenizerTransactionId();
                            escrituraEnviada = true;
                            const response = asignar
                                ? await window.apiPost("normativas", `/api/v1/administracion/usuarios/${encodeURIComponent(usuarioId)}/permisos/clasificacion`, { clasificacion })
                                : await window.apiPut("normativas", `/api/v1/administracion/usuarios/${encodeURIComponent(usuarioId)}/permisos/normas`, { permisos });
                            const status = validarRespuestaPermisos(response, "No fue posible actualizar los permisos por clasificación.");
                            escrituraExitosa = true;
                            const mensaje = response?.data?.message || (asignar ? "Permisos de visualización asignados correctamente." : "Permisos de visualización retirados correctamente.");
                            await registrar(status, mensaje);
                            resultadoModal = { paso: 2, tipo: "Aceptar", titulo: "Completado", contenido: mensaje, btnAceptar: "Cerrar" };
                        } catch (error) {
                            const detalleError = obtenerDetalleError(error);
                            await registrar(detalleError.statusCode, detalleError.message);
                            resultadoModal = { paso: 2, tipo: "Error", titulo: "Error", contenido: detalleError.message, btnAceptar: "Cerrar" };
                        }

                        try {
                            // Volver a consultar también ante errores: el lote puede haber quedado parcialmente guardado.
                            if (vigente() && (escrituraEnviada || !asignar)) {
                                await obtenerPermisosNormasUsuario({
                                    sinLoader: true,
                                    conservarEnError: true,
                                    cambiosPendientes: cambiosPendientes.filter((norma) => !escrituraExitosa ||
                                        normalizarBusquedaPermisos(norma.clasificacion).toUpperCase() !== clasificacion),
                                });
                            }
                        } catch (errorRecarga) {
                            clasificacionesDesactualizadas = true;
                            console.error("[GESTIÓN PERMISOS] No fue posible recargar los permisos:", errorRecarga);
                            resultadoModal = { ...resultadoModal, tipo: "Error", titulo: escrituraExitosa ? "Permisos actualizados" : "Error",
                                contenido: `${resultadoModal.contenido} No fue posible recargar la tabla. Vuelva a cargar la página para consultar el estado de los permisos.` };
                        } finally {
                            fase = "finalizado";
                            liberar();
                            window.ocultarLoaderPeticion?.();
                        }
                        if (vigente()) setTimeout(function () { if (vigente()) abrirModal(resultadoModal); }, 500);
                    },
                });
            } catch (error) {
                cancelar();
                console.error("[GESTIÓN PERMISOS] No fue posible abrir la confirmación:", error);
            }
        }, 0);
    }

    function confirmarPermisosGuardados() {
        normasGestion.forEach(function (norma) {
            norma.verPdfOriginal = norma.verPdf;
            norma.descargarOriginal = norma.descargar;
            norma.permisoActivo = norma.verPdf || norma.descargar;
        });

        renderizarNormas(obtenerFiltroBusquedaPermisos());
        actualizarResumenPermisos();
    }

    async function guardarPermisos(botonGuardar) {
        const datosUsuario = obtenerParametrosUsuario();

        const usuarioId = String(datosUsuario.idUsuario || "").trim();

        if (!usuarioId) {
            abrirModal({
                paso: 2,
                tipo: "Error",
                titulo: "Error",
                contenido: "No se encontró el identificador del usuario.",
                btnAceptar: "Cerrar",
            });
            return;
        }

        const permisosModificados = normasGestion
            .filter((norma) => {
                return (
                    norma.verPdf !== norma.verPdfOriginal ||
                    norma.descargar !== norma.descargarOriginal
                );
            })
            .map((norma) => {
                return {
                    contenidoId: norma.id,
                    verPdf: norma.verPdf,
                    descargarPdf: norma.descargar,
                };
            });

        if (!permisosModificados.length) {
            abrirModal({
                paso: 2,
                tipo: "Aceptar",
                titulo: "Sin cambios",
                contenido: "No hay permisos modificados para guardar.",
                btnAceptar: "Cerrar",
            });
            return;
        }

        setTimeout(() => {
            abrirModal({
                paso: 1,
                titulo: "Guardar permisos",
                contenido: `¿Deseas guardar los permisos de ${obtenerDatoUsuariosLog(
                    datosUsuario.nombre || datosUsuario.usuario
                )}?`,
                contenido1: `Se actualizarán ${permisosModificados.length} norma(s).`,
                btnAceptar: "Aceptar",
                btnCerrar: "Cancelar",
                onAceptar: async (ok) => {
                    if (!ok) {
                        return;
                    }

                    botonGuardar.disabled = true;
                    window.mostrarLoaderPeticion();

                    const detalleOperacion =
                        `Actualización de permisos de normas del usuario ${obtenerDatoUsuariosLog(
                            datosUsuario.nombre || datosUsuario.usuario
                        )}, usuarioId: ${usuarioId}, ` +
                        `normas modificadas: ${permisosModificados.length}`;

                    try {
                        sessionStorage.setItem(
                            "functional-id",
                            "ACTUALIZAR PERMISOS DE NORMAS"
                        );

                        await window.tokenizerTransactionId();

                        const response = await window.apiPut(
                            "normativas",
                            `/api/v1/administracion/usuarios/${encodeURIComponent(
                                usuarioId
                            )}/permisos/normas`,
                            {
                                permisos: permisosModificados,
                            }
                        );

                        if (!response?.ok) {
                            throw new Error(
                                typeof response?.data === "string"
                                    ? response.data
                                    : JSON.stringify(
                                        response?.data || {
                                            statusCode: response?.status || 500,
                                        }
                                    )
                            );
                        }

                        const statusCode =
                            Number(response?.data?.statusCode ?? response?.status ?? 200) ||
                            200;

                        const mensajeRespuesta =
                            response?.data?.message || "Permisos actualizados correctamente";

                        await registrarBitacoraGuardarPermisos(
                            statusCode,
                            JSON.stringify(mensajeRespuesta),
                            detalleOperacion,
                            datosUsuario
                        );

                        confirmarPermisosGuardados();
                        window.ocultarLoaderPeticion();

                        setTimeout(() => {
                            abrirModal({
                                paso: 2,
                                tipo: "Aceptar",
                                titulo: "Completado",
                                contenido: "Permisos actualizados correctamente",
                                btnAceptar: "Cerrar",
                            });
                        }, 500);
                    } catch (error) {
                        const detalleError = obtenerDetalleError(error);

                        try {
                            await registrarBitacoraGuardarPermisos(
                                detalleError.statusCode,
                                detalleError.message,
                                detalleOperacion,
                                datosUsuario
                            );
                        } catch (errorBitacora) {
                            console.error(
                                "[GESTIÓN PERMISOS] No fue posible registrar el error al guardar permisos:",
                                errorBitacora
                            );
                        }

                        window.ocultarLoaderPeticion();

                        setTimeout(() => {
                            abrirModal({
                                paso: 2,
                                tipo: "Error",
                                titulo: "Error",
                                contenido:
                                    detalleError.message || "No fue posible guardar los permisos",
                                btnAceptar: "Cerrar",
                            });
                        }, 500);
                    } finally {
                        botonGuardar.disabled = false;
                    }
                },
            });
        }, 500);
    }

    /*
      |--------------------------------------------------------------------------
      | CONSULTAR PERMISOS DE NORMAS
      |--------------------------------------------------------------------------
      */

    async function obtenerPermisosNormasUsuario(opciones = {}) {
        const datosUsuario = obtenerParametrosUsuario();

        const usuarioId = String(datosUsuario.idUsuario || "").trim();

        if (!opciones.sinLoader && typeof window.mostrarLoaderPeticion === "function") {
            window.mostrarLoaderPeticion();
        }

        try {
            if (!usuarioId) {
                throw new Error("No se encontró el identificador del usuario.");
            }

            sessionStorage.setItem(
                "functional-id",
                CONFIGURACION_PERMISOS_NORMAS.functionalId
            );

            if (typeof window.tokenizerTransactionId !== "function") {
                throw new Error("tokenizerTransactionId no está disponible");
            }

            if (typeof window.apiFetch !== "function") {
                throw new Error("apiFetch no está disponible");
            }

            await window.tokenizerTransactionId();

            const endpoint = `/api/v1/administracion/usuarios/${encodeURIComponent(
                usuarioId
            )}/permisos/normas`;

            console.log("[GESTIÓN PERMISOS] Ejecutando GET", endpoint);

            const response = await window.apiFetch("normativas", endpoint);

            if (response?.ok === false || Number(response?.data?.errorMessageDTO?.statusCode || response?.data?.statusCode) >= 400) {
                throw new Error(
                    typeof response?.data === "string"
                        ? response.data
                        : JSON.stringify(
                            response?.data || {
                                statusCode: response?.status || 500,
                            }
                        )
                );
            }

            const normas = obtenerDataResponse(response).map(normalizarNormaPermiso);

            establecerNormasGestion(normas);
            clasificacionesDesactualizadas = false;
            (opciones.cambiosPendientes || []).forEach(function (cambio) {
                const norma = normasGestion.find((item) => String(item.id) === String(cambio.id) &&
                    normalizarBusquedaPermisos(item.clasificacion) === normalizarBusquedaPermisos(cambio.clasificacion));
                if (norma) { norma.verPdf = cambio.verPdf; norma.descargar = cambio.descargar; }
            });
            crearGestionPermisos();
            configurarEventosGestionPermisos();

            await registrarBitacoraConsultaPermisos(
                usuarioId,
                response?.data?.statusCode ??
                response?.statusCode ??
                response?.status ??
                200,
                response?.data?.message || response?.message || "Consulta exitosa"
            );

            return normas;
        } catch (error) {
            const detalleError = obtenerDetalleError(error);

            if (!opciones.conservarEnError) {
                establecerNormasGestion([]);
                crearGestionPermisos();
                configurarEventosGestionPermisos();
            }

            try {
                await registrarBitacoraConsultaPermisos(
                    usuarioId || "Sin dato",
                    detalleError.statusCode,
                    detalleError.message
                );
            } catch (errorBitacora) {
                console.error(
                    "[GESTIÓN PERMISOS] No fue posible registrar el error en bitácora:",
                    errorBitacora
                );
            }

            console.error(
                "[GESTIÓN PERMISOS] Error al consultar los permisos:",
                error
            );

            if (opciones.conservarEnError) throw error;
            return [];
        } finally {
            if (!opciones.sinLoader && typeof window.ocultarLoaderPeticion === "function") {
                window.ocultarLoaderPeticion();
            }
        }
    }

    /*
      |--------------------------------------------------------------------------
      | INICIALIZAR
      |--------------------------------------------------------------------------
      */

    async function inicializarGestionPermisos() {
        await obtenerPermisosNormasUsuario();
    }

    /*
      |--------------------------------------------------------------------------
      | EJECUCIÓN INMEDIATA
      |--------------------------------------------------------------------------
      */

    await inicializarGestionPermisos();

    /*
      |--------------------------------------------------------------------------
      | NAVEGACIÓN SPA DE LIFERAY
      |--------------------------------------------------------------------------
      */

    if (!window.Liferay) {
        return;
    }

    if (window.gestionPermisosEventoNavigate) {
        Liferay.detach("endNavigate", window.gestionPermisosEventoNavigate);
    }

    window.gestionPermisosEventoNavigate = async function () {
        await inicializarGestionPermisos();
    };

    Liferay.on("endNavigate", window.gestionPermisosEventoNavigate);
})();
