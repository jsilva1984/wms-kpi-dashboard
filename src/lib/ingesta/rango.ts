import { sumarDias } from "@/lib/produccion/calcular";
import { DIAS_INGESTA, type DiasActualizacion } from "@/schemas/ingesta/ingesta";

/**
 * Lógica pura del rango de "Actualizar desde WMS" (No Ecom / Ecom).
 *  - 30 días: lectura desde hoy AR − DIAS_INGESTA y reemplazo total del módulo (comportamiento anterior).
 *  - 7 / 14 días: lectura desde hoy AR − (dias − 1); coincide con el `rango_desde` que
 *    calcula la RPC `ingesta_iniciar_dias` (reemplazo parcial desde ese día).
 */

/** Días hacia atrás desde hoy AR para el `fecha_creacion_dd` del WMS. */
export function diasAtrasParaLectura(dias: DiasActualizacion): number {
  return dias === 30 ? DIAS_INGESTA : dias - 1;
}

/** 'YYYY-MM-DD' desde el que se leen los pedidos del WMS, dado `hoy` (AR, 'YYYY-MM-DD'). */
export function desdeParaDias(dias: DiasActualizacion, hoy: string): string {
  return sumarDias(hoy, -diasAtrasParaLectura(dias));
}

/** Texto del rango para los mensajes de progreso ("de la última semana"). */
export function etiquetaRango(dias: DiasActualizacion): string {
  switch (dias) {
    case 7:
      return "de la última semana";
    case 14:
      return "de los últimos 14 días";
    case 30:
      return "del último mes";
  }
}
