import { connection } from "next/server";
import { z } from "zod";

import { responderValidado } from "@/lib/admin/http";
import { conAdmin } from "@/lib/auth/sesion";
import { respuestaErrorMaestros } from "@/lib/maestros/http";
import { ErrorSupabase, leerPaginado, NombreEmbebidoSchema } from "@/lib/maestros/supabase";
import { diaDeGrupoCliente } from "@/lib/reglas/noecom";
import { MaestrosResumenResponseSchema } from "@/schemas/maestros/maestros";

const ClienteCanalRowSchema = z.object({ codigo: z.string().nullable(), canal: z.string().nullable() });
const GrupoRowSchema = z.object({ id: z.string(), nombre: z.string() });
const MiembroRowSchema = z.object({ grupo_id: z.string() });
const RemaRowSchema = z.object({
  pedido: z.string(),
  nota: z.string().nullable(),
  created_at: z.string(),
  creado_por_email: z.string().nullable(),
});
const AsignacionRowSchema = z.object({
  pedido: z.string(),
  grupo_id: z.string(),
  created_at: z.string(),
  creado_por_email: z.string().nullable(),
  grupos_clientes: NombreEmbebidoSchema,
});
const UltimaActualizacionSchema = z.object({ updated_at: z.string().nullable() }).nullable();

/**
 * GET /api/admin/maestros — `MaestrosResumenResponse`: conteos de clientes y canales,
 * grupos con cantidad de miembros y día de despacho, REMA manual y asignaciones manuales.
 */
export const GET = conAdmin(async (_req, { supabase }) => {
  await connection();
  try {
    const [clientes, ultima, grupos, miembros, rema, asignaciones] = await Promise.all([
      leerPaginado("clientes", ClienteCanalRowSchema, (d, h) =>
        supabase.from("clientes").select("codigo, canal").order("codigo").range(d, h),
      ),
      supabase
        .from("clientes")
        .select("updated_at")
        .order("updated_at", { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle(),
      leerPaginado("grupos_clientes", GrupoRowSchema, (d, h) =>
        supabase.from("grupos_clientes").select("id, nombre").order("nombre").range(d, h),
      ),
      leerPaginado("grupos_clientes_miembros", MiembroRowSchema, (d, h) =>
        supabase
          .from("grupos_clientes_miembros")
          .select("grupo_id")
          .order("grupo_id")
          .order("codigo_cliente")
          .range(d, h),
      ),
      leerPaginado("pedidos_rema_manual", RemaRowSchema, (d, h) =>
        supabase
          .from("pedidos_rema_manual")
          .select("pedido, nota, created_at, creado_por_email")
          .order("created_at", { ascending: false })
          .order("pedido")
          .range(d, h),
      ),
      leerPaginado("pedidos_grupo_cliente", AsignacionRowSchema, (d, h) =>
        supabase
          .from("pedidos_grupo_cliente")
          .select("pedido, grupo_id, created_at, creado_por_email, grupos_clientes(nombre)")
          .order("created_at", { ascending: false })
          .order("pedido")
          .range(d, h),
      ),
    ]);

    if (ultima.error) throw new ErrorSupabase("leer clientes.updated_at", ultima.error);
    const actualizadoEn = UltimaActualizacionSchema.parse(ultima.data)?.updated_at ?? null;

    // Canales agregados en TS (vacío = sin canal).
    const porCanal = new Map<string, number>();
    let sinCanal = 0;
    let total = 0;
    for (const c of clientes) {
      if (!c.codigo) continue;
      total++;
      const canal = (c.canal ?? "").trim();
      if (!canal) sinCanal++;
      else porCanal.set(canal, (porCanal.get(canal) ?? 0) + 1);
    }
    const canales = [...porCanal]
      .map(([canal, tiendas]) => ({ canal, tiendas }))
      .sort((a, b) => b.tiendas - a.tiendas || a.canal.localeCompare(b.canal, "es"));

    const miembrosPorGrupo = new Map<string, number>();
    for (const m of miembros) miembrosPorGrupo.set(m.grupo_id, (miembrosPorGrupo.get(m.grupo_id) ?? 0) + 1);

    // Orden: por día de despacho (lunes→viernes), luego los sin día, y por nombre.
    const gruposSalida = grupos
      .map((g) => ({
        id: g.id,
        nombre: g.nombre,
        miembros: miembrosPorGrupo.get(g.id) ?? 0,
        diaDespacho: diaDeGrupoCliente(g.nombre),
      }))
      .sort(
        (a, b) =>
          (a.diaDespacho ?? 99) - (b.diaDespacho ?? 99) || a.nombre.localeCompare(b.nombre, "es"),
      );

    return responderValidado(MaestrosResumenResponseSchema, {
      clientes: { total, sinCanal, canales, actualizadoEn },
      grupos: gruposSalida,
      rema: rema.map((r) => ({
        pedido: r.pedido,
        nota: r.nota,
        creadoEn: r.created_at,
        creadoPorEmail: r.creado_por_email,
      })),
      asignaciones: asignaciones.map((a) => ({
        pedido: a.pedido,
        grupoId: a.grupo_id,
        grupoNombre: a.grupos_clientes ?? "(grupo borrado)",
        creadoEn: a.created_at,
        creadoPorEmail: a.creado_por_email,
      })),
    });
  } catch (err) {
    return respuestaErrorMaestros("GET /api/admin/maestros", err);
  }
});
