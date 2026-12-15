// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import {
  aFilaCliente,
  aFilaPropio,
  fechaDesde,
  marcasDeContenedoresCsv,
  PalletsWmsSchema,
  type PalletWms,
} from "@/lib/despacho/mapear";
import { fmtEntero } from "@/lib/format";
import { cargarTabla, correrEjecucion, progreso } from "@/lib/ingesta/ejecutar";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { abrirSesionWms, WmsError, type SesionWms } from "@/lib/wms/cliente";
import type { Ejecucion } from "@/schemas/ingesta/ingesta";

/**
 * Ingesta de Pendiente de Despacho (módulo "despacho"), foto completa:
 *   ingesta_iniciar_despacho() → login → en paralelo Bandeja comercial, Pre despacho y CSV de
 *   Contenedores (marca) → staging `despacho_clientes` / `despacho_propios` (despacho_cargar_lote)
 *   → despacho_confirmar (reemplazo atómico; 0 filas en cualquiera de las dos = SIN_DATOS).
 * Errores: mapeo y `ingesta_fallar` de `correrEjecucion`.
 */

/** Formulario de "CSV Completo" en WMS › Contenedores: tipo CI y solo no despachados. */
function formContenedores(): URLSearchParams {
  return new URLSearchParams({
    numero: "",
    numero_master: "",
    numero_ingreso: "",
    tipo: "CI",
    codigo: "",
    estadoId: "",
    sku: "",
    sku_master: "",
    curva: "",
    grupo: "",
    plan: "",
    pedido: "",
    clienteId: "",
    agrupador: "",
    no_despachados: "1",
    no_ubicados: "0",
    vacio: "0",
  });
}

/** GET de un listado de pallets validado como array. */
async function leerPallets(
  sesion: SesionWms,
  endpoint: "pallet/find_bandeja_comercial" | "pallet/find_pre_despacho",
  params: URLSearchParams,
  etiqueta: string,
): Promise<PalletWms[]> {
  const cuerpo = await sesion.getJson(endpoint, params);
  const parsed = PalletsWmsSchema.safeParse(cuerpo);
  if (!parsed.success) {
    console.error(`[despacho] ${endpoint} fuera de formato:`, z.prettifyError(parsed.error));
    throw new WmsError("WMS_ERROR", `${etiqueta}: el WMS respondió en un formato inesperado.`);
  }
  if (parsed.data.length === 0) {
    throw new WmsError("SIN_DATOS", `${etiqueta}: el WMS no devolvió cajas. No se reemplazó nada.`);
  }
  return parsed.data;
}

async function leerMarcas(sesion: SesionWms): Promise<Map<string, string>> {
  const csv = await sesion.postCsv("pallet/find_by_as_csv", formContenedores());
  try {
    return marcasDeContenedoresCsv(csv);
  } catch (err) {
    throw new WmsError(
      "WMS_ERROR",
      `Contenedores: ${err instanceof Error ? err.message : "no se pudo leer el CSV."}`,
      { cause: err },
    );
  }
}

/** Lee el WMS y reemplaza la foto de Pendiente de Despacho. */
export async function ejecutarActualizacionDespacho(supabase: SupabaseClient): Promise<Ejecucion> {
  return correrEjecucion(
    supabase,
    { rpc: "ingesta_iniciar_despacho", args: {} },
    async (id) => {
      await progreso(supabase, id, "Entrando al WMS…");
      const sesion = await abrirSesionWms();

      const desde = fechaDesde(hoyArgentina());
      await progreso(
        supabase,
        id,
        "Leyendo Bandeja comercial, Pre despacho y la marca de los contenedores…",
      );
      const [bandeja, preDespacho, marcas] = await Promise.all([
        leerPallets(sesion, "pallet/find_bandeja_comercial", new URLSearchParams({ fecha: desde }), "Bandeja comercial"),
        leerPallets(sesion, "pallet/find_pre_despacho", new URLSearchParams({ fecha_desde: desde }), "Pre despacho"),
        leerMarcas(sesion),
      ]);

      const clientes = bandeja.map((p) => aFilaCliente(p, marcas)).filter((f) => f !== null);
      const propios = preDespacho.map((p) => aFilaPropio(p, marcas)).filter((f) => f !== null);

      await progreso(
        supabase,
        id,
        `Guardando ${fmtEntero.format(clientes.length + propios.length)} cajas…`,
      );
      await cargarTabla(supabase, id, "despacho_clientes", clientes, "despacho_cargar_lote");
      await cargarTabla(supabase, id, "despacho_propios", propios, "despacho_cargar_lote");
      return { despacho_clientes: clientes.length, despacho_propios: propios.length };
    },
    "despacho_confirmar",
  );
}
