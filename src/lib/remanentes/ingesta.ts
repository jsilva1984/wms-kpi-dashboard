// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { filasDesdeCsv } from "@/lib/carga-inicial/calcular";
import { fmtEntero } from "@/lib/format";
import { cargarTabla, correrEjecucion, progreso } from "@/lib/ingesta/ejecutar";
import { ErrorSupabase } from "@/lib/maestros/supabase";
import { pedidosRemanentes } from "@/lib/remanentes/calcular";
import { abrirSesionWms, WmsError, type SesionWms } from "@/lib/wms/cliente";
import type { FilaCargaInicial } from "@/schemas/carga-inicial/carga-inicial";
import type { Ejecucion } from "@/schemas/ingesta/ingesta";

/**
 * Ingesta de Status Remanentes (módulo "remanentes"):
 *   ingesta_iniciar_remanentes() → login → carga_inicial/find_all → pedidos con REMA + manuales →
 *   "CSV Completo" de Resumen CI por pedido (de a PEDIDOS_EN_PARALELO, sin "Fecha desde") →
 *   staging → remanentes_confirmar (reemplaza solo los pedidos leídos).
 */

const PEDIDOS_EN_PARALELO = 3;

const PedidosWmsSchema = z.array(z.looseObject({ numero: z.unknown() }));

async function leerManuales(supabase: SupabaseClient): Promise<string[]> {
  const { data, error } = await supabase.from("remanentes_archivos_manuales").select("archivo");
  if (error) throw new ErrorSupabase("leer remanentes_archivos_manuales", error);
  return z.array(z.object({ archivo: z.string() })).parse(data ?? []).map((r) => r.archivo);
}

async function leerPedido(sesion: SesionWms, numero: string): Promise<FilaCargaInicial[]> {
  const csv = await sesion.postCsv(
    "carga_inicial/findResumen_byToCSV",
    new URLSearchParams({ numero, pendiente: "", canal: "" }),
  );
  try {
    return filasDesdeCsv(csv);
  } catch (err) {
    throw new WmsError("WMS_ERROR", `Resumen CI ${numero}: ${err instanceof Error ? err.message : "no se pudo leer el CSV."}`, {
      cause: err,
    });
  }
}

export async function ejecutarActualizacionRemanentes(supabase: SupabaseClient): Promise<Ejecucion> {
  return correrEjecucion(
    supabase,
    { rpc: "ingesta_iniciar_remanentes", args: {} },
    async (id) => {
      await progreso(supabase, id, "Entrando al WMS…");
      const [sesion, manuales] = await Promise.all([abrirSesionWms(), leerManuales(supabase)]);

      await progreso(supabase, id, "Buscando los pedidos de Remanentes…");
      const crudo = PedidosWmsSchema.safeParse(await sesion.getJson("carga_inicial/find_all", new URLSearchParams()));
      if (!crudo.success) throw new WmsError("WMS_ERROR", "carga_inicial/find_all: formato inesperado.");
      const numeros = crudo.data.map((p) => String(p.numero ?? ""));
      const { pedidos, manualesNoEncontrados } = pedidosRemanentes(numeros, manuales);
      if (manualesNoEncontrados.length > 0) {
        console.warn("[remanentes] Archivos manuales que el WMS no lista:", manualesNoEncontrados.join(" | "));
      }
      if (pedidos.length === 0) {
        throw new WmsError("SIN_DATOS", "El WMS no lista pedidos de Remanentes (con REMA o cargados a mano). No se reemplazó nada.");
      }

      const filas: FilaCargaInicial[] = [];
      let hechos = 0;
      let siguiente = 0;
      const paso = () =>
        `Leyendo ${fmtEntero.format(pedidos.length)} pedidos de Remanentes… ${fmtEntero.format(hechos)} de ${fmtEntero.format(pedidos.length)}`;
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
      await cargarTabla(supabase, id, "remanentes", filas, "remanentes_cargar_lote");
      return { remanentes: filas.length };
    },
    "remanentes_confirmar",
  );
}
