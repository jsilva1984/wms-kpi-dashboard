// Solo servidor.

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { fmtEntero } from "@/lib/format";
import { cargarTabla, correrEjecucion, IngestaFalla, progreso } from "@/lib/ingesta/ejecutar";
import { expandirExcel } from "@/lib/productividad/excel";
import { leerTramoProductividad, type ProgresoLectura } from "@/lib/productividad/wms";
import { abrirSesionWms } from "@/lib/wms/cliente";
import type { Ejecucion } from "@/schemas/ingesta/ingesta";
import {
  FilaProductividadCdSchema,
  type FilaProductividadCd,
  type ImportarExcelBody,
  type TramoProductividad,
} from "@/schemas/productividad/productividad";

export { expandirExcel } from "@/lib/productividad/excel";

/**
 * Ingesta de Productividad del CD (módulo "productividad"):
 *  - WMS: ingesta_iniciar_productividad(desde, hasta, 'wms') → login → marcas → Ropa / Shoes /
 *    Materiales × (total + cada marca) → staging `productividad_cd` → ingesta_confirmar.
 *    0 filas es válido (días sin actividad quedan "fotografiados").
 *  - Excel: mismo ciclo con origen 'excel' y las filas del archivo (reemplaza marca + fecha + artículo).
 * Errores: mapeo y `ingesta_fallar` de `correrEjecucion` (+ YA_CARGADO → 409).
 */

/** Cada cuántas consultas terminadas se actualiza el paso visible (además de la última). */
const PROGRESO_CADA = 5;

/** Valida una fila de carga contra el contrato; si no cumple → ERROR_INTERNO (no se guarda nada). */
function validarFila(fila: FilaProductividadCd, ejecucionId: string): FilaProductividadCd {
  const parsed = FilaProductividadCdSchema.safeParse(fila);
  if (!parsed.success) {
    console.error("[ingesta] Fila de productividad del CD inválida:", z.prettifyError(parsed.error));
    throw new IngestaFalla(500, {
      error: "ERROR_INTERNO",
      mensaje: `Una fila de productividad (${fila.fecha}, ${fila.usuario}, ${fila.tipo_proceso}, ${fila.articulo}) no cumple el contrato: no se guardó nada.`,
      ejecucionId,
    });
  }
  return parsed.data;
}

/** Valida y carga en staging; devuelve las filas esperadas para `ingesta_confirmar`. */
async function guardar(
  supabase: SupabaseClient,
  id: string,
  crudas: readonly FilaProductividadCd[],
): Promise<Record<string, number>> {
  const filas = crudas.map((f) => validarFila(f, id));
  await progreso(supabase, id, `Guardando ${fmtEntero.format(filas.length)} filas…`);
  if (filas.length > 0) await cargarTabla(supabase, id, "productividad_cd", filas);
  return { productividad_cd: filas.length };
}

/**
 * Lee del WMS un tramo de días cerrados y pendientes (≤ DIAS_POR_TRAMO_MAX; lo valida la RPC)
 * y lo "fotografía". Devuelve la `Ejecucion` final o lanza `IngestaFalla`.
 */
export async function ejecutarActualizacionProductividad(
  supabase: SupabaseClient,
  tramo: TramoProductividad,
): Promise<Ejecucion> {
  const { desde, hasta } = tramo;
  return correrEjecucion(
    supabase,
    {
      rpc: "ingesta_iniciar_productividad",
      args: { p_desde: desde, p_hasta: hasta, p_origen: "wms" },
    },
    async (id) => {
      await progreso(supabase, id, "Entrando al WMS…");
      const sesion = await abrirSesionWms();

      // Avance best effort (no se espera: no frena la lectura).
      const pasoLectura = (p: ProgresoLectura): string =>
        `Leyendo productividad de ${fmtEntero.format(p.marcas)} marcas (Ropa, Shoes y Materiales)…` +
        (p.hechas > 0 ? ` ${fmtEntero.format(p.hechas)} de ${fmtEntero.format(p.total)} consultas` : "");
      const onProgreso = (p: ProgresoLectura): void => {
        if (p.hechas === 0 || p.hechas % PROGRESO_CADA === 0 || p.hechas === p.total) {
          void progreso(supabase, id, pasoLectura(p));
        }
      };

      const filas = await leerTramoProductividad(sesion, desde, hasta, onProgreso);
      return guardar(supabase, id, filas);
    },
  );
}

/**
 * Importa el Excel histórico (formato compacto ya validado con `ImportarExcelBodySchema`).
 * La ruta valida antes con `expandirExcel` (400 DATOS_INVALIDOS); si igual llega un body
 * inválido → ERROR_INTERNO sin iniciar ejecución.
 */
export async function ejecutarImportacionExcel(
  supabase: SupabaseClient,
  body: ImportarExcelBody,
): Promise<Ejecucion> {
  const expandido = expandirExcel(body);
  if (!expandido.ok) {
    throw new IngestaFalla(500, { error: "ERROR_INTERNO", mensaje: expandido.mensaje });
  }
  const { filas, desde, hasta } = expandido;
  return correrEjecucion(
    supabase,
    {
      rpc: "ingesta_iniciar_productividad",
      args: { p_desde: desde, p_hasta: hasta, p_origen: "excel" },
    },
    async (id) => {
      await progreso(supabase, id, `Importando ${body.archivo}…`);
      return guardar(supabase, id, filas);
    },
  );
}
