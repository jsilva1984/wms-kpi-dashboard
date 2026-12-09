import { leerRpcPaginada } from "@/lib/datos/rpc";
import { responderValidado, rutaEcom } from "@/lib/ecom/http";
import { PorFechaEcomRowSchema } from "@/lib/ecom/mapear";
import { PorFechaEcomResponseSchema, type PorFechaEcomResponse } from "@/schemas/ecom/ecom";

/**
 * GET /api/ecom/por-fecha[?marca] — contables (`esContableEcom`) agregadas por
 * (fecha, marca, canal). El cliente filtra y consolida por (fecha, marca) con `consolidarPorFecha`.
 */
export const GET = rutaEcom("ecom.por_fecha", "GET por-fecha", async (_req, { supabase, marcaIds }) => {
  const filas = await leerRpcPaginada(
    supabase,
    "ecom_por_fecha",
    { p_marcas: marcaIds },
    PorFechaEcomRowSchema,
  );
  const cuerpo: PorFechaEcomResponse = { filas };
  return responderValidado("GET por-fecha", PorFechaEcomResponseSchema, cuerpo);
});
