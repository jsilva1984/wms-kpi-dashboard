import { responderError, responderValidadoEn, rutaDatos } from "@/lib/datos/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { DetalleCicloSchema, TrackingCicloSchema, type DetalleCiclo } from "@/schemas/ciclo/ciclo";

/** GET /api/ciclo/detalle?tracking=REP-… → `DetalleCiclo` (la RPC valida el permiso sobre la marca del pedido). */
export const GET = rutaDatos("ciclo", "ciclo.ver", "GET detalle", async (req, { supabase }) => {
  const tracking = TrackingCicloSchema.safeParse(req.nextUrl.searchParams.get("tracking"));
  if (!tracking.success) return responderError("DATOS_INVALIDOS", "Pedido inválido.", 400);
  const crudo = await llamarRpc(supabase, "ciclo_detalle", { p_tracking: tracking.data });
  if (crudo === null) return responderError("NO_ENCONTRADO", "Ese pedido no está en la última lectura.", 404);
  return responderValidadoEn("ciclo", "GET detalle", DetalleCicloSchema, crudo as DetalleCiclo);
});
