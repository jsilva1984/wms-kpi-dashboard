import { puede } from "@/lib/auth/permisos";
import { leerMercaderia, responderValidado, rutaNoecom } from "@/lib/noecom/http";
import { PorPedidoRowSchema } from "@/lib/noecom/mapear";
import { leerRpcPaginada } from "@/lib/noecom/rpc";
import { PorPedidosResponseSchema, type PorPedidosResponse } from "@/schemas/noecom/noecom";

/**
 * GET /api/noecom/por-pedidos[?marca][&mercaderia=producto|insumos] — una fila por
 * (pedido, grupo de mercadería), contables sin terminados.
 * `puedeExportar` = `noecom.exportar` en alguna marca consultada.
 */
export const GET = rutaNoecom(
  "noecom.por_pedidos",
  "GET por-pedidos",
  async (req, { sesion, supabase, marcaIds }) => {
    const merc = leerMercaderia(req.nextUrl.searchParams);
    if (!merc.ok) return merc.respuesta;

    const filas = await leerRpcPaginada(
      supabase,
      "noecom_por_pedidos",
      { p_marcas: marcaIds, p_mercaderia: merc.mercaderia },
      PorPedidoRowSchema,
    );
    const cuerpo: PorPedidosResponse = {
      filas,
      puedeExportar: marcaIds.some((id) => puede(sesion, "noecom.exportar", id)),
    };
    return responderValidado("GET por-pedidos", PorPedidosResponseSchema, cuerpo);
  },
);
