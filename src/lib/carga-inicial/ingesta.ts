// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { filasDesdeCsv } from "@/lib/carga-inicial/calcular";
import { fmtEntero } from "@/lib/format";
import { cargarTabla, correrEjecucion, progreso } from "@/lib/ingesta/ejecutar";
import { abrirSesionWms, WmsError, type SesionWms } from "@/lib/wms/cliente";
import { PATRON_PEDIDO_CI, type FilaCargaInicial } from "@/schemas/carga-inicial/carga-inicial";
import type { Ejecucion } from "@/schemas/ingesta/ingesta";

/**
 * Ingesta de Status Carga Inicial (módulo "carga_inicial"):
 *   ingesta_iniciar_carga_inicial() → login → carga_inicial/find_all (pedidos) → para cada pedido
 *   CI_<MARCA>_<TEMP>[_suf] el "CSV Completo" de Resumen CI (de a PEDIDOS_EN_PARALELO) → staging
 *   → carga_inicial_confirmar (reemplaza solo los pedidos leídos).
 */

/** Pedidos leídos a la vez: cada CSV tarda 20 a 35 s en el WMS. */
const PEDIDOS_EN_PARALELO = 3;

const PedidosWmsSchema = z.array(z.looseObject({ numero: z.unknown() }));

/** Números de pedido de Carga Inicial que lista el WMS (sin repetidos, orden alfabético). */
export function pedidosCargaInicial(crudo: unknown): string[] {
  const parsed = PedidosWmsSchema.safeParse(crudo);
  if (!parsed.success) throw new WmsError("WMS_ERROR", "carga_inicial/find_all: formato inesperado.");
  const numeros = new Set<string>();
  for (const p of parsed.data) {
    const n = String(p.numero ?? "").trim();
    if (PATRON_PEDIDO_CI.test(n)) numeros.add(n);
  }
  return [...numeros].sort();
}

async function leerPedido(sesion: SesionWms, numero: string): Promise<FilaCargaInicial[]> {
  const csv = await sesion.postCsv(
    "carga_inicial/findResumen_byToCSV",
    new URLSearchParams({ numero, pendiente: "", canal: "" }),
  );
  try {
    return filasDesdeCsv(csv);
  } catch (err) {
    throw new WmsError(
      "WMS_ERROR",
      `Resumen CI ${numero}: ${err instanceof Error ? err.message : "no se pudo leer el CSV."}`,
      { cause: err },
    );
  }
}

/** Lee del WMS todos los pedidos de Carga Inicial y reemplaza esos pedidos en la base. */
export async function ejecutarActualizacionCargaInicial(supabase: SupabaseClient): Promise<Ejecucion> {
  return correrEjecucion(
    supabase,
    { rpc: "ingesta_iniciar_carga_inicial", args: {} },
    async (id) => {
      await progreso(supabase, id, "Entrando al WMS…");
      const sesion = await abrirSesionWms();

      await progreso(supabase, id, "Buscando los pedidos de Carga Inicial…");
      const pedidos = pedidosCargaInicial(await sesion.getJson("carga_inicial/find_all", new URLSearchParams()));
      if (pedidos.length === 0) {
        throw new WmsError("SIN_DATOS", "El WMS no lista pedidos de Carga Inicial (CI_…). No se reemplazó nada.");
      }

      const filas: FilaCargaInicial[] = [];
      let hechos = 0;
      let siguiente = 0;
      const paso = () =>
        `Leyendo ${fmtEntero.format(pedidos.length)} pedidos de Carga Inicial… ${fmtEntero.format(hechos)} de ${fmtEntero.format(pedidos.length)}`;
      await progreso(supabase, id, paso());
      const trabajador = async () => {
        while (siguiente < pedidos.length) {
          const numero = pedidos[siguiente++];
          filas.push(...(await leerPedido(sesion, numero)));
          hechos++;
          void progreso(supabase, id, paso());
        }
      };
      await Promise.all(Array.from({ length: Math.min(PEDIDOS_EN_PARALELO, pedidos.length) }, trabajador));

      await progreso(supabase, id, `Guardando ${fmtEntero.format(filas.length)} líneas…`);
      await cargarTabla(supabase, id, "carga_inicial", filas, "carga_inicial_cargar_lote");
      return { carga_inicial: filas.length };
    },
    "carga_inicial_confirmar",
  );
}
