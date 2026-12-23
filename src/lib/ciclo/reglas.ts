import { HORAS_DEMORA, type EtapaCiclo, type HechosCiclo, type PedidoCiclo } from "@/schemas/ciclo/ciclo";

/** Reglas puras del Ciclo del pedido: etapa actual, demora y percentiles de tiempos. */

const MS_HORA = 3_600_000;

type Cantidades = Pick<
  HechosCiclo,
  "estadoWms" | "planificadas" | "pickeadas" | "separadas" | "pendientesOla" | "enPreDespacho" | "enGuia"
>;

/**
 * Etapa actual (una sola por pedido × tienda):
 *  - Si queda algo por pickear en una ola o por separar, manda eso, aunque una parte ya haya salido.
 *  - Con todo lo separado en guías → despachado; en guías + cajas con remito → pre_despacho.
 *  - OD_TERMINADO (cierre manual) no espera más nada: sigue en pre_despacho mientras tenga cajas con remito y
 *    sin guía; si algo salió en una guía → despachado; si no → cerrado_sin_guia.
 *  - Hay líneas de ola que el WMS deja abiertas con todo lo planificado ya pickeado: no cuentan como pendientes.
 * Lo pedido y nunca pickeado por falta de stock no frena la etapa.
 */
export function etapaDe(p: Cantidades): EtapaCiclo {
  if (p.estadoWms === "OD_TERMINADO") {
    if (p.enPreDespacho > 0) return "pre_despacho";
    return p.enGuia > 0 ? "despachado" : "cerrado_sin_guia";
  }
  const abierto = p.separadas < p.pickeadas || (p.pickeadas < p.planificadas && p.pendientesOla > 0);
  if (!abierto && p.enGuia > 0 && p.enGuia >= p.separadas) return "despachado";
  if (p.pickeadas > 0 || p.separadas > 0) {
    if (abierto) return "en_picking";
    return p.enPreDespacho > 0 && p.enGuia + p.enPreDespacho >= p.separadas ? "pre_despacho" : "separado";
  }
  return p.planificadas > 0 || p.estadoWms === "OD_PLANIFICADA" ? "planificado" : "ingresado";
}

/** Unidades separadas que todavía no están en una guía; 0 si aún no toca despachar o si se cerró sin guía. */
export function faltanDespachar(p: Pick<PedidoCiclo, "etapa" | "separadas" | "enGuia">): number {
  const toca = p.etapa === "separado" || p.etapa === "pre_despacho" || p.enGuia > 0;
  return toca && p.etapa !== "cerrado_sin_guia" ? Math.max(0, p.separadas - p.enGuia) : 0;
}

function horasEntre(desde: string | null, hasta: string | null): number | null {
  if (desde === null || hasta === null) return null;
  const ms = Date.parse(hasta) - Date.parse(desde);
  return Number.isFinite(ms) && ms >= 0 ? ms / MS_HORA : null;
}

export function aPedidoCiclo(h: HechosCiclo, ahora: Date): PedidoCiclo {
  const etapa = etapaDe(h);
  const cerrado = etapa === "despachado" || etapa === "cerrado_sin_guia";
  const horas =
    etapa === "despachado"
      ? horasEntre(h.ingresoEn, h.despachadoEn)
      : etapa === "cerrado_sin_guia"
        ? null
        : horasEntre(h.ingresoEn, ahora.toISOString());
  return { ...h, etapa, parcial: etapa !== "despachado" && h.enGuia > 0, horas, demorado: !cerrado && (horas ?? 0) > HORAS_DEMORA };
}

/** Percentil: primer valor cuyo acumulado alcanza p % (misma regla del Panel). null sin datos. */
export function percentil(valores: readonly number[], p: number): number | null {
  if (valores.length === 0) return null;
  const orden = [...valores].sort((a, b) => a - b);
  return orden[Math.max(0, Math.ceil((p / 100) * orden.length) - 1)] ?? null;
}

export type TramoTiempo = { p50: number | null; p90: number | null; casos: number };
export type TiemposCiclo = {
  ingresoAPlanificacion: TramoTiempo;
  planificacionASeparado: TramoTiempo;
  separadoADespacho: TramoTiempo;
  cicloTotal: TramoTiempo;
};

/** Horas por tramo. Los que dependen de separación o despacho solo cuentan pedidos que ya completaron esa etapa. */
export function tiemposDe(pedidos: readonly PedidoCiclo[]): TiemposCiclo {
  const tramo = (f: (p: PedidoCiclo) => number | null): TramoTiempo => {
    const v = pedidos.map(f).filter((x) => x !== null);
    return { p50: percentil(v, 50), p90: percentil(v, 90), casos: v.length };
  };
  const separado = (p: PedidoCiclo) => p.etapa === "separado" || p.etapa === "pre_despacho" || p.etapa === "despachado";
  return {
    ingresoAPlanificacion: tramo((p) => horasEntre(p.ingresoEn, p.planificadoEn)),
    planificacionASeparado: tramo((p) => (separado(p) ? horasEntre(p.planificadoEn, p.ultimaSeparacionEn) : null)),
    separadoADespacho: tramo((p) => (p.etapa === "despachado" ? horasEntre(p.ultimaSeparacionEn, p.despachadoEn) : null)),
    cicloTotal: tramo((p) => (p.etapa === "despachado" ? p.horas : null)),
  };
}

/** 5,4 → "5 h 24 min"; 50 → "2 d 2 h". null → "—". */
export function textoHoras(horas: number | null): string {
  if (horas === null) return "—";
  const min = Math.round(horas * 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 > 0 ? `${h} h ${min % 60} min` : `${h} h`;
  return h % 24 > 0 ? `${Math.floor(h / 24)} d ${h % 24} h` : `${Math.floor(h / 24)} d`;
}
