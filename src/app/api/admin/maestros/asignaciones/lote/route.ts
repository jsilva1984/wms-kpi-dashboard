import { connection } from "next/server";

import { leerBody, responderValidado } from "@/lib/admin/http";
import { conAdmin, respuestaAdminError } from "@/lib/auth/sesion";
import { PG_FK, responderConRecalculo, respuestaErrorMaestros } from "@/lib/maestros/http";
import {
  clasificarAsignacion,
  enTandas,
  mensajeAsignarLote,
  mensajeQuitarLote,
  pedidosAGuardar,
} from "@/lib/maestros/lote";
import { asignacionesActuales, leerGrupo, pedidosExistentes } from "@/lib/maestros/loteServidor";
import { ErrorSupabase } from "@/lib/maestros/supabase";
import {
  AsignarLoteBodySchema,
  AsignarLoteResponseSchema,
  QuitarAsignacionesLoteBodySchema,
  QuitarAsignacionesLoteResponseSchema,
  type AsignarLoteResultado,
} from "@/schemas/maestros/lote";

export const maxDuration = 60;

const grupoInexistente = () => respuestaAdminError("NO_ENCONTRADO", "El grupo elegido no existe.", 404);

/**
 * POST /api/admin/maestros/asignaciones/lote — `AsignarLoteBody`.
 * Clasifica cada pedido (nuevos / yaEnGrupo / enOtroGrupo / noExisten). `simular` → solo `{ resultado }`, sin escribir.
 * Si no: upsert de `nuevos` (+ `enOtroGrupo` con `reasignar`) y recálculo. Sin nada para escribir → `{ resultado, mensaje }`
 * sin recalcular. Grupo inexistente → 404 NO_ENCONTRADO.
 */
export const POST = conAdmin(async (req, { supabase }) => {
  await connection();
  const contexto = "POST /api/admin/maestros/asignaciones/lote";
  const body = await leerBody(req, AsignarLoteBodySchema);
  if (!body.ok) return body.respuesta;
  const { grupoId, pedidos, simular, reasignar } = body.data;

  let resultado: AsignarLoteResultado;
  let grupoNombre: string;
  try {
    const grupo = await leerGrupo(supabase, grupoId);
    if (!grupo) return grupoInexistente();
    grupoNombre = grupo.nombre;

    const [existentes, { asignacion, nombres }] = await Promise.all([
      pedidosExistentes(supabase, pedidos),
      asignacionesActuales(supabase, pedidos),
    ]);
    nombres.set(grupo.id, grupo.nombre);
    resultado = clasificarAsignacion(pedidos, existentes, asignacion, grupoId, nombres);
    if (simular) return responderValidado(AsignarLoteResponseSchema, { resultado });

    const aGuardar = pedidosAGuardar(resultado, reasignar);
    if (aGuardar.length === 0) {
      return responderValidado(AsignarLoteResponseSchema, {
        resultado,
        mensaje: mensajeAsignarLote(resultado, grupoNombre, reasignar),
      });
    }
    const { error } = await supabase
      .from("pedidos_grupo_cliente")
      .upsert(
        aGuardar.map((pedido) => ({ pedido, grupo_id: grupoId })),
        { onConflict: "pedido" },
      );
    if (error) {
      if (error.code === PG_FK) return grupoInexistente();
      throw new ErrorSupabase("upsert pedidos_grupo_cliente", error);
    }
    resultado = { ...resultado, guardados: aGuardar.length };
  } catch (err) {
    return respuestaErrorMaestros(contexto, err);
  }

  const final = resultado;
  return responderConRecalculo(supabase, contexto, AsignarLoteResponseSchema, (recalculo) => ({
    resultado: final,
    mensaje: mensajeAsignarLote(final, grupoNombre, reasignar),
    recalculo,
  }));
});

/**
 * DELETE /api/admin/maestros/asignaciones/lote — `QuitarAsignacionesLoteBody`: por lista de pedidos o todos los de un
 * grupo. Si no se quitó ninguna → 404 NO_ENCONTRADO (como el DELETE de a uno) y no recalcula.
 */
export const DELETE = conAdmin(async (req, { supabase }) => {
  await connection();
  const contexto = "DELETE /api/admin/maestros/asignaciones/lote";
  const body = await leerBody(req, QuitarAsignacionesLoteBodySchema);
  if (!body.ok) return body.respuesta;
  const datos = body.data;

  let quitados = 0;
  let grupoNombre: string | null = null;
  try {
    if ("pedidos" in datos) {
      for (const tanda of enTandas(datos.pedidos)) {
        const { data, error } = await supabase
          .from("pedidos_grupo_cliente")
          .delete()
          .in("pedido", tanda)
          .select("pedido");
        if (error) throw new ErrorSupabase("borrar pedidos_grupo_cliente", error);
        quitados += data?.length ?? 0;
      }
      if (quitados === 0) {
        return respuestaAdminError("NO_ENCONTRADO", "Ninguno de esos pedidos tenía un grupo asignado a mano.", 404);
      }
    } else {
      const grupo = await leerGrupo(supabase, datos.grupoId);
      if (!grupo) return grupoInexistente();
      grupoNombre = grupo.nombre;
      const { data, error } = await supabase
        .from("pedidos_grupo_cliente")
        .delete()
        .eq("grupo_id", datos.grupoId)
        .select("pedido");
      if (error) throw new ErrorSupabase("borrar pedidos_grupo_cliente", error);
      quitados = data?.length ?? 0;
      if (quitados === 0) {
        return respuestaAdminError("NO_ENCONTRADO", `El grupo ${grupo.nombre} no tenía pedidos asignados a mano.`, 404);
      }
    }
  } catch (err) {
    return respuestaErrorMaestros(contexto, err);
  }

  const mensaje = mensajeQuitarLote(quitados, grupoNombre);
  return responderConRecalculo(supabase, contexto, QuitarAsignacionesLoteResponseSchema, (recalculo) => ({
    mensaje,
    quitados,
    recalculo,
  }));
});
