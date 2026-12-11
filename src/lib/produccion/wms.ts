// Solo servidor.

import { z } from "zod";

import type { FilaWmsProductividad } from "@/lib/produccion/calcular";
import { nombreUsuarioWms } from "@/lib/productividad/nombre";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { WmsError, type SesionWms } from "@/lib/wms/cliente";

/**
 * Lecturas del WMS para Producción (F6):
 *  - `producto/distinct_marca`: lista de marcas (strings u objetos con un valor string).
 *  - `indicadores/find_by_productividad`: array plano de filas por (fecha, usuario, tipo).
 * Toda respuesta se valida con Zod; formato inesperado → WMS_ERROR.
 */

/** `limit` que manda la pantalla del WMS. Si llegan esas filas o más, la lectura puede estar cortada. */
export const LIMITE_PRODUCTIVIDAD = 5000;

/* ---------------- Marcas ---------------- */

const MarcasWmsSchema = z.array(
  z.union([z.string(), z.number(), z.null(), z.record(z.string(), z.unknown())]),
);
type MarcaWmsCruda = z.infer<typeof MarcasWmsSchema>[number];

/** Primer valor string de un objeto (`{ v: "AWADA" }` → "AWADA"). */
function valorDeMarca(m: MarcaWmsCruda): string {
  if (m === null) return "";
  if (typeof m === "string") return m;
  if (typeof m === "number") return String(m);
  const valor = Object.values(m).find((v): v is string => typeof v === "string");
  return valor ?? "";
}

/** Normaliza la lista de marcas: trim, sin vacíos, sin repetidos (orden de llegada). Puro. */
export function normalizarMarcas(crudas: readonly MarcaWmsCruda[]): string[] {
  const unicas = new Set<string>();
  for (const m of crudas) {
    const v = valorDeMarca(m).trim();
    if (v !== "") unicas.add(v);
  }
  return [...unicas];
}

/** Marcas del WMS (razón social / marca tal cual, sin vacíos ni repetidos). */
export async function leerMarcasWms(sesion: SesionWms): Promise<string[]> {
  const endpoint = "producto/distinct_marca";
  const cuerpo = await sesion.getJson(endpoint, new URLSearchParams());
  const parsed = MarcasWmsSchema.safeParse(cuerpo);
  if (!parsed.success) {
    throw new WmsError(
      "WMS_ERROR",
      `${endpoint} devolvió un formato inesperado: ${z.prettifyError(parsed.error)}`,
    );
  }
  return normalizarMarcas(parsed.data);
}

/* ---------------- Productividad ---------------- */

const ValorWms = z.union([z.string(), z.number(), z.null()]).optional();

/** Fila cruda (solo los campos que se usan; el resto se descarta). */
const FilaProductividadWmsSchema = z.object({
  fecha: ValorWms,
  usuario_nombre: ValorWms,
  usuario_apellido: ValorWms,
  tipo_proceso: ValorWms,
  unidades: ValorWms,
});
type FilaProductividadWms = z.infer<typeof FilaProductividadWmsSchema>;

const RespuestaProductividadSchema = z.array(FilaProductividadWmsSchema);

const FechaIsoSchema = z.iso.date();

function texto(v: string | number | null | undefined): string {
  return v === null || v === undefined ? "" : String(v).trim();
}

/** 'YYYY-MM-DD' desde ISO (con o sin hora), 'dd/mm/yyyy' o epoch ms; si no se puede → null. */
function fechaWms(v: string | number | null | undefined): string | null {
  let candidata: string | null = null;
  if (typeof v === "number") {
    candidata = Number.isFinite(v) ? hoyArgentina(new Date(v)) : null;
  } else {
    const s = texto(v);
    const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
    const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (iso?.[1]) candidata = iso[1];
    else if (dmy?.[1] && dmy[2] && dmy[3]) {
      candidata = `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    }
  }
  return candidata !== null && FechaIsoSchema.safeParse(candidata).success ? candidata : null;
}

/** Unidades: null/vacío → 0; coma o punto decimal; redondeo a entero ≥ 0; ilegible → null. */
function cantidadWms(v: string | number | null | undefined): number | null {
  const s = texto(v);
  if (s === "") return 0;
  const n = typeof v === "number" ? v : Number(s.replace(",", "."));
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : null;
}

function mapearFila(f: FilaProductividadWms, i: number, contexto: string): FilaWmsProductividad {
  const fecha = fechaWms(f.fecha);
  if (fecha === null) {
    throw new WmsError("WMS_ERROR", `${contexto}: la fila ${i + 1} no tiene una fecha válida.`);
  }
  const tipo = texto(f.tipo_proceso).toUpperCase();
  if (tipo === "") {
    throw new WmsError("WMS_ERROR", `${contexto}: la fila ${i + 1} no tiene tipo de proceso.`);
  }
  const cantidad = cantidadWms(f.unidades);
  if (cantidad === null) {
    throw new WmsError("WMS_ERROR", `${contexto}: la fila ${i + 1} trae unidades ilegibles.`);
  }
  // `usuario_nombre` ya trae el apellido: no se repite.
  const usuario = nombreUsuarioWms(texto(f.usuario_nombre), texto(f.usuario_apellido));
  return { fecha, usuario, tipo_proceso: tipo, cantidad };
}

/**
 * Productividad del WMS en [desde, hasta] para `marca` ("" = todas las marcas = total).
 * Params exactos de la pantalla Indicadores > Productividad. `grupos`: "A,C" (Producción)
 * o un solo grupo ("A" Ropa, "C" Shoes, "B" Materiales) en Productividad del CD.
 */
export async function leerProductividad(
  sesion: SesionWms,
  desde: string,
  hasta: string,
  marca: string,
  grupos = "A,C",
): Promise<FilaWmsProductividad[]> {
  const endpoint = "indicadores/find_by_productividad";
  const contexto = `${endpoint} (grupos ${grupos}, ${marca === "" ? "total" : `marca ${marca}`}, ${desde} a ${hasta})`;
  const params = new URLSearchParams({
    fechaDesde: desde,
    fechaHasta: hasta,
    usuarioId: "",
    value: "TODAS",
    grupos,
    marcas: marca,
    page: "1",
    start: "0",
    limit: String(LIMITE_PRODUCTIVIDAD),
  });

  const cuerpo = await sesion.getJson(endpoint, params);
  const parsed = RespuestaProductividadSchema.safeParse(cuerpo);
  if (!parsed.success) {
    throw new WmsError(
      "WMS_ERROR",
      `${contexto} devolvió un formato inesperado: ${z.prettifyError(parsed.error)}`,
    );
  }
  if (parsed.data.length >= LIMITE_PRODUCTIVIDAD) {
    throw new WmsError(
      "WMS_ERROR",
      `${contexto}: llegaron ${parsed.data.length} filas (límite ${LIMITE_PRODUCTIVIDAD}); la lectura puede estar incompleta. Probá con un rango más corto.`,
    );
  }
  return parsed.data.map((f, i) => mapearFila(f, i, contexto));
}
