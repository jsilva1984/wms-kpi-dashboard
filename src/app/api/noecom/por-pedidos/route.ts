import { puede } from "@/lib/auth/permisos";
import { responderValidado, rutaNoecom } from "@/lib/noecom/http";
import { PorPedidoRowSchema } from "@/lib/noecom/mapear";
import { leerRpcPaginada } from "@/lib/noecom/rpc";
import { PorPedidosResponseSchema, type PorPedidosResponse } from "@/schemas/noecom/noecom";

/**
 * GET /api/noecom/por-pedidos[?marca] — una fila por (pedido, grupo de mercadería),
 * contables sin terminados. `puedeExportar` = `noecom.exportar` en alguna marca consultada.
 */
export const GET = rutaNoecom(
  "noecom.por_pedidos",
  "GET por-pedidos",
  async (_req, { sesion, supabase, marcaIds }) => {
    const filas = await leerRpcPaginada(
      supabase,
      "noecom_por_pedidos",
      { p_marcas: marcaIds },
      PorPedidoRowSchema,
    );
    const cuerpo: PorPedidosResponse = {
      filas,
      puedeExportar: marcaIds.some((id) => puede(sesion, "noecom.exportar", id)),
    };
    return responderValidado("GET por-pedidos", PorPedidosResponseSchema, cuerpo);
  },
);
