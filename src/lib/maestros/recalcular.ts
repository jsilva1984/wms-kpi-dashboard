// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { cargarMaestros } from "@/lib/maestros/cargar";
import { leerPaginado, llamarRpc } from "@/lib/maestros/supabase";
import { derivarGrupoTienda, derivarPedidos } from "@/lib/reglas/derivados";
import { RecalculoSchema, type Recalculo } from "@/schemas/maestros/maestros";
import {
  DerivadosGrupoTiendaSchema,
  DerivadosPedidoSchema,
} from "@/schemas/ingesta/ingesta";

/**
 * Recalcula las columnas derivadas de las tablas vigentes de No Ecom después de un cambio
 * de maestros, con las MISMAS funciones que usa la ingesta. Aplica vía la RPC
 * `derivados_aplicar(p_tabla, p_filas)` (exige admin) en lotes de 5.000, hasta 3 en paralelo.
 */

const FILAS_POR_LOTE = 5000;
const LOTES_EN_PARALELO = 3;

// id: uuid (texto); se acepta número por si la tabla usa identity.
const Id = z.union([z.string(), z.number()]);

const GrupoPedidoRowSchema = z.object({
  id: Id,
  pedido: z.string(),
  nombre_pedido: z.string().nullable(),
  fecha_creacion: z.string().nullable(),
});

const TiendaDestinoRowSchema = z.object({
  pedido: z.string(),
  tiendas_destino: z.string().nullable(),
});

const GrupoTiendaRowSchema = GrupoPedidoRowSchema.extend({ tienda: z.string().nullable() });

const ConteoRpcSchema = z.number().int().nonnegative();

/** Aplica `filas` ({id, ...derivados}) a `tabla` en lotes; devuelve filas actualizadas. */
async function aplicar(
  supabase: SupabaseClient,
  tabla: "grupo_pedidos" | "grupo_tienda_pedidos",
  filas: readonly object[],
): Promise<number> {
  const lotes: object[][] = [];
  for (let i = 0; i < filas.length; i += FILAS_POR_LOTE) lotes.push(filas.slice(i, i + FILAS_POR_LOTE));

  let siguiente = 0;
  let total = 0;
  const trabajador = async () => {
    while (siguiente < lotes.length) {
      const lote = lotes[siguiente++];
      const n = await llamarRpc(supabase, "derivados_aplicar", { p_tabla: tabla, p_filas: lote });
      total += ConteoRpcSchema.parse(n);
    }
  };
  await Promise.all(Array.from({ length: Math.min(LOTES_EN_PARALELO, lotes.length) }, trabajador));
  return total;
}

export async function recalcularDerivadosNoEcom(supabase: SupabaseClient): Promise<Recalculo> {
  const inicio = Date.now();

  const [grupos, tiendas, grupoTienda] = await Promise.all([
    leerPaginado("grupo_pedidos", GrupoPedidoRowSchema, (d, h) =>
      supabase
        .from("grupo_pedidos")
        .select("id, pedido, nombre_pedido, fecha_creacion")
        .order("id")
        .range(d, h),
    ),
    leerPaginado("tiendas_destino", TiendaDestinoRowSchema, (d, h) =>
      supabase
        .from("tiendas_destino")
        .select("pedido, tiendas_destino")
        .order("id")
        .range(d, h),
    ),
    leerPaginado("grupo_tienda_pedidos", GrupoTiendaRowSchema, (d, h) =>
      supabase
        .from("grupo_tienda_pedidos")
        .select("id, pedido, tienda, nombre_pedido, fecha_creacion")
        .order("id")
        .range(d, h),
    ),
  ]);

  if (grupos.length === 0 && grupoTienda.length === 0) {
    return RecalculoSchema.parse({
      filas: { grupo_pedidos: 0, grupo_tienda_pedidos: 0 },
      duracionMs: Date.now() - inicio,
    });
  }

  const m = await cargarMaestros(supabase);

  // grupo_pedidos: derivados por pedido, repetidos en cada línea.
  const porPedido = derivarPedidos(grupos, tiendas, m);
  const filasGrupos = grupos.map((g) => {
    const d = porPedido.get(g.pedido);
    if (!d) throw new Error(`Sin derivados para el pedido ${g.pedido}.`);
    return { id: g.id, ...DerivadosPedidoSchema.parse(d) };
  });

  // grupo_tienda_pedidos: mismo orden que la entrada.
  const derivadosGt = derivarGrupoTienda(grupoTienda, m);
  const filasGt = grupoTienda.map((f, i) => ({
    id: f.id,
    ...DerivadosGrupoTiendaSchema.parse(derivadosGt[i]),
  }));

  // Una tabla después de la otra: nunca más de LOTES_EN_PARALELO llamadas a la vez.
  const nGrupos = await aplicar(supabase, "grupo_pedidos", filasGrupos);
  const nGt = await aplicar(supabase, "grupo_tienda_pedidos", filasGt);

  return RecalculoSchema.parse({
    filas: { grupo_pedidos: nGrupos, grupo_tienda_pedidos: nGt },
    duracionMs: Date.now() - inicio,
  });
}
