import { connection } from "next/server";

import { responderExcepcion } from "@/lib/admin/traspasoServidor";
import { conAdmin } from "@/lib/auth/sesion";
import { leerCuerpo, responderValidado } from "@/lib/expedicion/etiquetasServidor";
import { llamarRpc } from "@/lib/maestros/supabase";
import { CantidadesPackHoldSchema, DatosPackHoldSchema, type CantidadesPackHold } from "@/schemas/pack-hold/traspaso";

export const maxDuration = 60;

/** POST /api/admin/traspaso-pack-hold (solo administradores): importa todo en una transacción → `CantidadesPackHold`. */
export const POST = conAdmin(async (req, { supabase }) => {
  await connection();
  const cuerpo = await leerCuerpo(req, DatosPackHoldSchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  const contexto = "POST traspaso-pack-hold";
  try {
    const cantidades = await llamarRpc(supabase, "pack_hold_traspaso", { p: cuerpo.valor });
    return responderValidado(contexto, CantidadesPackHoldSchema, cantidades as CantidadesPackHold);
  } catch (err) {
    return responderExcepcion(contexto, err);
  }
});
