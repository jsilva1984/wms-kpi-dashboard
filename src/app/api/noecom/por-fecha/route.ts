import { responderValidado, rutaNoecom } from "@/lib/noecom/http";
import { PorFechaRowSchema } from "@/lib/noecom/mapear";
import { leerRpcPaginada } from "@/lib/noecom/rpc";
import { PorFechaResponseSchema, type PorFechaResponse } from "@/schemas/noecom/noecom";

/**
 * GET /api/noecom/por-fecha[?marca] — contables sin terminados, agregadas por
 * (fecha, marca, canal, grupo, tipo). El cliente filtra y consolida por (fecha, marca).
 */
export const GET = rutaNoecom(
  "noecom.por_fecha",
  "GET por-fecha",
  async (_req, { supabase, marcaIds }) => {
    const filas = await leerRpcPaginada(
      supabase,
      "noecom_por_fecha",
      { p_marcas: marcaIds },
      PorFechaRowSchema,
    );
    const cuerpo: PorFechaResponse = { filas };
    return responderValidado("GET por-fecha", PorFechaResponseSchema, cuerpo);
  },
);
