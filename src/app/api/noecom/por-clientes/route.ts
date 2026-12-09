import { responderValidado, rutaNoecom } from "@/lib/noecom/http";
import { PorClienteRowSchema } from "@/lib/noecom/mapear";
import { leerRpcPaginada } from "@/lib/noecom/rpc";
import { PorClientesResponseSchema, type PorClientesResponse } from "@/schemas/noecom/noecom";

/**
 * GET /api/noecom/por-clientes[?marca] — una fila por (pedido, tienda, grupo de mercadería)
 * de grupo_tienda_pedidos, contables sin terminados. El cliente arma el árbol.
 */
export const GET = rutaNoecom(
  "noecom.por_clientes",
  "GET por-clientes",
  async (_req, { supabase, marcaIds }) => {
    const filas = await leerRpcPaginada(
      supabase,
      "noecom_por_clientes",
      { p_marcas: marcaIds },
      PorClienteRowSchema,
    );
    const cuerpo: PorClientesResponse = { filas };
    return responderValidado("GET por-clientes", PorClientesResponseSchema, cuerpo);
  },
);
