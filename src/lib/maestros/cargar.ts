// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { leerPaginado, NombreEmbebidoSchema } from "@/lib/maestros/supabase";
import { aplicarTemporal } from "@/lib/maestros/temporales";
import { leerTemporalVigente } from "@/lib/maestros/temporalesServidor";
import type { Maestros } from "@/lib/reglas/derivados";
import { hoyArgentina } from "@/lib/reglas/ecom";
import type { ClienteInfo } from "@/lib/reglas/noecom";

/**
 * Carga los maestros compartidos de No Ecom (clientes, grupos de clientes, REMA manual y
 * asignaciones manuales) con el cliente Supabase recibido (RLS aplica). Lectura completa,
 * paginada de a 1.000. Cualquier error se propaga: nunca se devuelven maestros parciales.
 *
 * Si hay un grupo TEMPORAL vigente (activo y `hasta` null o >= hoy en Argentina), cada código del
 * temporal queda con el grupo del temporal en lugar de su(s) grupo(s) base (`aplicarTemporal`).
 * Las asignaciones manuales pedido → grupo siguen ganando (se resuelven en las reglas).
 */

const ClienteRowSchema = z.object({
  codigo: z.string().nullable(),
  nombre: z.string().nullable(),
  canal: z.string().nullable(),
});

const MiembroRowSchema = z.object({
  codigo_cliente: z.string(),
  grupos_clientes: NombreEmbebidoSchema,
});

const RemaRowSchema = z.object({ pedido: z.string() });

const AsignacionRowSchema = z.object({
  pedido: z.string(),
  grupos_clientes: NombreEmbebidoSchema,
});

export async function cargarMaestros(
  supabase: SupabaseClient,
  hoy: string = hoyArgentina(),
  /** false = solo grupos base (el Ciclo aplica el temporal según la fecha de cada pedido). */
  conTemporal = true,
): Promise<Maestros> {
  const [clientesRows, miembrosRows, remaRows, asignacionesRows, temporal] = await Promise.all([
    leerPaginado("clientes", ClienteRowSchema, (d, h) =>
      supabase.from("clientes").select("codigo, nombre, canal").order("codigo").range(d, h),
    ),
    leerPaginado("grupos_clientes_miembros", MiembroRowSchema, (d, h) =>
      supabase
        .from("grupos_clientes_miembros")
        .select("codigo_cliente, grupos_clientes(nombre)")
        .order("codigo_cliente")
        .order("grupo_id")
        .range(d, h),
    ),
    leerPaginado("pedidos_rema_manual", RemaRowSchema, (d, h) =>
      supabase.from("pedidos_rema_manual").select("pedido").order("pedido").range(d, h),
    ),
    leerPaginado("pedidos_grupo_cliente", AsignacionRowSchema, (d, h) =>
      supabase
        .from("pedidos_grupo_cliente")
        .select("pedido, grupos_clientes(nombre)")
        .order("pedido")
        .range(d, h),
    ),
    // Temporal VIGENTE (activo y no vencido en AR): sus códigos reemplazan el grupo base.
    conTemporal ? leerTemporalVigente(supabase, hoy) : null,
  ]);

  const clientes = new Map<string, ClienteInfo>();
  for (const r of clientesRows) {
    if (!r.codigo) continue;
    clientes.set(r.codigo, {
      nombre: (r.nombre ?? "").trim() || "SIN NOMBRE",
      canal: (r.canal ?? "").trim() || "SIN CANAL",
    });
  }

  // Un código puede estar en varios grupos.
  const gruposPorCodigo = new Map<string, string[]>();
  for (const r of miembrosRows) {
    const nombre = r.grupos_clientes;
    if (!nombre) continue;
    const lista = gruposPorCodigo.get(r.codigo_cliente);
    if (!lista) gruposPorCodigo.set(r.codigo_cliente, [nombre]);
    else if (!lista.includes(nombre)) lista.push(nombre);
  }

  const asignaciones = new Map<string, string>();
  for (const r of asignacionesRows) {
    if (r.grupos_clientes) asignaciones.set(r.pedido, r.grupos_clientes);
  }

  return {
    clientes,
    gruposPorCodigo: temporal ? aplicarTemporal(gruposPorCodigo, temporal.miembros) : gruposPorCodigo,
    remaManual: new Set(remaRows.map((r) => r.pedido)),
    asignaciones,
  };
}
