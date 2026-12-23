// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import {
  aFilaCliente,
  aFilaPropio,
  clientePendiente,
  ContenidoCajaSchema,
  fechaDesde,
  MARCA_DE_SELLER,
  marcaDeContenido,
  marcasDeContenedoresCsv,
  masterPrincipal,
  PalletsWmsSchema,
  ProductosWmsSchema,
  propioPendiente,
  type PalletWms,
} from "@/lib/despacho/mapear";
import { fmtEntero } from "@/lib/format";
import { cargarTabla, correrEjecucion, progreso } from "@/lib/ingesta/ejecutar";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { abrirSesionWms, endpointContenidoCaja, WmsError, type SesionWms } from "@/lib/wms/cliente";
import type { Ejecucion } from "@/schemas/ingesta/ingesta";

/**
 * Ingesta de Pendiente de Despacho (módulo "despacho"), foto completa:
 *   ingesta_iniciar_despacho() → login → en paralelo Bandeja comercial, Pre despacho y CSV de
 *   Contenedores (marca) → contenido de las cajas pendientes sin marca (la da su pedido o sus artículos) → staging `despacho_clientes` / `despacho_propios` (despacho_cargar_lote)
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

const EN_PARALELO = 10;
/** Tope de cada lectura y del total: es un complemento, no puede demorar ni voltear la actualización. */
const TOPE_LECTURA_MS = 20_000;
const LIMITE_MARCAS_MS = 60_000;

/** Marca del seller que tiene ese master en el catálogo; null si no está o figura en más de uno. */
async function marcaDeMaster(sesion: SesionWms, master: string): Promise<string | null> {
  const encontradas = await Promise.all(
    Object.entries(MARCA_DE_SELLER).map(async ([sellerId, marca]) => {
      const params = new URLSearchParams({ page: "1", start: "0", limit: "5", sellerId, color: "", talle: "", master, marca: "" });
      const { content } = ProductosWmsSchema.parse(await sesion.getJson("producto/find_by_paginated", params));
      return content.some((p) => p.master?.trim() === master) ? marca : null;
    }),
  );
  const marcas = encontradas.filter((m) => m !== null);
  return marcas.length === 1 ? marcas[0] : null;
}

async function marcaPorContenido(sesion: SesionWms, numero: string): Promise<string | null> {
  const contenido = ContenidoCajaSchema.parse(await sesion.getJson(endpointContenidoCaja(numero), new URLSearchParams()));
  const marca = marcaDeContenido(contenido);
  if (marca) return marca;
  const master = masterPrincipal(contenido);
  return master ? marcaDeMaster(sesion, master) : null;
}

async function marcaDeCaja(sesion: SesionWms, numero: string): Promise<string | null> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new Error("la lectura tardó demasiado")), TOPE_LECTURA_MS);
  });
  try {
    return await Promise.race([marcaPorContenido(sesion, numero), tope]);
  } finally {
    clearTimeout(reloj);
  }
}

/**
 * Completa `marca_wms` de las cajas que el CSV no trae (las DP y algunas CI), con el pedido que llevan adentro
 * o, si no llevan, con la marca de sus artículos.
 * Las que no se puedan leer quedan "Sin marca" hasta la próxima actualización.
 */
async function completarMarcas(
  sesion: SesionWms,
  filas: readonly { numero: string; marca_wms: string | null }[],
): Promise<void> {
  const limite = Date.now() + LIMITE_MARCAS_MS;
  const numeros = [...new Set(filas.map((f) => f.numero))];
  const marcas = new Map<string, string>();
  let siguiente = 0;
  let sinLeer = 0;
  const trabajador = async () => {
    while (siguiente < numeros.length) {
      const numero = numeros[siguiente++];
      if (Date.now() >= limite) {
        sinLeer++;
        continue;
      }
      try {
        const marca = await marcaDeCaja(sesion, numero);
        if (marca) marcas.set(numero, marca);
      } catch {
        sinLeer++;
      }
    }
  };
  await Promise.all(Array.from({ length: EN_PARALELO }, trabajador));
  for (const f of filas) f.marca_wms = marcas.get(f.numero) ?? null;
  if (sinLeer > 0) console.error(`[despacho] Marca por contenido: ${sinLeer} de ${numeros.length} cajas sin leer.`);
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

      const sinMarca = [
        ...clientes.filter((f) => f.marca_wms === null && clientePendiente(f)),
        ...propios.filter((f) => f.marca_wms === null && propioPendiente(f)),
      ];
      if (sinMarca.length > 0) {
        await progreso(supabase, id, `Buscando la marca de ${fmtEntero.format(sinMarca.length)} cajas…`);
        await completarMarcas(sesion, sinMarca);
      }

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
