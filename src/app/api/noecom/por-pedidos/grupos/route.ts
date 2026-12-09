import { leerPaginado } from "@/lib/maestros/supabase";
import { responderError, responderValidado, rutaNoecom } from "@/lib/noecom/http";
import { LineaGrupoPedidoRowSchema } from "@/lib/noecom/mapear";
import { PedidoGruposResponseSchema, type PedidoGruposResponse } from "@/schemas/noecom/noecom";

/**
 * GET /api/noecom/por-pedidos/grupos?pedido=<n>[&marca] — todas las líneas del pedido
 * en `grupo_pedidos` (SIN exclusiones de grupo ni estado), solo de marcas con permiso.
 * 400 si falta `pedido`; 404 si no hay filas visibles.
 */
export const GET = rutaNoecom(
  "noecom.por_pedidos",
  "GET por-pedidos/grupos",
  async (req, { supabase, marcaIds }) => {
    const pedido = (req.nextUrl.searchParams.get("pedido") ?? "").trim();
    if (!pedido) {
      return responderError("DATOS_INVALIDOS", "Falta el parámetro `pedido`.", 400);
    }

    const lineas = await leerPaginado("grupo_pedidos", LineaGrupoPedidoRowSchema, (d, h) =>
      supabase
        .from("grupo_pedidos")
        .select("pedido, marca_id, grupo, nombre_pedido, estado_pedido, uni, uni_pick, uni_sep")
        .eq("pedido", pedido)
        .in("marca_id", marcaIds)
        .order("grupo", { ascending: true, nullsFirst: false })
        .order("id")
        .range(d, h),
    );

    const primera = lineas[0];
    if (!primera) {
      return responderError("NO_ENCONTRADO", `No se encontró el pedido ${pedido}.`, 404);
    }

    // Un pedido pertenece a una sola marca; si hubiera más, se toma la de la primera línea.
    const marcaId = primera.marcaId;
    const cuerpo: PedidoGruposResponse = {
      pedido,
      marcaId,
      lineas: lineas
        .filter((l) => l.marcaId === marcaId)
        .map((l) => ({
          grupo: l.grupo,
          nombrePedido: l.nombrePedido,
          estadoPedido: l.estadoPedido,
          uni: l.uni,
          pick: l.pick,
          sep: l.sep,
        }))
        .sort((a, b) => a.grupo.localeCompare(b.grupo, "es")),
    };
    return responderValidado("GET por-pedidos/grupos", PedidoGruposResponseSchema, cuerpo);
  },
);
