import { MINUTOS_VENCIMIENTO, type Ejecucion } from "@/schemas/ingesta/ingesta";

/** Mensaje con que `ingesta_iniciar*` cierra una ejecución vencida (mismo texto que en SQL). */
export const MENSAJE_VENCIDA = "La lectura anterior no terminó (tiempo agotado).";

/**
 * Separa una ejecución 'en_curso' vencida (más de MINUTOS_VENCIMIENTO) de una vigente.
 * La vencida se presenta como error, así la barra deja volver a actualizar en lugar de
 * mostrar "Actualizando…" para siempre; el próximo `ingesta_iniciar*` la cierra en la base.
 */
export function separarVencida(
  enCurso: Ejecucion | null,
  ahoraMs: number,
): { enCurso: Ejecucion | null; vencida: Ejecucion | null } {
  if (enCurso === null) return { enCurso: null, vencida: null };
  const edadMs = ahoraMs - Date.parse(enCurso.iniciadaEn);
  if (edadMs <= MINUTOS_VENCIMIENTO * 60_000) return { enCurso, vencida: null };
  return {
    enCurso: null,
    vencida: { ...enCurso, estado: "error", paso: null, error: MENSAJE_VENCIDA },
  };
}
