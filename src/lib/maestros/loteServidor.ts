// Solo servidor: lecturas de apoyo de los maestros en lote. Los filtros `.in()` van por tandas de TANDA_IN (largo de URL).

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { enTandas } from "@/lib/maestros/lote";
import { ErrorSupabase, leerPaginado, NombreEmbebidoSchema } from "@/lib/maestros/supabase";

const PedidoRowSchema = z.object({ pedido: z.string() });

/** Pedidos de `pedidos` que ya están en `pedidos_rema_manual` (pk: a lo sumo una fila por pedido). */
export async function pedidosYaRema(supabase: SupabaseClient, pedidos: readonly string[]): Promise<Set<string>> {
  const salida = new Set<string>();
  for (const tanda of enTandas(pedidos)) {
    const { data, error } = await supabase.from("pedidos_rema_manual").select("pedido").in("pedido", tanda);
    if (error) throw new ErrorSupabase("leer pedidos_rema_manual", error);
    for (const f of z.array(PedidoRowSchema).parse(data ?? [])) salida.add(f.pedido);
  }
  return salida;
}

/** Pedidos de `pedidos` que existen en `grupo_pedidos` (varias filas por pedido: se pagina y se deduplica). */
export async function pedidosExistentes(supabase: SupabaseClient, pedidos: readonly string[]): Promise<Set<string>> {
  const salida = new Set<string>();
  for (const tanda of enTandas(pedidos)) {
    const filas = await leerPaginado("grupo_pedidos", PedidoRowSchema, (d, h) =>
      supabase.from("grupo_pedidos").select("pedido").in("pedido", tanda).order("pedido").order("grupo").range(d, h),
    );
    for (const f of filas) salida.add(f.pedido);
  }
  return salida;
}

const AsignacionRowSchema = z.object({
  pedido: z.string(),
  grupo_id: z.uuid(),
  grupos_clientes: NombreEmbebidoSchema,
});

/** Asignación manual actual (pedido → grupo_id) de `pedidos` y el nombre de cada grupo involucrado. */
export async function asignacionesActuales(
  supabase: SupabaseClient,
  pedidos: readonly string[],
): Promise<{ asignacion: Map<string, string>; nombres: Map<string, string> }> {
  const asignacion = new Map<string, string>();
  const nombres = new Map<string, string>();
  for (const tanda of enTandas(pedidos)) {
    const { data, error } = await supabase
      .from("pedidos_grupo_cliente")
      .select("pedido, grupo_id, grupos_clientes(nombre)")
      .in("pedido", tanda);
    if (error) throw new ErrorSupabase("leer pedidos_grupo_cliente", error);
    for (const f of z.array(AsignacionRowSchema).parse(data ?? [])) {
      asignacion.set(f.pedido, f.grupo_id);
      if (f.grupos_clientes) nombres.set(f.grupo_id, f.grupos_clientes);
    }
  }
  return { asignacion, nombres };
}

const GrupoRowSchema = z.object({ id: z.uuid(), nombre: z.string() });

/** Grupo de clientes por id, o null si no existe. */
export async function leerGrupo(supabase: SupabaseClient, grupoId: string): Promise<{ id: string; nombre: string } | null> {
  const { data, error } = await supabase.from("grupos_clientes").select("id, nombre").eq("id", grupoId).maybeSingle();
  if (error) throw new ErrorSupabase("leer grupos_clientes", error);
  return data ? GrupoRowSchema.parse(data) : null;
}
