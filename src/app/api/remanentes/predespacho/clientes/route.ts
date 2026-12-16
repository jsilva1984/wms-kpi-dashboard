import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { responderValidadoEn } from "@/lib/datos/http";
import { puedeVerPre, responder, responderErrorPre } from "@/lib/predespacho/rutas";
import { buscarClientes } from "@/lib/predespacho/servidor";
import { ClientesWmsResponseSchema } from "@/schemas/predespacho/predespacho";

/** GET ?q=texto → clientes del WMS cuyo código o nombre contiene el texto (≥ 2 letras, hasta 20). */
export const GET = conSesion(async (req, { sesion }) => {
  await connection();
  if (!puedeVerPre(sesion)) return responder("SIN_PERMISO", "No tenés permiso para ver el Predespacho de Remanentes.", 403);
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  try {
    return responderValidadoEn("predespacho", "GET clientes", ClientesWmsResponseSchema, { clientes: await buscarClientes(q) });
  } catch (err) {
    return responderErrorPre("GET clientes", err);
  }
});
