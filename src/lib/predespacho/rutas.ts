// Solo servidor.

import { puede } from "@/lib/auth/permisos";
import { responder, responderErrorRpc } from "@/lib/carga-inicial/rutas";
import { ErrorPredespacho } from "@/lib/predespacho/servidor";
import { WmsError } from "@/lib/wms/cliente";
import type { Sesion } from "@/schemas/auth/permisos";
import { OrigenPredespachoSchema, type OrigenPredespacho } from "@/schemas/predespacho/predespacho";

export { responder };

const PERMISOS = {
  remanentes: { armar: "remanentes.predespacho", ejecutar: "remanentes.predespacho_ejecutar", nombre: "Remanentes" },
  despacho: { armar: "despacho.predespacho", ejecutar: "despacho.predespacho_ejecutar", nombre: "Pendiente de Despacho" },
} as const;

export const puedeEjecutarPre = (s: Sesion, o: OrigenPredespacho) => puede(s, PERMISOS[o].ejecutar);
export const puedeArmarPre = (s: Sesion, o: OrigenPredespacho) => puede(s, PERMISOS[o].armar);
export const puedeVerPre = (s: Sesion, o: OrigenPredespacho) => puedeArmarPre(s, o) || puedeEjecutarPre(s, o);
/** ¿Ve el predespacho de algún origen? (clientes, PDF). */
export const puedeVerAlgunPre = (s: Sesion) => puedeVerPre(s, "remanentes") || puedeVerPre(s, "despacho");

/** `?origen=` (por defecto remanentes, como antes) o null si es inválido. */
export function origenDe(valor: string | null): OrigenPredespacho | null {
  const r = OrigenPredespachoSchema.safeParse(valor ?? "remanentes");
  return r.success ? r.data : null;
}

export const sinPermisoPre = (o: OrigenPredespacho, accion: "ver" | "armar" | "ejecutar") =>
  responder(
    "SIN_PERMISO",
    accion === "ejecutar"
      ? `No tenés permiso para predespachar en el WMS (${PERMISOS[o].nombre}).`
      : accion === "armar"
        ? `No tenés permiso para armar planes de predespacho (${PERMISOS[o].nombre}).`
        : `No tenés permiso para ver el Predespacho de ${PERMISOS[o].nombre}.`,
    403,
  );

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
