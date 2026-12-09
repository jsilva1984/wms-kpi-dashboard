import { leerRpcPaginada } from "@/lib/datos/rpc";
import {
  argsFiltrosEcom,
  leerFiltrosResumenEcom,
  responderError,
  responderValidado,
  rutaEcom,
} from "@/lib/ecom/http";
import { ResumenEcomCanalRowSchema } from "@/lib/ecom/mapear";
import {
  ResumenEcomCanalResponseSchema,
  type ResumenEcomCanalResponse,
} from "@/schemas/ecom/ecom";

/**
 * GET /api/ecom/resumen/canal?marca=<uuid>&desde&hasta&incluirTodos=1
 * Desglose por canal (MELI | INTRALOG) de una marca con los mismos filtros del Resumen (uni desc).
 * `conPermiso` ya validó que la marca esté permitida (`marcaIds = [marca]`).
 */
export const GET = rutaEcom(
  "ecom.resumen",
  "GET resumen/canal",
  async (req, { supabase, marcaIds }) => {
    const marca = req.nextUrl.searchParams.get("marca");
    if (!marca) {
      return responderError("DATOS_INVALIDOS", "Falta el parámetro `marca`.", 400);
    }
    // Defensa extra: `conPermiso` restringe marcaIds a la marca pedida.
    if (marcaIds.length !== 1 || marcaIds[0] !== marca) {
      return responderError("DATOS_INVALIDOS", "Marca inválida.", 400);
    }

    const leidos = leerFiltrosResumenEcom(req.nextUrl.searchParams);
    if (!leidos.ok) return leidos.respuesta;

    const canales = await leerRpcPaginada(
      supabase,
      "ecom_resumen_canal",
      { p_marca: marca, ...argsFiltrosEcom(leidos.filtros) },
      ResumenEcomCanalRowSchema,
    );

    const cuerpo: ResumenEcomCanalResponse = {
      marcaId: marca,
      canales: [...canales].sort((a, b) => b.uni - a.uni || a.canal.localeCompare(b.canal, "es")),
    };
    return responderValidado("GET resumen/canal", ResumenEcomCanalResponseSchema, cuerpo);
  },
);
