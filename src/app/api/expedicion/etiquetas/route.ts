import { connection } from "next/server";

import { conSesion } from "@/lib/auth/sesion";
import {
  leerCuerpo,
  leerEtiquetas,
  puedeImprimirEtiquetas,
  reservarEtiquetas,
  responderExcepcion,
  responderValidado,
  sinPermisoEtiquetas,
} from "@/lib/expedicion/etiquetasServidor";
import {
  EtiquetasResponseSchema,
  LoteResponseSchema,
  ReservarEtiquetasBodySchema,
} from "@/schemas/expedicion/etiquetas";

/**
 * /api/expedicion/etiquetas — etiquetas interlocal correlativas.
 *  - GET  → `EtiquetasResponse` (próxima, últimos lotes, puedeImprimir).
 *  - POST `ReservarEtiquetasBody` → reserva números vía RPC `expedicion_reservar_etiquetas` → `{ lote }`.
 * Ambos exigen `expedicion.etiquetas` en alguna marca o admin (las tablas y la RPC lo vuelven a validar).
 */

export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  const puedeImprimir = puedeImprimirEtiquetas(sesion);
  if (!puedeImprimir) return sinPermisoEtiquetas();
  try {
    return responderValidado("GET etiquetas", EtiquetasResponseSchema, await leerEtiquetas(supabase, puedeImprimir));
  } catch (err) {
    return responderExcepcion("GET etiquetas", err);
  }
});

export const POST = conSesion(async (req, { sesion, supabase }) => {
  await connection();
  if (!puedeImprimirEtiquetas(sesion)) return sinPermisoEtiquetas();
  const cuerpo = await leerCuerpo(req, ReservarEtiquetasBodySchema);
  if (!cuerpo.ok) return cuerpo.respuesta;
  try {
    const lote = await reservarEtiquetas(supabase, cuerpo.valor.cantidad);
    return responderValidado("POST etiquetas", LoteResponseSchema, { lote });
  } catch (err) {
    return responderExcepcion("POST etiquetas", err);
  }
});
