// Solo servidor: Pedidos en revisión (Planeamiento F2.1). Lectura de `planificar_grt_revision` (RLS: planificar_puede_ver
// o noecom.pendientes) y escritura solo por RPC (`planificar_revision_agregar` / `_quitar`, exigen noecom.planificar).

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { leerPaginado, llamarRpc } from "@/lib/maestros/supabase";
import { aPedidoEnRevision, ordenarRevision } from "@/lib/planificacion/revision";
import { MOTIVO_REVISION_DEFECTO, type AgregarRevisionBody, type PedidoEnRevision } from "@/schemas/planificacion/revision";

const TABLA = "planificar_grt_revision";

const FilaRevisionSchema = z.object({
  pedido: z.string(),
  motivo: z.string().nullable(),
  creado_por_email: z.string().nullable(),
  creado_en: z.string(),
});

/** Todos los pedidos en revisión, más nuevos primero. */
export async function listarRevision(supabase: SupabaseClient): Promise<PedidoEnRevision[]> {
  const filas = await leerPaginado(TABLA, FilaRevisionSchema, (d, h) =>
    supabase
      .from(TABLA)
      .select("pedido, motivo, creado_por_email, creado_en")
      .order("creado_en", { ascending: false })
      .order("pedido")
      .range(d, h),
  );
  return ordenarRevision(filas.map(aPedidoEnRevision));
}

const PedidoRowSchema = z.object({ pedido: z.string() });

/** Set de pedidos en revisión (para filtrar el árbol y validar el cierre de planes). */
export async function leerPedidosEnRevision(supabase: SupabaseClient): Promise<Set<string>> {
  const filas = await leerPaginado(TABLA, PedidoRowSchema, (d, h) =>
    supabase.from(TABLA).select("pedido").order("pedido").range(d, h),
  );
  return new Set(filas.map((f) => f.pedido));
}

/** Cantidad total de pedidos en revisión. Si la RLS no deja leer (o falla), 0: es un dato informativo. */
export async function contarPedidosEnRevision(supabase: SupabaseClient): Promise<number> {
  const { count, error } = await supabase.from(TABLA).select("pedido", { count: "exact", head: true });
  if (error) {
    console.warn(`[planificar] contar ${TABLA}: ${error.message}`);
    return 0;
  }
  return count ?? 0;
}

const CantidadSchema = z.coerce.number().int().min(0);

/** Upsert por pedido (si ya estaba, actualiza el motivo). Motivo vacío/ausente → MOTIVO_REVISION_DEFECTO. Devuelve cuántos se escribieron. */
export async function agregarRevision(supabase: SupabaseClient, body: AgregarRevisionBody): Promise<number> {
  const motivo = body.motivo?.trim() || MOTIVO_REVISION_DEFECTO;
  return CantidadSchema.parse(await llamarRpc(supabase, "planificar_revision_agregar", { p_pedidos: body.pedidos, p_motivo: motivo }));
}

/** Saca pedidos de revisión. Devuelve cuántos se borraron. */
export async function quitarRevision(supabase: SupabaseClient, pedidos: string[]): Promise<number> {
  return CantidadSchema.parse(await llamarRpc(supabase, "planificar_revision_quitar", { p_pedidos: [...new Set(pedidos)] }));
}
