// Arma el archivo del traspaso (contrato: src/schemas/expedicion/traspaso.ts) con lo leído del Panel.
// Uso: node armar.mjs <carpeta con los .txt de cada consulta de lecturas.sql> <salida.json> <hora de la lectura ISO>
// Cada .txt es la respuesta tal cual del conector de Supabase. Se reconocen por su contenido, no por el nombre.
import fs from "node:fs";
import path from "node:path";

const [carpeta, salida, leidoEn] = process.argv.slice(2);
const DIAS_DISPONIBLES = 30;

/* ---------------- Lectura ---------------- */

function leer(archivo) {
  const texto = fs.readFileSync(archivo, "utf8");
  const sobre = JSON.parse(texto).result;
  const cuerpo = sobre.slice(sobre.indexOf("\n[") + 1, sobre.lastIndexOf("]\n") + 1);
  return JSON.parse(cuerpo)[0];
}
const P = {};
for (const f of fs.readdirSync(carpeta).filter((f) => f.endsWith(".txt"))) Object.assign(P, leer(path.join(carpeta, f)));
for (const k of ["interlocales", "etiquetas", "hojas", "items", "contador", "guias", "eventos", "escaneos", "faltantes", "otras", "leidos", "cajas"])
  if (P[k] === undefined) throw new Error(`Falta la consulta de ${k}`);

/* ---------------- Utilidades ---------------- */

const t = (v) => (v == null ? null : String(v).trim() || null);
const clave = (c) => String(c).trim().toUpperCase();
const hora = (epoch) => new Date(Number(epoch) * 1000).toISOString();
const uuid = (id) => `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`;
const agrupar = (filas, k) => {
  const m = new Map();
  for (const f of filas) {
    if (m.has(f[k])) m.get(f[k]).push(f);
    else m.set(f[k], [f]);
  }
  return m;
};
const notas = {};
const nota = (k) => void (notas[k] = (notas[k] ?? 0) + 1);

/* ---------------- Hojas ---------------- */

const hojas = P.hojas.map(([id, fecha, lc, ln, transporte, patente, chofer, estado, cp, ce, ie, ip, ae, ap]) => ({
  id, fecha, local_codigo: t(lc), local_nombre: t(ln), transporte: t(transporte), patente: t(patente), chofer: t(chofer), estado,
  creado_por: t(cp), creado_en: ce, impresa_en: ie, impresa_por: t(ip), anulada_en: ae, anulada_por: t(ap),
}));
const estadoHoja = new Map(hojas.map((h) => [h.id, h.estado]));

/* ---------------- Interlocales ---------------- */

const etiquetasDe = agrupar(P.etiquetas, 1);
const interlocales = P.interlocales.map((f) => {
  const [id, mov, rem, tipo, fecha, marca, oc, on, dc, dn, obs, bultos, estadoPanel, hoja, por, en, upd, numero, datos] = f;
  let estado = estadoPanel;
  if (estado === "en_hoja_de_ruta" && estadoHoja.get(hoja) === "impresa") {
    estado = "despachado";
    nota("en hoja impresa → despachado");
  }
  let etiquetas = (etiquetasDe.get(id) ?? []).sort((a, b) => a[2] - b[2]).map((e) => e[0].trim());
  if (etiquetas.length === 0 && t(numero)) {
    etiquetas = [t(numero)];
    nota("etiqueta tomada de numero_etiqueta");
  }
  return {
    panel_id: id, movimiento: t(mov), remito: t(rem), automatico: t(oc) === "33000" && tipo !== "control_calidad", tipo, fecha,
    marca: t(marca), origen_codigo: t(oc), origen_nombre: t(on), destino_codigo: t(dc), destino_nombre: t(dn), observaciones: t(obs),
    bultos, estado, creado_por: t(por), creado_en: en, actualizado_en: upd, datos_panel: datos, etiquetas,
  };
});

/* ---------------- Guías ---------------- */

const eventosDe = agrupar(P.eventos, 0);
const hojaDeGuia = new Map(P.items.filter((i) => i[1] !== "interlocal").map((i) => [i[2], i[0]]));
const limite = Date.parse(leidoEn) - DIAS_DISPONIBLES * 864e5;
const guias = P.guias.map(([cab, numero, tipo, cliente, transporte, estado, cajas, unidades, creada, insumos, producto, impresa, por]) => {
  // El Panel registra guía y remito por separado; acá es un evento por intento: el "ok" de la guía, y los errores de ambos.
  const eventos = (eventosDe.get(cab) ?? []).map(([, tipoEv, paso, resultado, mensaje, usuario, en]) => ({
    tipo: tipoEv, resultado, mensaje: resultado === "error" ? [paso, t(mensaje)].filter(Boolean).join(": ") : null, usuario: t(usuario), en,
  }));
  const veces = eventos.filter((e) => e.resultado === "ok").length;
  const nombre = t(cliente) ?? "SIN CLIENTE";
  const conBultos = insumos != null && producto != null;
  // Disponible para una hoja nueva solo si es de un local propio, reciente y no salió. El resto queda en el histórico;
  // las que siguen vigentes en el WMS las reactiva la primera lectura.
  const propia = ["PROPIO", "OOLL"].includes((t(tipo) ?? "").toUpperCase());
  const activa = hojaDeGuia.has(cab) || (propia && Date.parse(creada) >= limite && estado !== "DP_COT_OK");
  return {
    cab_id: cab, numero: Number(numero), tipo: (t(tipo) ?? "SIN TIPO").toUpperCase(), cliente: nombre,
    cliente_codigo: /^(\d+)(\s|$)/.exec(nombre)?.[1] ?? null, transporte: t(transporte), estado: t(estado) ?? "SIN ESTADO",
    cajas: Math.round(cajas ?? 0), unidades: Math.round(unidades ?? 0), creada_en: creada, activa,
    bultos_insumos: conBultos ? insumos : null, bultos_producto: conBultos ? producto : null,
    packing_cajas: conBultos || !activa ? Math.round(cajas ?? 0) : null,
    impresa_en: impresa, impresa_por: t(por), a_mano: impresa != null && veces === 0, veces: impresa == null ? 0 : Math.max(1, veces), eventos,
  };
});
const numeroDeGuia = new Map(guias.map((g) => [g.cab_id, String(g.numero)]));
const cabs = new Set(guias.map((g) => g.cab_id));

/* ---------------- Renglones de las hojas ---------------- */

const itemsDe = agrupar(P.items, 0);
const items = [...itemsDe.values()].flatMap((filas) =>
  filas.sort((a, b) => a[3] - b[3]).map(([hoja, tipo, ref], i) => ({
    hoja_id: hoja, orden: i + 1, interlocal: tipo === "interlocal" ? ref : null, cab_id: tipo === "interlocal" ? null : ref,
  }))
);
for (const i of items) if (i.cab_id !== null && !cabs.has(i.cab_id)) throw new Error(`Hoja ${i.hoja_id}: falta la guía ${i.cab_id}`);

/* ---------------- Controles ---------------- */

const interlocalPorId = new Map(interlocales.map((i) => [i.panel_id, i]));
const leidosDe = agrupar(P.leidos, 1);
const faltantesDe = agrupar(P.faltantes, 0);
const otrasDe = agrupar(P.otras, 1);
const interlocalPorEtiqueta = new Map(interlocales.flatMap((i) => i.etiquetas.map((e) => [clave(e), i.movimiento])));

const controles = P.escaneos.map(([id, hoja, usuario, iniciado, finalizado, esperados, escaneados, resultado]) => {
  /** Código → [tipo, referencia, código como está escrito], de los envíos de la hoja. */
  const enHoja = new Map();
  for (const [, tipo, ref] of itemsDe.get(hoja) ?? []) {
    if (tipo === "interlocal") {
      const l = interlocalPorId.get(ref);
      for (const e of l?.etiquetas ?? []) enHoja.set(clave(e), ["interlocal", l.movimiento, e]);
    } else for (const c of P.cajas[ref] ?? []) enHoja.set(clave(c), ["guia", numeroDeGuia.get(ref), c.trim()]);
  }
  const bultos = new Map();
  const lecturas = [];
  const agregar = (codigo, tipo, leido_en) => {
    const conocido = enHoja.get(clave(codigo));
    if (!conocido) nota("bulto sin referencia en la hoja");
    const [tp, referencia] = conocido ?? [
      tipo === "interlocal" ? "interlocal" : "guia",
      (tipo === "interlocal" && interlocalPorEtiqueta.get(clave(codigo))) || "sin dato",
    ];
    bultos.set(clave(codigo), { codigo: codigo.trim(), orden: bultos.size + 1, tipo: tp, referencia, leido_en });
  };
  for (const [ev, , codigo, tipo, en] of leidosDe.get(id) ?? []) {
    if (bultos.has(clave(codigo))) {
      nota("leído dos veces → repetido");
      lecturas.push({ id: uuid(ev), codigo: codigo.trim(), resultado: "repetido", leido_en: hora(en) });
    } else agregar(codigo, tipo, hora(en));
  }
  for (const [ev, , codigo, res, en] of otrasDe.get(id) ?? [])
    lecturas.push({ id: uuid(ev), codigo: codigo.trim(), resultado: res === "ok_duplicado" ? "repetido" : "ajeno", leido_en: hora(en) });

  const faltan = (faltantesDe.get(id) ?? []).filter(([, codigo]) => !bultos.has(clave(codigo)));
  if (resultado === "completo") {
    if (faltan.length > 0) nota("completo con faltantes anotados: se ignoran");
  } else if (resultado === null) {
    // Sin terminar: el Panel no guardó qué faltaba. Se deduce de la hoja.
    for (const [k, [tipo, , codigo]] of enHoja) if (!bultos.has(k)) agregar(codigo, tipo, null);
    if (bultos.size !== esperados) nota("sin terminar: esperados distintos a los del Panel");
  } else for (const [, codigo, tipo] of faltan) if (!bultos.has(clave(codigo))) agregar(codigo, tipo, null);
  if (resultado !== null && bultos.size !== esperados) nota("cerrado: esperados distintos a los del Panel");
  if (resultado !== null && [...bultos.values()].filter((b) => b.leido_en).length !== escaneados) nota("cerrado: escaneados distintos a los del Panel");
  if (bultos.size === 0) nota("control sin bultos");
  return {
    panel_id: id, hoja_id: hoja, iniciado_por: t(usuario), iniciado_en: iniciado, finalizado_en: finalizado, resultado,
    bultos: [...bultos.values()], lecturas: lecturas.filter((l) => l.codigo !== ""),
  };
});

/* ---------------- Salida ---------------- */

const suma = (filas, k) => filas.reduce((n, f) => n + f[k].length, 0);
const numeros = interlocales.filter((i) => i.automatico && /^\d{1,15}$/.test(i.movimiento)).map((i) => Number(i.movimiento));
const archivo = {
  version: 1,
  leidoEn,
  ultimoMovimiento: numeros.reduce((a, b) => Math.max(a, b), P.contador),
  cantidades: {
    interlocales: interlocales.length,
    pendientes: interlocales.filter((i) => i.estado === "pendiente").length,
    etiquetas: suma(interlocales, "etiquetas"),
    hojas: hojas.length,
    envios: items.length,
    guiasEnHoja: new Set(items.filter((i) => i.cab_id !== null && estadoHoja.get(i.hoja_id) !== "anulada").map((i) => i.cab_id)).size,
    controles: controles.length,
    bultos: suma(controles, "bultos"),
    lecturas: suma(controles, "lecturas"),
  },
  filas: { hojas, interlocales, guias, items, controles },
};
fs.writeFileSync(salida, JSON.stringify(archivo));
console.log({ ultimoMovimiento: archivo.ultimoMovimiento, ultimaHoja: Math.max(...hojas.map((h) => h.id)), guias: guias.length, ...archivo.cantidades });
console.log("Casos especiales:", notas);
console.log(`${(fs.statSync(salida).size / 1048576).toFixed(1)} MB`);
