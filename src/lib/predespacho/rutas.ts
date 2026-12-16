// Solo servidor.

import { puede } from "@/lib/auth/permisos";
import { responder, responderErrorRpc } from "@/lib/carga-inicial/rutas";
import { ErrorPredespacho } from "@/lib/predespacho/servidor";
import { WmsError } from "@/lib/wms/cliente";
import type { Sesion } from "@/schemas/auth/permisos";

export { responder };

export const puedeEjecutarPre = (s: Sesion) => puede(s, "remanentes.predespacho_ejecutar");
export const puedeVerPre = (s: Sesion) => puede(s, "remanentes.predespacho") || puedeEjecutarPre(s);

/** Errores propios, del WMS (502) y de las RPCs. */
export function responderErrorPre(contexto: string, err: unknown): Response {
  if (err instanceof ErrorPredespacho) {
    const status = err.codigo === "EN_CURSO" ? 409 : err.codigo === "NO_ENCONTRADO" ? 404 : 400;
    return responder(err.codigo, err.message, status);
  }
  if (err instanceof WmsError) {
    console.error(`[predespacho] ${contexto}: ${err.codigo} ${err.message}`);
    return responder(err.codigo, err.codigo === "FALTA_CONFIG_WMS" ? "Falta configurar el acceso al WMS en el servidor." : err.message, 502);
  }
  return responderErrorRpc(contexto, err);
}
