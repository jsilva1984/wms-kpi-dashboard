import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import { responder, responderError, responderValidado, tiposOleadaVisibles } from "@/lib/planificacion/rutas";
import { leerStatusOleadas } from "@/lib/planificacion/statusOleadasServidor";
import { abrirSesionWms } from "@/lib/wms/cliente";
import { StatusOleadasQuerySchema, StatusOleadasResponseSchema } from "@/schemas/planificacion/statusOleadas";

export const maxDuration = 60;

/** GET ?desde=YYYY-MM-DD&hasta=YYYY-MM-DD — oleadas del WMS (inclusive, hasta MAX_DIAS_STATUS_OLEADAS días). Solo lectura. */
export const GET = conSesion(async (req, { sesion }) => {
  await connection();
  const tipos = tiposOleadaVisibles(sesion);
  if (tipos.length === 0) return responder("SIN_PERMISO", "No tenés permiso para ver Status de oleadas.", 403);
  const query = StatusOleadasQuerySchema.safeParse({
    desde: req.nextUrl.searchParams.get("desde") ?? undefined,
    hasta: req.nextUrl.searchParams.get("hasta") ?? undefined,
  });
  if (!query.success) return responder("INVALIDO", "Indicá desde y hasta con formato AAAA-MM-DD.", 400);
  try {
    const wms = await abrirSesionWms();
    const { oleadas, leidoEn } = await leerStatusOleadas(wms, query.data.desde, query.data.hasta, tipos);
    return responderValidado("GET status-oleadas", StatusOleadasResponseSchema, { oleadas, tipos, leidoEn });
  } catch (err) {
    return responderError("GET status-oleadas", err);
  }
});
