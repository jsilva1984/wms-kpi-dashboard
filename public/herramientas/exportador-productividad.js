/*
 * Exportador de productividad del WMS → Excel para "Productividad del CD · Importar Excel".
 *
 * Se usa como marcador (bookmarklet) en la pantalla del WMS "Indicadores > Productividad"
 * (panel `indicadoresv3`). Lee de la pantalla: fecha desde, fecha hasta, grupos y marcas. Consulta
 * `indicadores/find_by_productividad` (la misma que usa la pantalla) por semana, grupo y
 * marca, y descarga un .xlsx con una hoja por grupo ("Grupo A" = Ropa, "Grupo C" = Shoes,
 * "Grupo B" = Materiales) y las columnas usuario_nombre, fecha, marca, tipo_proceso, unidades.
 *
 * - Siempre exporta TODOS los procesos y usuarios (el importador reemplaza por marca + fecha
 *   + grupo: un archivo parcial borraría los otros procesos de esos días).
 * - Con "Marca (todas)" agrega la marca "__SIN_MARCA__" = total − Σ marcas (movimientos sin
 *   SKU), igual que la carga desde el WMS del tablero.
 * - Solo días cerrados: si "hasta" es hoy o posterior, se corta en ayer.
 * Usa la sesión del WMS ya abierta y la librería XLSX que la página del WMS ya carga.
 */
(async function exportadorProductividad() {
  "use strict";

  const VERSION = "1.1";
  // 6 a la vez: medido en el WMS, 6 consultas semanales en paralelo terminan en ~2,3× el tiempo de una
  // sola (2,5× más rendimiento que de a una). Semanas: una consulta de un mes tarda muchísimo más que 4 de una semana.
  const PARALELO = 6;
  const REINTENTOS = 3;
  const DIAS_POR_CONSULTA = 7;
  const LIMITE = 5000;
  const NOMBRE_GRUPO = { A: "Grupo A", B: "Grupo B", C: "Grupo C" };
  const ORDEN_GRUPOS = ["A", "C", "B"];
  const SIN_MARCA = "__SIN_MARCA__";

  if (window.__exportadorProductividad) {
    alert("El exportador ya está corriendo en esta pestaña.");
    return;
  }

  /* ---------------- Pantalla y filtros ---------------- */

  const Ext = window.Ext;
  if (!Ext || !Ext.ComponentQuery) {
    alert("Abrí el WMS y la pantalla Indicadores > Productividad antes de usar el exportador.");
    return;
  }
  if (!window.XLSX || !window.XLSX.utils) {
    alert("No se encontró la librería de Excel del WMS. Recargá la página del WMS y probá de nuevo.");
    return;
  }
  // Solo la pantalla Indicadores > Productividad (tiene filtros de grupo y marca).
  const pantalla = Ext.getCmp("indicadoresv3");
  if (!pantalla || !pantalla.isVisible(true)) {
    alert("Abrí la pantalla Indicadores > Productividad (la que tiene los filtros Grupo y Marca), dejala a la vista y volvé a tocar el marcador.");
    return;
  }
  const visible = (sel) => pantalla.down(sel);
  const campoDesde = visible("field[name=fechaDesde]");
  const campoHasta = visible("field[name=fechaHasta]");
  if (!campoDesde || !campoHasta) {
    alert("No encontré los campos de fecha en la pantalla Indicadores > Productividad.");
    return;
  }
  const dDesde = campoDesde.getValue();
  const dHasta = campoHasta.getValue();
  if (!(dDesde instanceof Date) || !(dHasta instanceof Date)) {
    alert("Completá Fecha desde y Fecha hasta en la pantalla.");
    return;
  }

  const pad = (n) => (n < 10 ? "0" + n : String(n));
  const iso = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const ddmm = (s) => s.slice(8, 10) + "/" + s.slice(5, 7) + "/" + s.slice(0, 4);
  const sumarDias = (s, n) => {
    const d = new Date(s + "T12:00:00");
    d.setDate(d.getDate() + n);
    return iso(d);
  };

  // Hoy en Argentina (los días se cierran a la medianoche AR).
  const hoyAr = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date());
  const ayer = sumarDias(hoyAr, -1);

  let desde = iso(dDesde);
  let hasta = iso(dHasta);
  const avisos = [];
  if (hasta > ayer) {
    hasta = ayer;
    avisos.push("Se cortó en ayer (" + ddmm(ayer) + "): solo se exportan días cerrados.");
  }
  if (desde > hasta) {
    alert("El rango no tiene días cerrados para exportar.");
    return;
  }

  const comboGrupos = visible("field[name=grupos]");
  let grupos = (comboGrupos && comboGrupos.getValue()) || [];
  if (!Array.isArray(grupos)) grupos = [grupos];
  grupos = ORDEN_GRUPOS.filter((g) => grupos.length === 0 || grupos.includes(g));

  const comboMarcas = visible("field[name=marcas]");
  let marcasElegidas = (comboMarcas && comboMarcas.getValue()) || [];
  if (!Array.isArray(marcasElegidas)) marcasElegidas = [marcasElegidas];
  marcasElegidas = marcasElegidas.map((m) => String(m).trim()).filter(Boolean);
  const todasLasMarcas = marcasElegidas.length === 0;

  const comboProceso = visible("field[name=value]");
  const comboUsuario = visible("field[name=usuarioId]");
  const proceso = comboProceso && comboProceso.getValue();
  if ((proceso && proceso !== "TODAS") || (comboUsuario && comboUsuario.getValue())) {
    avisos.push("Se ignoran los filtros de proceso y usuario: se exportan todos (el importador reemplaza por marca, fecha y grupo).");
  }

  /* ---------------- WMS ---------------- */

  const cabeceras = { "X-Requested-With": "XMLHttpRequest" };

  async function leerMarcas() {
    const datos = await pedirJson("/producto/distinct_marca");
    const unicas = new Set();
    for (const m of Array.isArray(datos) ? datos : []) {
      let v = "";
      if (typeof m === "string" || typeof m === "number") v = String(m);
      else if (m && typeof m === "object") v = String(Object.values(m).find((x) => typeof x === "string") || "");
      v = v.trim();
      if (v) unicas.add(v);
    }
    return [...unicas];
  }

  const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

  /** fetch + JSON con hasta REINTENTOS intentos (un corte aislado no tira abajo toda la exportación). */
  async function pedirJson(url) {
    for (let intento = 1; ; intento++) {
      try {
        const r = await fetch(url, { headers: cabeceras, credentials: "same-origin" });
        if (!r.ok) throw new Error("El WMS respondió HTTP " + r.status + ".");
        return await r.json();
      } catch (e) {
        if (intento >= REINTENTOS) throw e;
        await pausa(1500 * intento);
      }
    }
  }

  async function consultar(grupo, marca, d1, d2) {
    const p = new URLSearchParams({
      fechaDesde: d1, fechaHasta: d2, usuarioId: "", value: "TODAS",
      grupos: grupo, marcas: marca, page: "1", start: "0", limit: String(LIMITE),
    });
    let filas;
    try {
      filas = await pedirJson("/indicadores/find_by_productividad?" + p);
    } catch (e) {
      throw new Error((e && e.message ? e.message : String(e)) + " (" + (marca || "total") + ", grupo " + grupo + ", " + ddmm(d1) + "–" + ddmm(d2) + ", " + REINTENTOS + " intentos).");
    }
    if (!Array.isArray(filas)) throw new Error("El WMS devolvió un formato inesperado. ¿Se cerró la sesión?");
    if (filas.length >= LIMITE) {
      // Lectura posiblemente cortada: se parte el rango a la mitad.
      if (d1 === d2) throw new Error("Un solo día trae " + filas.length + " filas (límite " + LIMITE + "): no se puede exportar.");
      const dias = Math.round((new Date(d2 + "T12:00:00") - new Date(d1 + "T12:00:00")) / 864e5);
      const medio = sumarDias(d1, Math.floor(dias / 2));
      return (await consultar(grupo, marca, d1, medio)).concat(await consultar(grupo, marca, sumarDias(medio, 1), d2));
    }
    return filas;
  }

  const limpiar = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const nombreDe = (f) => limpiar(f.usuario_nombre) || limpiar(f.usuario_apellido) || "SIN USUARIO";
  const fechaDe = (f) => {
    const s = String(f.fecha == null ? "" : f.fecha);
    const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
    if (typeof f.fecha === "number") return iso(new Date(f.fecha));
    return "";
  };

  /* ---------------- Panel de avance ---------------- */

  const panel = document.createElement("div");
  panel.style.cssText =
    "position:fixed;top:16px;right:16px;z-index:999999;width:360px;padding:14px 16px;border-radius:10px;" +
    "background:#111827;color:#e5e7eb;font:13px/1.45 system-ui,Segoe UI,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);" +
    "border:1px solid #3b82f6";
  panel.innerHTML =
    '<div style="font-weight:700;font-size:14px;color:#60a5fa">Exportador de productividad <span style="color:#9ca3af;font-weight:400">v' + VERSION + "</span></div>" +
    '<div id="expP-rango" style="margin-top:4px;color:#d1d5db"></div>' +
    '<div style="margin-top:10px;height:8px;border-radius:4px;background:#1f2937;overflow:hidden"><div id="expP-barra" style="height:100%;width:0;background:#10b981;transition:width .15s ease-out"></div></div>' +
    '<div id="expP-texto" style="margin-top:8px;font-variant-numeric:tabular-nums">Preparando…</div>' +
    '<div id="expP-avisos" style="margin-top:6px;color:#f59e0b"></div>' +
    '<div style="margin-top:10px;text-align:right"><button id="expP-btn" style="background:#374151;color:#fff;border:0;border-radius:6px;padding:6px 12px;cursor:pointer">Cancelar</button></div>';
  document.body.appendChild(panel);
  const $ = (id) => panel.querySelector("#" + id);
  let cancelado = false;
  let terminado = false;
  const cerrar = () => {
    panel.remove();
    delete window.__exportadorProductividad;
  };
  $("expP-btn").onclick = () => {
    if (terminado) return cerrar();
    cancelado = true;
    $("expP-texto").textContent = "Cancelando… (termina las consultas en curso)";
  };
  window.__exportadorProductividad = true;
  $("expP-rango").textContent =
    ddmm(desde) + " al " + ddmm(hasta) + " · " + grupos.map((g) => NOMBRE_GRUPO[g]).join(", ") +
    " · " + (todasLasMarcas ? "todas las marcas" : marcasElegidas.join(", "));
  $("expP-avisos").innerHTML = avisos.map((a) => "• " + a).join("<br>");

  const minutos = (seg) => (seg < 60 ? "menos de un minuto" : "~" + Math.ceil(seg / 60) + " min");

  try {
    const marcas = todasLasMarcas ? await leerMarcas() : marcasElegidas;
    if (marcas.length === 0) throw new Error("El WMS no devolvió marcas.");

    // Semanas del rango.
    const tramos = [];
    for (let d = desde; d <= hasta; d = sumarDias(d, DIAS_POR_CONSULTA)) {
      const fin = sumarDias(d, DIAS_POR_CONSULTA - 1);
      tramos.push([d, fin < hasta ? fin : hasta]);
    }

    // Consultas: por tramo y grupo, el total (solo con todas las marcas) y cada marca.
    const consultas = [];
    for (const [d1, d2] of tramos) {
      for (const g of grupos) {
        if (todasLasMarcas) consultas.push({ g, marca: "", d1, d2 });
        for (const m of marcas) consultas.push({ g, marca: m, d1, d2 });
      }
    }

    const resultados = new Array(consultas.length);
    let siguiente = 0;
    let hechas = 0;
    const inicio = Date.now();
    const pintar = () => {
      const pct = Math.round((hechas / consultas.length) * 100);
      $("expP-barra").style.width = pct + "%";
      let txt = "Consulta " + hechas + " de " + consultas.length + " (" + pct + "%)";
      if (hechas >= PARALELO) {
        const seg = ((Date.now() - inicio) / hechas) * (consultas.length - hechas) / 1000;
        txt += " · faltan " + minutos(seg);
      }
      $("expP-texto").textContent = txt;
    };
    pintar();

    let errorConsulta = null;
    const trabajador = async () => {
      while (!cancelado && !errorConsulta && siguiente < consultas.length) {
        const i = siguiente++;
        const c = consultas[i];
        try {
          resultados[i] = await consultar(c.g, c.marca, c.d1, c.d2);
        } catch (e) {
          errorConsulta = e;
          return;
        }
        hechas++;
        pintar();
      }
    };
    await Promise.all(Array.from({ length: Math.min(PARALELO, consultas.length) }, trabajador));
    if (errorConsulta) throw errorConsulta;
    if (cancelado) {
      $("expP-texto").textContent = "Cancelado. No se descargó nada.";
      terminado = true;
      $("expP-btn").textContent = "Cerrar";
      return;
    }

    // Armado: por grupo, (fecha, usuario, proceso) → unidades por marca y total.
    const libro = window.XLSX.utils.book_new();
    let totalFilas = 0;
    for (const g of grupos) {
      const porMarca = new Map(); // marca → Map(clave → unidades)
      const total = new Map();
      const sumar = (mapa, f) => {
        const clave = fechaDe(f) + "\u0001" + nombreDe(f) + "\u0001" + limpiar(f.tipo_proceso).toUpperCase();
        mapa.set(clave, (mapa.get(clave) || 0) + Math.max(0, Math.round(Number(f.unidades) || 0)));
      };
      consultas.forEach((c, i) => {
        if (c.g !== g) return;
        if (c.marca === "") {
          for (const f of resultados[i]) sumar(total, f);
        } else {
          if (!porMarca.has(c.marca)) porMarca.set(c.marca, new Map());
          for (const f of resultados[i]) sumar(porMarca.get(c.marca), f);
        }
      });
      const filas = [["usuario_nombre", "fecha", "marca", "tipo_proceso", "unidades"]];
      const asignado = new Map();
      for (const [marca, mapa] of porMarca) {
        for (const [clave, u] of mapa) {
          if (u <= 0) continue;
          const [fecha, usuario, tipo] = clave.split("\u0001");
          if (!fecha || !tipo) continue;
          filas.push([usuario, fecha, marca, tipo, u]);
          asignado.set(clave, (asignado.get(clave) || 0) + u);
        }
      }
      if (todasLasMarcas) {
        for (const [clave, u] of total) {
          const resto = u - (asignado.get(clave) || 0);
          if (resto <= 0) continue;
          const [fecha, usuario, tipo] = clave.split("\u0001");
          if (!fecha || !tipo) continue;
          filas.push([usuario, fecha, SIN_MARCA, tipo, resto]);
        }
      }
      totalFilas += filas.length - 1;
      window.XLSX.utils.book_append_sheet(libro, window.XLSX.utils.aoa_to_sheet(filas), NOMBRE_GRUPO[g]);
    }

    const archivo = "productividad_" + desde + "_a_" + hasta + ".xlsx";
    window.XLSX.writeFile(libro, archivo);
    $("expP-barra").style.width = "100%";
    $("expP-texto").innerHTML =
      "Listo: <b>" + totalFilas.toLocaleString("es-AR") + "</b> filas en <b>" + archivo + "</b>.<br>" +
      "Subilo en Productividad del CD → Importar Excel.";
  } catch (err) {
    $("expP-barra").style.background = "#f43f5e";
    $("expP-texto").textContent = "Error: " + (err && err.message ? err.message : String(err)) + " No se descargó nada.";
  }
  terminado = true;
  $("expP-btn").textContent = "Cerrar";
})();
