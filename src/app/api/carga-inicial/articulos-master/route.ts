import { connection } from "next/server";
import { z } from "zod";

import { puede } from "@/lib/auth/permisos";
import { conPermiso, conSesion } from "@/lib/auth/sesion";
import { responder, responderErrorRpc } from "@/lib/carga-inicial/rutas";
import { responderValidadoEn } from "@/lib/datos/http";
import { leerPaginado, llamarRpc } from "@/lib/maestros/supabase";
import { leerCuerpo } from "@/lib/productividad/rutas";
import {
  AgregarArticulosBodySchema,
  AgregarArticulosResponseSchema,
  ArticulosMasterResponseSchema,
  BorrarColeccionResponseSchema,
  type ColeccionArticulos,
} from "@/schemas/carga-inicial/carga-inicial";

const FilaSchema = z.object({ articulo: z.string(), observacion: z.string(), fecha: z.string() });

/** GET → `ArticulosMasterResponse`: colecciones (fecha = la menor) con artículos ordenados. */
export const GET = conSesion(async (_req, { sesion, supabase }) => {
  await connection();
  const alguno = sesion.esAdmin || sesion.permisos.some((p) => p.permiso.startsWith("carga_inicial."));
  if (!alguno) return responder("SIN_PERMISO", "No tenés permiso para ver Status Carga Inicial.", 403);
  try {
    const filas = await leerPaginado("carga_inicial_articulos_master", FilaSchema, (desde, hasta) =>
      supabase.from("carga_inicial_articulos_master").select("articulo, observacion, fecha").order("id").range(desde, hasta),
    );
    const porObs = new Map<string, ColeccionArticulos>();
    for (const f of filas) {
      const c = porObs.get(f.observacion) ?? { observacion: f.observacion, fecha: f.fecha, articulos: [] };
      c.articulos.push(f.articulo);
      if (f.fecha < c.fecha) c.fecha = f.fecha;
      porObs.set(f.observacion, c);
    }
    const colecciones = [...porObs.values()]
      .map((c) => ({ ...c, articulos: [...c.articulos].sort() }))
      .sort((a, b) => a.observacion.localeCompare(b.observacion));
    return responderValidadoEn("carga_inicial", "GET articulos", ArticulosMasterResponseSchema, {
      colecciones,
      puedeEditar: puede(sesion, "carga_inicial.datos"),
    });
  } catch (err) {
    return responderErrorRpc("GET articulos", err);
  }
});

/** POST `AgregarArticulosBody` → `{ agregados }` (solo los que no estaban). */
export const POST = conPermiso("carga_inicial.datos", async (req, { supabase }) => {
  await connection();
  const leido = await leerCuerpo(req, AgregarArticulosBodySchema);
  if (!leido.ok) return leido.respuesta;
  const { observacion, fecha, articulos } = leido.datos;
  const limpios = [...new Set(articulos.map((a) => a.trim().toUpperCase()).filter((a) => a !== ""))];
  if (limpios.length === 0) return responder("DATOS_INVALIDOS", "Pegá al menos un artículo.", 400);
  try {
    const n = await llamarRpc(supabase, "carga_inicial_agregar_articulos", {
      p_observacion: observacion,
      p_fecha: fecha,
      p_articulos: limpios,
    });
    return responderValidadoEn("carga_inicial", "POST articulos", AgregarArticulosResponseSchema, {
      agregados: z.number().int().parse(n),
    });
  } catch (err) {
    return responderErrorRpc("POST articulos", err);
  }
});

/** DELETE ?observacion=… → `{ borrados }`: borra la colección entera. */
export const DELETE = conPermiso("carga_inicial.datos", async (req, { supabase }) => {
  await connection();
  const observacion = req.nextUrl.searchParams.get("observacion")?.trim();
  if (!observacion) return responder("DATOS_INVALIDOS", "Falta la colección.", 400);
  try {
    const n = await llamarRpc(supabase, "carga_inicial_borrar_coleccion", { p_observacion: observacion });
    return responderValidadoEn("carga_inicial", "DELETE coleccion", BorrarColeccionResponseSchema, {
      borrados: z.number().int().parse(n),
    });
  } catch (err) {
    return responderErrorRpc("DELETE coleccion", err);
  }
});
