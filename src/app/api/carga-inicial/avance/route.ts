import { connection } from "next/server";

import { conPermiso } from "@/lib/auth/sesion";
import { calcularAvance, esNumeroCiChk } from "@/lib/avance/calcular";
import { leerArchivos, leerProduccion } from "@/lib/avance/rutas";
import { parseNumero } from "@/lib/carga-inicial/calcular";
import { leerPlan } from "@/lib/carga-inicial/plan";
import { responderErrorRpc } from "@/lib/carga-inicial/rutas";
import { responderValidadoEn } from "@/lib/datos/http";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { AvanceCIResponseSchema, type AvanceCIResponse } from "@/schemas/avance/avance";

export const maxDuration = 60;

/** GET /api/carga-inicial/avance → `AvanceCIResponse` (permiso `carga_inicial.avance`). */
export const GET = conPermiso("carga_inicial.avance", async (_req, { supabase }) => {
  await connection();
  const hoy = hoyArgentina();
  try {
    const plan = await leerPlan(supabase, false);
    if (!plan.plan) {
      const vacio: AvanceCIResponse = { tabla: null, tarjetas: null, produccionPorDia: [], hoy, ultimoDiaProduccion: null, archivos: null };
      return responderValidadoEn("carga_inicial", "GET avance", AvanceCIResponseSchema, vacio);
    }
    const p = plan.plan;
    const [{ produccion, ultimoDia, feriados }, { archivos }] = await Promise.all([
      leerProduccion(supabase, "carga_inicial", p.fechaInicio),
      leerArchivos(supabase, "carga_inicial"),
    ]);
    const r = calcularAvance({
      fechaInicio: p.fechaInicio,
      fechaFin: p.fechaFin,
      totalAProcesar: p.totalAProcesar,
      procesoInicial: p.procesoInicial,
      produccion,
      feriados,
      hoy,
    });
    // Archivos de la temporada del plan: CI_CHK_VER / CI_CHK_INV cuya temporada coincide.
    const deTemporada = archivos.filter(([n]) => esNumeroCiChk(n) && parseNumero(n).temporada === plan.temporada);
    const pedidas = deTemporada.reduce((s, [, ped]) => s + ped, 0);
    const distribuidas = deTemporada.reduce((s, [, , d]) => s + d, 0);
    return responderValidadoEn("carga_inicial", "GET avance", AvanceCIResponseSchema, {
      ...r,
      hoy,
      ultimoDiaProduccion: ultimoDia,
      archivos: {
        temporada: plan.temporada,
        cantidadArchivos: deTemporada.length,
        pedidas,
        distribuidas,
        pendientes: Math.max(pedidas - distribuidas, 0),
        pctDistribuido: pedidas > 0 ? (distribuidas / pedidas) * 100 : 0,
      },
    });
  } catch (err) {
    return responderErrorRpc("GET avance carga inicial", err);
  }
});
