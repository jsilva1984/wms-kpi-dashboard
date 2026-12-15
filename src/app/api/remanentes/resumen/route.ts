import { connection } from "next/server";

import { puede } from "@/lib/auth/permisos";
import { conPermiso } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { LineasRemRpcSchema, resumenRemanentes } from "@/lib/remanentes/calcular";
import { responderErrorRpc, ultimaActualizacionRem } from "@/lib/remanentes/rutas";
import { ResumenRemResponseSchema } from "@/schemas/remanentes/remanentes";

export const maxDuration = 60;

/** GET /api/remanentes/resumen[?marca=] → `ResumenRemResponse` (permiso `remanentes.resumen`). */
export const GET = conPermiso("remanentes.resumen", async (_req, { sesion, supabase, marcaIds }) => {
  await connection();
  try {
    const [crudo, actualizadoEn] = await Promise.all([
      llamarRpc(supabase, "remanentes_lineas", { p_marcas: marcaIds }),
      ultimaActualizacionRem(supabase),
    ]);
    const rpc = LineasRemRpcSchema.parse(crudo);
    const filas = resumenRemanentes(rpc);
    const presentes = new Set(filas.map((f) => f.archivo));
    return responderValidadoEn("remanentes", "GET resumen", ResumenRemResponseSchema, {
      actualizadoEn,
      filas,
      ocultos: rpc.ocultos.filter((o) => presentes.has(o)),
      puedeEliminar: puede(sesion, "remanentes.eliminar"),
      puedeOcultar: puede(sesion, "remanentes.ocultar"),
    });
  } catch (err) {
    return responderErrorRpc("GET resumen remanentes", err);
  }
});
