// Solo servidor.

import { z } from "zod";

import { TIMEZONE } from "@/lib/format";
import { WmsError, type EndpointWms, type SesionWms } from "@/lib/wms/cliente";
import { WmsPaginaSchema, type WmsFilaCruda } from "@/schemas/wms/raw/pedidos";

export const FILAS_POR_PAGINA = 5000;
export const MAX_PAGINAS = 50;
export const PAGINAS_EN_PARALELO = 4;

/** Partes de fecha de `ahora` en la zona de Argentina (no la hora UTC del servidor). */
const fmtPartesAR = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** 'YYYY-MM-DD' de hoy en America/Argentina/Buenos_Aires menos `n` días. */
export function fechaHaceDias(n: number, ahora: Date = new Date()): string {
  const partes = fmtPartesAR.formatToParts(ahora);
  const valor = (tipo: Intl.DateTimeFormatPartTypes): number =>
    Number(partes.find((p) => p.type === tipo)?.value);
  // Aritmética de calendario en UTC puro (sin horario de verano de por medio).
  const f = new Date(Date.UTC(valor("year"), valor("month") - 1, valor("day") - n));
  return f.toISOString().slice(0, 10);
}

/**
 * Todas las filas de una grilla del WMS con "Pendientes" destildado y Fecha desde = `desde`.
 * Pide de a FILAS_POR_PAGINA: la primera página sola (informa el total) y el resto de a
 * PAGINAS_EN_PARALELO. Si llegan menos filas que `totalElements` → WMS_ERROR
 * (un resultado incompleto no se carga).
 */
export async function pedirTodo(
  sesion: SesionWms,
  endpoint: EndpointWms,
  desde: string,
  filtros: Record<string, string> = {},
): Promise<WmsFilaCruda[]> {
  const pedirPagina = async (pg: number) => {
    // Mismo orden de parámetros que la pantalla del WMS.
    const params = new URLSearchParams({
      _dc: String(Date.now()),
      pendientes_picking: "0",
      ...filtros,
      fecha_creacion_dd: desde,
      fecha_creacion_hh: "",
      page: String(pg),
      start: String((pg - 1) * FILAS_POR_PAGINA),
      limit: String(FILAS_POR_PAGINA),
    });
    const cuerpo = await sesion.getJson(endpoint, params);
    const parsed = WmsPaginaSchema.safeParse(cuerpo);
    if (!parsed.success) {
      throw new WmsError(
        "WMS_ERROR",
        `${endpoint} (página ${pg}) devolvió un formato inesperado: ${z.prettifyError(parsed.error)}`,
      );
    }
    return parsed.data;
  };

  const primera = await pedirPagina(1);
  const filas: WmsFilaCruda[] = [...primera.content];
  const total = primera.totalElements;

  if (primera.content.length > 0 && filas.length < total) {
    const ultima = Math.min(Math.ceil(total / FILAS_POR_PAGINA), MAX_PAGINAS);
    for (let pg = 2; pg <= ultima; pg += PAGINAS_EN_PARALELO) {
      const lote: number[] = [];
      for (let i = pg; i < pg + PAGINAS_EN_PARALELO && i <= ultima; i++) lote.push(i);
      const paginas = await Promise.all(lote.map(pedirPagina));
      for (const p of paginas) filas.push(...p.content);
    }
  }

  if (filas.length < total) {
    throw new WmsError(
      "WMS_ERROR",
      `${endpoint}: el WMS informó ${total} filas pero llegaron ${filas.length}.`,
    );
  }
  return filas;
}
