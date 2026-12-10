import { sumarDias } from "@/lib/produccion/calcular";
import type { Permiso } from "@/schemas/auth/permisos";
import { DIAS_ACTUALIZACION } from "@/schemas/ingesta/ingesta";
import type { RangoProduccion } from "@/schemas/produccion/produccion";

/**
 * Regla de permiso de POST /api/ingesta/produccion (lógica pura).
 *  - Sin body (`null`): `produccion.actualizar`.
 *  - Rango dentro de la ventana de "Actualizar desde WMS" (hoy AR − (máx − 1) .. hoy, máx = 30):
 *    alcanza con `produccion.actualizar` O `produccion.importar`. La ventana (y no solo
 *    "termina hoy") admite los tramos de DIAS_MAX_POR_IMPORTACION en que la UI parte 14/30 días.
 *  - Cualquier otro rango: `produccion.importar`.
 */

/** Días máximos hacia atrás (incluido hoy) que cubre "Actualizar desde WMS". */
export const DIAS_MAX_ACTUALIZAR = Math.max(...DIAS_ACTUALIZACION);

/** El rango cae completo en hoy − (DIAS_MAX_ACTUALIZAR − 1) .. hoy. */
export function rangoDeActualizar(rango: RangoProduccion, hoy: string): boolean {
  const minimo = sumarDias(hoy, -(DIAS_MAX_ACTUALIZAR - 1));
  return rango.desde <= rango.hasta && rango.desde >= minimo && rango.hasta <= hoy;
}

/** Permisos que habilitan la llamada: alcanza con tener cualquiera de ellos. */
export function permisosProduccion(rango: RangoProduccion | null, hoy: string): readonly Permiso[] {
  if (rango === null) return ["produccion.actualizar"];
  return rangoDeActualizar(rango, hoy)
    ? ["produccion.actualizar", "produccion.importar"]
    : ["produccion.importar"];
}
