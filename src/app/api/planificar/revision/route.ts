import { connection } from "next/server";

import { puede } from "@/lib/auth/permisos";
import { conSesion } from "@/lib/auth/sesion";
import { agregarRevision, listarRevision, quitarRevision } from "@/lib/planificacion/revisionServidor";
import { leerCuerpo, puedeArmarGrt, puedeVerGrt, responder, responderError, responderValidado, sinPermiso } from "@/lib/planificacion/rutas";
import type { Sesion } from "@/schemas/auth/permisos";
import {
  AgregarRevisionBodySchema,
  EscrituraRevisionResponseSchema,
  QuitarRevisionBodySchema,
  RevisionResponseSchema,
} from "@/schemas/planificacion/revision";

/** Ver la lista: quien ve Planificar pedidos o Pendientes de planificar. */
const puedeVerRevision = (s: Sesion) => puedeVerGrt(s) || puede(s, "noecom.pendientes");
const sinPermisoEditar = () => responder("SIN_PERMISO", "No tenés permiso para poner o sacar pedidos de revisión.", 403);

/** GET — pedidos en revisión, más nuevos primero. */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  if (!puedeVerRevision(sesion)) return sinPermiso("ver");
  try {
    return responderValidado("GET revision", RevisionResponseSchema, {
      pedidos: await listarRevision(supabase),
      puedeEditar: puedeArmarGrt(sesion),
    });
  } catch (err) {
    return responderError("GET revision", err);
  }
});

/** POST — pone pedidos en revisión (upsert: si ya estaba, actualiza el motivo). */
export const POST = conSesion(async (req, { sesion, supabase }) => {
  if (!puedeArmarGrt(sesion)) return sinPermisoEditar();
  const cuerpo = await leerCuerpo(req, AgregarRevisionBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  try {
    const cambiados = await agregarRevision(supabase, cuerpo.valor);
    return responderValidado("POST revision", EscrituraRevisionResponseSchema, {
      pedidos: await listarRevision(supabase),
      puedeEditar: true,
      cambiados,
    });
  } catch (err) {
    return responderError("POST revision", err);
  }
});

/** DELETE — saca pedidos de revisión (vuelven al árbol y a Pendientes). */
export const DELETE = conSesion(async (req, { sesion, supabase }) => {
  if (!puedeArmarGrt(sesion)) return sinPermisoEditar();
  const cuerpo = await leerCuerpo(req, QuitarRevisionBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  try {
    const cambiados = await quitarRevision(supabase, cuerpo.valor.pedidos);
    return responderValidado("DELETE revision", EscrituraRevisionResponseSchema, {
      pedidos: await listarRevision(supabase),
      puedeEditar: true,
      cambiados,
    });
  } catch (err) {
    return responderError("DELETE revision", err);
  }
});
