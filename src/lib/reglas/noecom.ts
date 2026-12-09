/**
 * Reglas de negocio puras de Status de Preparación No Ecom (spec §5).
 * Portadas 1:1 de `lib/resumenHelpers.ts` del Tablero Logístico (mismas regex de JS).
 * Sin IO: las tablas maestras llegan como Map/Set ya cargados.
 */

import type { TipoPedido } from "@/schemas/ingesta/ingesta";

/* ---------------- §5.1 Filas contables ---------------- */

/** Grupos de mercadería que no cuentan (vidriera, empaque, packaging, promoción). */
export const GRUPOS_EXCLUIDOS: readonly string[] = [
  "VIDRIERA",
  "MATERIALES EMPAQUE",
  "PACKAGING",
  "PROMOCION",
];

/** Estados que no cuentan salvo "Demanda Total = Sí" (pedidos cerrados). */
export const ESTADOS_EXCLUIDOS: readonly string[] = ["OD_TERMINADO"];

/** `grupo` vacío/null cuenta. */
export function esGrupoContable(grupo: string | null): boolean {
  if (!grupo) return true;
  return !GRUPOS_EXCLUIDOS.includes(grupo.trim().toUpperCase());
}

export function esEstadoContable(estado: string | null, incluirTerminados = false): boolean {
  if (incluirTerminados) return true;
  if (!estado) return true;
  return !ESTADOS_EXCLUIDOS.includes(estado.trim().toUpperCase());
}

export function esContable(
  fila: { grupo: string | null; estado_pedido: string | null },
  incluirTerminados = false,
): boolean {
  return esGrupoContable(fila.grupo) && esEstadoContable(fila.estado_pedido, incluirTerminados);
}

/* ---------------- §5.2 Marca ---------------- */

/** Marca = seller exacto (sin normalizar mayúsculas); vacío → "SIN SELLER". */
export function marcaDeSeller(seller: string | null): string {
  return (seller ?? "").trim() || "SIN SELLER";
}

/* ---------------- §5.3 REMA / STD ---------------- */

// "rema" como palabra suelta: "SREMAC MARIA" no cuenta.
const REGEX_PALABRA_REMA = /\brema\b/i;

export function tipoPedidoDeNombre(nombrePedido: string | null): TipoPedido {
  return REGEX_PALABRA_REMA.test(nombrePedido || "") ? "REMA" : "STD";
}

/** REMA si está en `pedidos_rema_manual` o si el nombre dice "rema". */
export function tipoPedido(
  pedido: string,
  nombrePedido: string | null,
  remaManual: ReadonlySet<string>,
): TipoPedido {
  if (remaManual.has(pedido)) return "REMA";
  return tipoPedidoDeNombre(nombrePedido);
}

/* ---------------- §5.6 Métricas ---------------- */

export type Metricas = { pendPick: number; pendSep: number; eficPick: number; eficSep: number };

/** Siempre sobre totales sumados (nunca promediar porcentajes). */
export function metricas(t: { uni: number; pick: number; sep: number }): Metricas {
  return {
    pendPick: t.uni - t.pick,
    pendSep: t.uni - t.sep,
    eficPick: t.uni > 0 ? (t.pick / t.uni) * 100 : 0,
    eficSep: t.uni > 0 ? (t.sep / t.uni) * 100 : 0,
  };
}

/* ---------------- §5.4 Tienda, cliente y canal ---------------- */

export type ClienteInfo = { nombre: string; canal: string };

export type TiendaCliente = { codigoTienda: string; nombre: string; canal: string };

/**
 * Prueba los códigos de tienda del pedido (en orden) hasta encontrar uno que exista en
 * `clientes`. Si ninguno existe: el primero (o "SIN TIENDA") con SIN CLIENTE / SIN CANAL.
 * (El original recibía `pedido` + mapa; acá se pasa directamente la lista del pedido.)
 */
export function resolverTiendaCliente(
  codigos: readonly string[],
  clientes: ReadonlyMap<string, ClienteInfo>,
): TiendaCliente {
  for (const codigo of codigos) {
    const info = clientes.get(codigo);
    if (info) return { codigoTienda: codigo, nombre: info.nombre, canal: info.canal };
  }
  return { codigoTienda: codigos[0] || "SIN TIENDA", nombre: "SIN CLIENTE", canal: "SIN CANAL" };
}

/* ---------------- §5.5 Grupo de clientes ---------------- */

// Día suelto en el nombre del pedido → grupos candidatos ese día.
// Franquicias: martes=1, miércoles=2, jueves=3, viernes=4.
const DIA_A_GRUPOS_CANDIDATOS: readonly { regex: RegExp; candidatos: readonly string[] }[] = [
  { regex: /\blun\b/i, candidatos: ["Lunes Propios"] },
  { regex: /\bmar\b/i, candidatos: ["Martes Propios", "Franquicias 1"] },
  { regex: /\bmi[eé]\b/i, candidatos: ["Miercoles Propios", "Franquicias 2"] },
  { regex: /\bjue\b/i, candidatos: ["Jueves Propios", "Franquicias 3"] },
  { regex: /\bvie\b/i, candidatos: ["Viernes Propios 1", "Franquicias 4"] },
];

const sinAcentos = (v: string): string =>
  v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Día de despacho de un grupo por su nombre: lunes..viernes → 1..5;
 * "Franquicias N" (N 1..4) → N+1. null si no se reconoce.
 */
export function diaDeGrupoCliente(grupo: string): number | null {
  const n = sinAcentos(grupo).trim();
  const dia = ["lunes", "martes", "miercoles", "jueves", "viernes"].findIndex((d) =>
    n.startsWith(d),
  );
  if (dia !== -1) return dia + 1;
  const franquicia = n.match(/^franquicias?\s*(\d)\b/);
  return franquicia && Number(franquicia[1]) >= 1 && Number(franquicia[1]) <= 4
    ? Number(franquicia[1]) + 1
    : null;
}

/**
 * Último recurso: el grupo cuyo día de despacho llega primero desde la fecha de creación
 * (fin de semana cuenta como lunes). Sin fecha o con empate → null.
 */
function resolverGrupoPorFechaCreacion(
  gruposDelCodigo: readonly string[],
  fechaCreacion: string | null,
): string | null {
  const m = (fechaCreacion || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const dow = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
  if (Number.isNaN(dow)) return null;
  const desde = dow === 0 || dow === 6 ? 1 : dow;
  let mejor: { grupo: string; distancia: number } | null = null;
  let empate = false;
  for (const grupo of gruposDelCodigo) {
    const dia = diaDeGrupoCliente(grupo);
    if (dia === null) continue;
    const distancia = (dia - desde + 7) % 7;
    if (!mejor || distancia < mejor.distancia) {
      mejor = { grupo, distancia };
      empate = false;
    } else if (distancia === mejor.distancia) {
      empate = true;
    }
  }
  return mejor && !empate ? mejor.grupo : null;
}

// Día de la semana (0 = domingo) → prefijo del grupo "Propios". Domingo despacha lunes.
const DIA_SEMANA_A_NOMBRE_PROPIOS: Readonly<Record<number, string>> = {
  0: "lunes",
  1: "lunes",
  2: "martes",
  3: "miercoles",
  4: "jueves",
  5: "viernes",
};

/**
 * Nombre sin día escrito: usa la fecha DD-MM del inicio del nombre (año de la fecha de
 * creación) para elegir el grupo "Propios" de ese día. Sábado → null.
 */
function resolverGrupoPropioPorFecha(
  nombrePedido: string | null,
  gruposDelCodigo: readonly string[],
  fechaCreacion: string | null,
): string | null {
  const m = (nombrePedido || "").match(/^\s*(\d{1,2})-(\d{1,2})\b/);
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  const anio = Number((fechaCreacion || "").slice(0, 4)) || new Date().getFullYear();
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  if (fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== dia) return null;

  const nombreDia = DIA_SEMANA_A_NOMBRE_PROPIOS[fecha.getUTCDay()];
  if (!nombreDia) return null;
  return (
    gruposDelCodigo.find((g) => {
      const n = sinAcentos(g);
      return n.includes("propios") && n.startsWith(nombreDia);
    }) || null
  );
}

/**
 * Un único grupo de clientes para el pedido aunque la tienda esté en varios grupos:
 *  - 0 o 1 grupo → ese (o null).
 *  - día suelto en el nombre → el grupo candidato de ese día; si ninguno, por fecha de creación.
 *  - sin día → por fecha DD-MM embebida (grupos Propios); si no, por fecha de creación.
 * null = sin determinar (la UI lo muestra como "Clientes").
 */
export function resolverGrupoClienteUnico(
  nombrePedido: string | null,
  gruposDelCodigo: readonly string[],
  fechaCreacion: string | null = null,
): string | null {
  if (gruposDelCodigo.length <= 1) return gruposDelCodigo[0] || null;
  const dia = DIA_A_GRUPOS_CANDIDATOS.find((d) => d.regex.test(nombrePedido || ""));
  if (dia) {
    return (
      gruposDelCodigo.find((g) => dia.candidatos.includes(g)) ||
      resolverGrupoPorFechaCreacion(gruposDelCodigo, fechaCreacion)
    );
  }
  return (
    resolverGrupoPropioPorFecha(nombrePedido, gruposDelCodigo, fechaCreacion) ??
    resolverGrupoPorFechaCreacion(gruposDelCodigo, fechaCreacion)
  );
}
