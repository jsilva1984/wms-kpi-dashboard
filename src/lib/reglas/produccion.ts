/**
 * Reglas puras de Producción por Proceso (spec §8.2).
 * Portadas de `lib/productividadHelpers.ts` y `app/api/productividad/resumen/route.ts`.
 */

/**
 * Normaliza el tipo de proceso: INGRESO → null (se descarta);
 * DEVOLUCIONES y SEPARACION → REMANENTES; el resto en mayúsculas tal cual.
 */
export function mapearTipoProceso(tipo: string | null): string | null {
  const t = (tipo ?? "").trim().toUpperCase();
  if (t === "INGRESO") return null;
  if (t === "DEVOLUCIONES" || t === "SEPARACION") return "REMANENTES";
  return t;
}

/** Orden fijo de los procesos dentro de cada fecha. */
export const ORDEN_PROCESOS: readonly string[] = [
  "CARGA INICIAL",
  "GUARDADO",
  "REMANENTES",
  "PICKING ECOM",
  "FINISHING ECOM",
  "PICKING REPO",
  "FINISHING REPO",
];

/** Posición de un tipo (ya mapeado) en ORDEN_PROCESOS; los no listados van al final (100). */
export function rangoProceso(tipo: string): number {
  const i = ORDEN_PROCESOS.indexOf(tipo);
  return i === -1 ? 100 : i;
}
