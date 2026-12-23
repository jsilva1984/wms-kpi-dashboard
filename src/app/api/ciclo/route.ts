import { z } from "zod";

import { aPedidoCiclo } from "@/lib/ciclo/reglas";
import { responderError, responderGrandeEn, rutaDatos } from "@/lib/datos/http";
import { llamarRpc } from "@/lib/maestros/supabase";
import { CicloResponseSchema, DIAS_PERIODO_DEFECTO, DiasPeriodoSchema, HechosCicloSchema } from "@/schemas/ciclo/ciclo";

export const maxDuration = 60;

const RpcSchema = z.object({
  cajasPendientes: z.number().int(),
  pedidosPendientes: z.number().int(),
  pedidos: z.array(HechosCicloSchema),
});

/** GET /api/ciclo?dias=3|7|14|30[&marca=<uuid|todas>] → `CicloResponse` (pedidos ingresados en el período, con su etapa). */
export const GET = rutaDatos("ciclo", "ciclo.ver", "GET lista", async (req, { supabase, marcaIds }) => {
  const dias = DiasPeriodoSchema.safeParse(req.nextUrl.searchParams.get("dias") ?? DIAS_PERIODO_DEFECTO);
  if (!dias.success) return responderError("DATOS_INVALIDOS", "dias debe ser 3, 7, 14 o 30.", 400);

  const [crudo, ultima, leidos] = await Promise.all([
    llamarRpc(supabase, "ciclo_lista", { p_dias: dias.data, p_marcas: marcaIds }),
    supabase
      .from("ingesta_ejecuciones")
      .select("finalizada_en")
      .eq("modulo", "ciclo")
      .eq("estado", "ok")
      .order("iniciada_en", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase.from("feriados").select("fecha").order("fecha"),
  ]);
  if (ultima.error) throw new Error(`ingesta_ejecuciones: ${ultima.error.message}`);
  if (leidos.error) throw new Error(`feriados: ${leidos.error.message}`);
  const feriados = leidos.data.map((f) => f.fecha as string);
  const noHabiles = new Set(feriados);
  const datos = RpcSchema.parse(crudo);
  const ahora = new Date();
  return responderGrandeEn("ciclo", "GET lista", CicloResponseSchema, {
    dias: dias.data,
    actualizadoEn: (ultima.data?.finalizada_en as string | null | undefined) ?? null,
    cajasPendientes: datos.cajasPendientes,
    pedidosPendientes: datos.pedidosPendientes,
    feriados,
    pedidos: datos.pedidos.map((h) => aPedidoCiclo(h, ahora, noHabiles)),
  });
});
