import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { leerPropuesta } from "@/lib/planificacion/olasEcomServidor";
import { puedeVerOlasEcom, responder, responderError, responderValidado, sinPermisoOlasEcom } from "@/lib/planificacion/rutas";
import { FiltroOlasEcomSchema, PropuestaOlasEcomResponseSchema } from "@/schemas/planificacion/olasEcom";

// Lee del WMS todos los pedidos Ecom pendientes del courier (30 días) en vivo.
export const maxDuration = 60;

/** GET ?courier=&sameday=0|1&tipo=&unidades=&incluirSu=0|1&incompleta=0|1 — propuesta de olas (solo lecturas del WMS). */
export const GET = conSesion(async (req, { sesion }) => {
  await connection();
  if (!puedeVerOlasEcom(sesion)) return sinPermisoOlasEcom("ver");
  // Un parámetro vacío (`unidades=`) es "sin dato", no 0.
  const query = Object.fromEntries([...req.nextUrl.searchParams.entries()].filter(([, v]) => v.trim() !== ""));
  const filtro = FiltroOlasEcomSchema.safeParse(query);
  if (!filtro.success) return responder("INVALIDO", filtro.error.issues[0]?.message ?? "Filtro inválido.", 400);
  try {
    return responderValidado("GET olas-ecom", PropuestaOlasEcomResponseSchema, await leerPropuesta(filtro.data));
  } catch (err) {
    return responderError("GET olas-ecom", err);
  }
});
