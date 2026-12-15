import type { DiaProduccion, TablaAvance, TarjetasAvance } from "@/schemas/avance/avance";

/**
 * Cálculo puro de Avance Plan (sin I/O; ver calcular.test.ts). Réplica del Panel Logístico
 * (/api/carga-inicial/avance y lib/diasHabiles.ts), con "hoy" en Argentina.
 * Fechas siempre como "YYYY-MM-DD" y parseadas en UTC (sin corrimientos de zona).
 */

function utc(fechaIso: string): Date {
  const [a, m, d] = fechaIso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}

/** Lunes a viernes que no es feriado. Fecha corrupta → no hábil. */
export function esDiaHabil(fechaIso: string, feriados: ReadonlySet<string>): boolean {
  if (feriados.has(fechaIso)) return false;
  const dia = utc(fechaIso).getUTCDay();
  if (Number.isNaN(dia)) return false;
  return dia !== 0 && dia !== 6;
}

/** Días del rango [desde, hasta] inclusive (vacío si hasta < desde). */
export function diasEntre(desde: string, hasta: string): string[] {
  const out: string[] = [];
  if (hasta < desde) return out;
  for (let t = utc(desde).getTime(), fin = utc(hasta).getTime(); t <= fin; t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

export function diasHabilesEntre(desde: string, hasta: string, feriados: ReadonlySet<string>): number {
  return diasEntre(desde, hasta).filter((d) => esDiaHabil(d, feriados)).length;
}

export type EntradaAvance = {
  fechaInicio: string;
  fechaFin: string;
  totalAProcesar: number;
  procesoInicial: number;
  /** Producción por fecha (YYYY-MM-DD → unidades). */
  produccion: ReadonlyMap<string, number>;
  feriados: ReadonlySet<string>;
  /** Hoy en Argentina (YYYY-MM-DD). */
  hoy: string;
};

export function calcularAvance(e: EntradaAvance): {
  tabla: TablaAvance;
  tarjetas: TarjetasAvance;
  produccionPorDia: DiaProduccion[];
} {
  const { fechaInicio: inicio, fechaFin: fin, feriados, hoy, produccion } = e;
  const paraProcesar = e.totalAProcesar - e.procesoInicial;
  const diasHabilesPlan = diasHabilesEntre(inicio, fin, feriados);
  const necesidadPorDia = diasHabilesPlan > 0 ? paraProcesar / diasHabilesPlan : 0;

  // Producción actual: promedio sobre los días hábiles YA transcurridos (si se promediara el rango
  // entero, los días futuros sin datos la diluirían).
  const hasta = hoy < fin ? hoy : fin;
  const habilesHasta = diasEntre(inicio, hasta).filter((d) => esDiaHabil(d, feriados));
  const sumaHabil = habilesHasta.reduce((s, d) => s + (produccion.get(d) ?? 0), 0);
  const produccionActual = habilesHasta.length > 0 ? sumaHabil / habilesHasta.length : 0;

  const diasHabilesTranscurridos = diasHabilesEntre(inicio, hoy, feriados);
  const avanceIdeal = diasHabilesTranscurridos * necesidadPorDia;
  // Avance real: todo lo producido desde el inicio, aun en días no hábiles.
  let avanceReal = 0;
  for (const [f, u] of produccion) if (f >= inicio && f <= hoy) avanceReal += u;

  return {
    tabla: {
      totalAProcesar: e.totalAProcesar,
      procesoInicial: e.procesoInicial,
      paraProcesar,
      diasHabilesPlan,
      necesidadPorDia,
      produccionActual,
      diferencia: necesidadPorDia - produccionActual,
    },
    tarjetas: {
      fechaInicio: inicio,
      fechaFin: fin,
      diasHabilesTranscurridos,
      avanceIdeal,
      avanceReal,
      pctAvance: e.totalAProcesar > 0 ? (avanceReal / e.totalAProcesar) * 100 : 0,
      unidadesPendientes: avanceIdeal - avanceReal,
    },
    produccionPorDia: diasEntre(inicio, hoy < fin ? hoy : fin).map((f) => ({
      fecha: f,
      unidades: produccion.get(f) ?? 0,
      habil: esDiaHabil(f, feriados),
    })),
  };
}

/** Pedidos de Cheeky que sigue Avance: CI_CHK_VER / CI_CHK_INV, con o sin sufijo. */
export const esNumeroCiChk = (numero: string): boolean => /^CI_CHK_(VER|INV)(?:_[A-Za-z0-9]+)*$/i.test(numero);
