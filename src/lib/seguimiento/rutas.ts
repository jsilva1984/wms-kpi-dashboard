// Solo servidor.

import { WmsError } from "@/lib/wms/cliente";
import { responder, responderErrorRpc } from "@/lib/carga-inicial/rutas";
import { puede } from "@/lib/auth/permisos";
import type { Sesion } from "@/schemas/auth/permisos";

export { responder };

export const puedeVerSeg = (s: Sesion) =>
  puede(s, "remanentes.seguimiento") || puede(s, "remanentes.seguimiento_importar") || puede(s, "remanentes.seguimiento_eliminar");
export const puedeImportarSeg = (s: Sesion) => puede(s, "remanentes.seguimiento_importar");
export const puedeEliminarSeg = (s: Sesion) => puede(s, "remanentes.seguimiento_eliminar");
export const permisosDe = (s: Sesion) => ({ puedeImportar: puedeImportarSeg(s), puedeEliminar: puedeEliminarSeg(s) });

/** Errores del WMS → 502 con mensaje; el resto como las RPCs. */
export function responderErrorSeg(contexto: string, err: unknown): Response {
  if (err instanceof WmsError) {
    console.error(`[seguimiento] ${contexto}: ${err.codigo} ${err.message}`);
    return responder(err.codigo, err.codigo === "FALTA_CONFIG_WMS" ? "Falta configurar el acceso al WMS en el servidor." : err.message, 502);
  }
  if (err instanceof Error && err.message === "NO_ENCONTRADA") return responder("NO_ENCONTRADO", "La importación no existe.", 404);
  return responderErrorRpc(contexto, err);
}
