import { responderValidado, rutaNoecom } from "@/lib/noecom/http";
import { SemanalRowSchema } from "@/lib/noecom/mapear";
import { leerRpcPaginada } from "@/lib/noecom/rpc";
import {
  DemandaSemanalResponseSchema,
  type DemandaSemanalResponse,
} from "@/schemas/noecom/noecom";

/**
 * GET /api/noecom/semanal[?marca] — demanda total por fecha y marca, sin filtros
 * (incluye terminados, excluye los 4 grupos). El cliente agrupa en semanas.
 */
export const GET = rutaNoecom("noecom.resumen", "GET semanal", async (_req, { supabase, marcaIds }) => {
  const filas = await leerRpcPaginada(
    supabase,
    "noecom_semanal",
    { p_marcas: marcaIds },
    SemanalRowSchema,
  );

  const cuerpo: DemandaSemanalResponse = {
    // Las filas sin fecha no van al gráfico (la SQL ya las excluye; defensivo).
    filas: filas.flatMap((f) => (f.fecha === null ? [] : [{ ...f, fecha: f.fecha }])),
  };
  return responderValidado("GET semanal", DemandaSemanalResponseSchema, cuerpo);
});
