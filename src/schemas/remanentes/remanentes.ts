import { z } from "zod";

/**
 * CONTRATO — Status Remanentes (módulo "remanentes").
 *
 * Réplica de Panel Logístico › Status Remanentes (Resumen y Carga Datos), leyendo el WMS por
 * endpoint (sin Agente Local). Avance Plan llega en una fase posterior.
 *
 * Fuentes WMS (las mismas que Carga Inicial, verificadas el 2026-12-14):
 *   Pedidos  GET  carga_inicial/find_all
 *   Detalle  POST carga_inicial/findResumen_byToCSV  (numero=<pedido>, SIN "Fecha desde": el filtro por
 *            defecto de la pantalla, hoy − 6 meses, deja afuera los pedidos viejos)
 *   Se leen los pedidos cuyo nombre tiene el token REMA (ej. "CI- CQ REMA INV PRENDAS 28-10 - 1316")
 *   más los cargados a mano en Carga Datos (comparando sin mayúsculas ni espacios repetidos).
 *
 * Reemplazo por pedido (como el Panel): los pedidos que el WMS ya no lista quedan hasta que se borren.
 *
 * Reglas (iguales al Panel, lib/remanentesHelpers.ts):
 *   - Tokens del nombre (split por no alfanuméricos, mayúsculas): CQ→CQQTQ, CHK→CHEEKY, AW→AWADA
 *     (gana el último; sin token → "SIN MARCA"); VER→VERANO, INV→INVIERNO ("SIN TEMPORADA").
 *   - Cuenta como remanente si tiene el token REMA o figura en los archivos manuales; el resto se ignora.
 *   - Stock deduplicado por SKU (el archivo repite el stock en cada fila del SKU):
 *       stockReal(sku) = stock_total de la primera aparición del SKU entre filas remanentes (tope 1M → 0);
 *       a repartir de cada fila = min(pendientes, stockReal(sku)) (en todas las filas del SKU);
 *       en stock suma stockReal una sola vez por SKU; fila sin SKU suma su stock_total (con tope).
 *   - Archivos ocultos: no se ven (salvo "ver ocultos") y no cuentan en Avance Plan; siguen en la base.
 *
 * Tablas (supabase/migrations/*_remanentes.sql):
 *   remanentes (mismas columnas que carga_inicial; RLS por marca), ingesta_staging_remanentes,
 *   remanentes_archivos_manuales (archivo unique, nota), remanentes_archivos_ocultos (archivo PK),
 *   remanentes_plan (fila única: fechas, proceso inicial, target %).
 */

/* ---------------- Constantes ---------------- */

export const MARCA_DE_TOKEN: Readonly<Record<string, string>> = { CQ: "CQQTQ", CHK: "CHEEKY", AW: "AWADA" };
export const TEMPORADA_DE_TOKEN: Readonly<Record<string, string>> = { VER: "VERANO", INV: "INVIERNO" };

/* ---------------- Resumen: GET /api/remanentes/resumen ---------------- */

const entero = z.number().int();
const Metricas = { pedidas: entero, distribuidas: entero, aRepartir: entero, stock: entero };

/** Agregado por marca · archivo · grupo · temporada (solo archivos remanentes). */
export const FilaResumenRemSchema = z.object({
  marca: z.string(),
  archivo: z.string(),
  grupo: z.string(),
  temporada: z.string(),
  ...Metricas,
});
export type FilaResumenRem = z.infer<typeof FilaResumenRemSchema>;

export const ResumenRemResponseSchema = z.object({
  actualizadoEn: z.iso.datetime({ offset: true }).nullable(),
  filas: z.array(FilaResumenRemSchema),
  /** Archivos ocultos (de los presentes en `filas`); la UI los esconde salvo "Ver ocultos". */
  ocultos: z.array(z.string()),
  puedeEliminar: z.boolean(),
  puedeOcultar: z.boolean(),
});
export type ResumenRemResponse = z.infer<typeof ResumenRemResponseSchema>;

/** POST/DELETE /api/remanentes/ocultos — body { archivo } → { ok: true } */
export const ArchivoBodySchema = z.object({ archivo: z.string().trim().min(1).max(300) });

/* ---------------- Carga Datos: archivos manuales ---------------- */

export const ArchivoManualSchema = z.object({
  id: z.number().int(),
  archivo: z.string(),
  nota: z.string().nullable(),
  creadoEn: z.iso.datetime({ offset: true }),
  /** Hay líneas de este archivo en la base (ya se leyó del WMS). */
  conDatos: z.boolean(),
});
export type ArchivoManual = z.infer<typeof ArchivoManualSchema>;

/** GET /api/remanentes/manuales (orden: más nuevos primero) */
export const ManualesResponseSchema = z.object({
  archivos: z.array(ArchivoManualSchema),
  puedeEditar: z.boolean(),
});
export type ManualesResponse = z.infer<typeof ManualesResponseSchema>;

/** POST /api/remanentes/manuales — un nombre por elemento (con espacios: se separan solo por línea). */
export const AgregarManualesBodySchema = z.object({
  archivos: z.array(z.string()).min(1, "Pegá al menos un nombre de archivo.").max(500),
  nota: z.string().trim().max(500).optional(),
});
export type AgregarManualesBody = z.infer<typeof AgregarManualesBodySchema>;
export const AgregarManualesResponseSchema = z.object({ agregados: z.number().int().nonnegative() });

/* ---------------- Carga Datos: plan ---------------- */

const fecha = z.iso.date();

export const PlanRemSchema = z.object({
  fechaInicio: fecha,
  fechaFin: fecha,
  procesoInicial: z.number().nonnegative(),
  /** % sobre las unidades pedidas de los archivos visibles (puede superar 100). */
  target: z.number().nonnegative(),
});
export type PlanRem = z.infer<typeof PlanRemSchema>;

export const GuardarPlanRemBodySchema = PlanRemSchema.refine((p) => p.fechaFin >= p.fechaInicio, {
  message: "La fecha de fin no puede ser anterior a la de inicio.",
  path: ["fechaFin"],
});

export const PlanRemResponseSchema = z.object({
  plan: PlanRemSchema.nullable(),
  actualizadoEn: z.iso.datetime({ offset: true }).nullable(),
  puedeEditar: z.boolean(),
});
export type PlanRemResponse = z.infer<typeof PlanRemResponseSchema>;

/** DELETE /api/remanentes/pedidos?numero=… → { borradas } */
export const BorrarPedidoRemResponseSchema = z.object({ borradas: z.number().int().nonnegative() });

/* ---------------- Endpoints y query keys ---------------- */

export const REMANENTES_API = {
  /** POST (sin body) → `Ejecucion` o `IngestaError`. */
  actualizar: "/api/ingesta/remanentes",
  estado: "/api/ingesta/remanentes/estado",
  /** GET `[?marca=]` → `ResumenRemResponse`. */
  resumen: "/api/remanentes/resumen",
  /** POST / DELETE `ArchivoBody` → `{ ok: true }`. */
  ocultos: "/api/remanentes/ocultos",
  /** GET `ManualesResponse`; POST `AgregarManualesBody` → `{ agregados }`; DELETE `?id=` → `{ ok: true }`. */
  manuales: "/api/remanentes/manuales",
  /** GET `PlanRemResponse`; PUT `GuardarPlanRemBody` → `PlanRemResponse`. */
  plan: "/api/remanentes/plan",
  /** DELETE `?numero=` → `BorrarPedidoRemResponse`. */
  pedidos: "/api/remanentes/pedidos",
} as const;

export const remanentesKeys = {
  resumen: (marca: string) => ["datos", "remanentes", "resumen", marca] as const,
  manuales: () => ["remanentes", "manuales"] as const,
  plan: () => ["remanentes", "plan"] as const,
};
