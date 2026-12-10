import {
  argsFiltros,
  leerFiltrosResumen,
  leerMercaderia,
  responderError,
  responderValidado,
  rutaNoecom,
} from "@/lib/noecom/http";
import { ResumenCanalRowSchema } from "@/lib/noecom/mapear";
import { leerRpcPaginada } from "@/lib/noecom/rpc";
import { ResumenCanalResponseSchema, type ResumenCanalResponse } from "@/schemas/noecom/noecom";

/**
 * GET /api/noecom/resumen/canal?marca=<uuid>&desde&hasta&tipoPedido&canal*&incluirTerminados=1[&mercaderia=producto|insumos]
 * Desglose por canal de una marca con los mismos filtros del Resumen (uni desc).
 * `conPermiso` ya validó que la marca esté permitida (`marcaIds = [marca]`).
 */
export const GET = rutaNoecom(
  "noecom.resumen",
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

    const leidos = leerFiltrosResumen(req.nextUrl.searchParams);
    if (!leidos.ok) return leidos.respuesta;
    const merc = leerMercaderia(req.nextUrl.searchParams);
    if (!merc.ok) return merc.respuesta;

    const canales = await leerRpcPaginada(
      supabase,
      "noecom_resumen_canal",
      { p_marca: marca, ...argsFiltros(leidos.filtros), p_mercaderia: merc.mercaderia },
      ResumenCanalRowSchema,
    );

    const cuerpo: ResumenCanalResponse = {
      marcaId: marca,
      canales: [...canales].sort((a, b) => b.uni - a.uni || a.canal.localeCompare(b.canal, "es")),
    };
    return responderValidado("GET resumen/canal", ResumenCanalResponseSchema, cuerpo);
  },
);
