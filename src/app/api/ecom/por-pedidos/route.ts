import { puede } from "@/lib/auth/permisos";
import { leerRpcPaginada } from "@/lib/datos/rpc";
import { responderValidado, rutaEcom } from "@/lib/ecom/http";
import { PorPedidoEcomRowSchema } from "@/lib/ecom/mapear";
import { PorPedidosEcomResponseSchema, type PorPedidosEcomResponse } from "@/schemas/ecom/ecom";

/**
 * GET /api/ecom/por-pedidos[?marca] — una fila por pedido contable (`esContableEcom`).
 * `puedeExportar` = `ecom.exportar` en alguna marca consultada.
 */
export const GET = rutaEcom(
  "ecom.por_pedidos",
  "GET por-pedidos",
  async (_req, { sesion, supabase, marcaIds }) => {
    const filas = await leerRpcPaginada(
      supabase,
      "ecom_por_pedidos",
      { p_marcas: marcaIds },
      PorPedidoEcomRowSchema,
    );
    const cuerpo: PorPedidosEcomResponse = {
      filas,
      puedeExportar: marcaIds.some((id) => puede(sesion, "ecom.exportar", id)),
    };
    return responderValidado("GET por-pedidos", PorPedidosEcomResponseSchema, cuerpo);
  },
);
