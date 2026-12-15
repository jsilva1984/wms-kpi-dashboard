import type { SupabaseClient } from "@supabase/supabase-js";
import { connection } from "next/server";
import { z } from "zod";

import { conPermiso } from "@/lib/auth/sesion";
import { calcularAvance } from "@/lib/avance/calcular";
import { leerArchivos, leerProduccion } from "@/lib/avance/rutas";
import { responderValidadoEn } from "@/lib/datos/http";
import { ErrorSupabase } from "@/lib/maestros/supabase";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { esArchivoRemanente, normalizarNombreArchivo } from "@/lib/remanentes/calcular";
import { responderErrorRpc } from "@/lib/remanentes/rutas";
import { AvanceRemResponseSchema, type AvanceRemResponse } from "@/schemas/avance/avance";

export const maxDuration = 60;

const PlanSchema = z
  .object({ fecha_inicio: z.string(), fecha_fin: z.string(), proceso_inicial: z.coerce.number(), target: z.coerce.number() })
  .nullable();

async function leerPlan(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("remanentes_plan")
    .select("fecha_inicio, fecha_fin, proceso_inicial, target")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw new ErrorSupabase("leer remanentes_plan", error);
  return PlanSchema.parse(data);
}

/**
 * GET /api/remanentes/avance → `AvanceRemResponse` (permiso `remanentes.avance`). Total a procesar =
 * Σ pedidas de los archivos remanentes no ocultos × target / 100 (la columna del plan no existe acá).
 */
export const GET = conPermiso("remanentes.avance", async (_req, { supabase }) => {
  await connection();
  const hoy = hoyArgentina();
  try {
    const [plan, arch] = await Promise.all([leerPlan(supabase), leerArchivos(supabase, "remanentes")]);
    const ocultos = arch.ocultos ?? [];
    if (!plan) {
      const vacio: AvanceRemResponse = {
        tabla: null,
        tarjetas: null,
        produccionPorDia: [],
        hoy,
        ultimoDiaProduccion: null,
        pedidasVisibles: null,
        target: null,
        archivosOcultos: ocultos,
      };
      return responderValidadoEn("remanentes", "GET avance", AvanceRemResponseSchema, vacio);
    }
    const manuales = new Set((arch.manuales ?? []).map(normalizarNombreArchivo));
    const setOcultos = new Set(ocultos);
    const pedidasVisibles = arch.archivos
      .filter(([n]) => esArchivoRemanente(n, manuales) && !setOcultos.has(n))
      .reduce((s, [, ped]) => s + ped, 0);
    const { produccion, ultimoDia, feriados } = await leerProduccion(supabase, "remanentes", plan.fecha_inicio);
    const r = calcularAvance({
      fechaInicio: plan.fecha_inicio,
      fechaFin: plan.fecha_fin,
      totalAProcesar: pedidasVisibles * (plan.target / 100),
      procesoInicial: plan.proceso_inicial,
      produccion,
      feriados,
      hoy,
    });
    return responderValidadoEn("remanentes", "GET avance", AvanceRemResponseSchema, {
      ...r,
      hoy,
      ultimoDiaProduccion: ultimoDia,
      pedidasVisibles,
      target: plan.target,
      archivosOcultos: ocultos,
    });
  } catch (err) {
    return responderErrorRpc("GET avance remanentes", err);
  }
});
