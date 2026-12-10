import { leerMercaderia, responderValidado, rutaNoecom } from "@/lib/noecom/http";
import { SemanalRowSchema } from "@/lib/noecom/mapear";
import { leerRpcPaginada } from "@/lib/noecom/rpc";
import {
  DemandaSemanalResponseSchema,
  type DemandaSemanalResponse,
} from "@/schemas/noecom/noecom";

/**
 * GET /api/noecom/semanal[?marca][&mercaderia=producto|insumos] — demanda total por fecha
 * y marca, sin filtros (incluye terminados, excluye los 4 grupos). El cliente agrupa en semanas.
 */
export const GET = rutaNoecom("noecom.resumen", "GET semanal", async (req, { supabase, marcaIds }) => {
  const merc = leerMercaderia(req.nextUrl.searchParams);
  if (!merc.ok) return merc.respuesta;

  const filas = await leerRpcPaginada(
    supabase,
    "noecom_semanal",
    { p_marcas: marcaIds, p_mercaderia: merc.mercaderia },
    SemanalRowSchema,
  );

  const cuerpo: DemandaSemanalResponse = {
    // Las filas sin fecha no van al gráfico (la SQL ya las excluye; defensivo).
    filas: filas.flatMap((f) => (f.fecha === null ? [] : [{ ...f, fecha: f.fecha }])),
  };
  return responderValidado("GET semanal", DemandaSemanalResponseSchema, cuerpo);
});
