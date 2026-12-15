import { z } from "zod";

/**
 * CONTRATO — Status Carga Inicial (módulo "carga_inicial").
 *
 * Réplica de Panel Logístico › Status Carga Inicial (Resumen, Carga Datos, Colecciones), leyendo
 * el WMS por endpoint (sin Agente Local). Avance Plan llega en una fase posterior.
 *
 * Fuentes WMS (verificadas en vivo el 2026-12-14, solo lectura):
 *   Pedidos   GET  carga_inicial/find_all  → [{ carga_inicial_id, numero, curva, tipo, fecha_creacion, estado }]
 *   Detalle   POST carga_inicial/findResumen_byToCSV  form numero=<pedido>, pendiente='', canal=''
 *             → el mismo CSV ("CSV Completo") que bajaba el Agente: ";" con comillas, ISO-8859-1,
 *               columnas Numero; Curva; Fecha creacion; #SKU; Master; Descripcion; Grupo; Origen;
 *               Cod color; Color; Cod talle; Talle; Pedidas; Distribuidas; Pendientes; Stock SP;
 *               Stock; Reservado; Stock Total. 20 a 35 s por pedido.
 *   Se leen todos los pedidos cuyo número es `CI_<MARCA>_<TEMPORADA>[_sufijo]` (los REMA usan
 *   otro formato, "CI- CQ REMA …", y son del módulo Remanentes).
 *
 * Reemplazo por pedido (como el Panel): cada "Actualizar" reemplaza solo los pedidos leídos;
 * los que el WMS ya no lista quedan hasta que alguien los borre ("Borrar archivo").
 *
 * Reglas (iguales al Panel):
 *   - Marca y temporada salen del número: CI_<MARCA>_<TEMP>. CQQ→CQQTQ, CHK→CHEEKY, AWA→AWADA
 *     (otro código tal cual; vacío → "SIN MARCA"); VER→VERANO, INV→INVIERNO (vacío → "SIN TEMPORADA").
 *   - A repartir = Σ por línea de min(pendientes, stock_total); stock_total > 1.000.000 cuenta 0.
 *   - En stock = Σ stock_total (sin deduplicar por SKU, a diferencia de Remanentes).
 *   - curva: trim + mayúsculas, vacía → "SIN CURVA"; grupo vacío → "SIN GRUPO".
 *   - Colecciones: artículo master por colección (= observación). Un SKU BASE%COLORTALLE pertenece a
 *     una colección si el SKU entero o algún prefijo cortado en %, -, _, espacio, . o / es un
 *     artículo de la colección; los artículos que ya traen "%" se comparan con startsWith.
 *
 * Tablas (supabase/migrations/*_carga_inicial.sql):
 *   carga_inicial                        líneas por pedido (RLS por marca, módulo 'carga_inicial')
 *   ingesta_staging_carga_inicial        staging de una ejecución
 *   carga_inicial_plan                   fila única: plan y temporada de seguimiento (Avance Plan)
 *   carga_inicial_articulos_master       artículos por colección (unique observacion + articulo)
 * RPCs:
 *   ingesta_iniciar_carga_inicial() → uuid                 permiso carga_inicial.actualizar
 *   carga_inicial_cargar_lote(id, filas jsonb) → int
 *   carga_inicial_confirmar(id, esperadas jsonb)           reemplaza los pedidos presentes en staging
 *   carga_inicial_lineas(p_marcas uuid[]) → jsonb          líneas compactas para Resumen y Colecciones
 *   carga_inicial_eliminar_pedido(p_numero text) → int     permiso carga_inicial.eliminar
 *   carga_inicial_guardar_plan(...), carga_inicial_guardar_temporada(text)   permiso carga_inicial.datos
 *   carga_inicial_agregar_articulos(p_observacion, p_fecha, p_articulos text[]) → int, carga_inicial_borrar_coleccion(text)
 */

/* ---------------- Constantes ---------------- */

export const MARCA_DE_CODIGO: Readonly<Record<string, string>> = { CQQ: "CQQTQ", CHK: "CHEEKY", AWA: "AWADA" };
export const TEMPORADA_DE_CODIGO: Readonly<Record<string, string>> = { VER: "VERANO", INV: "INVIERNO" };
export const STOCK_MAX_VALIDO = 1_000_000;
/** Orden fijo de curvas en las tablas; las desconocidas van al final. */
export const ORDEN_CURVAS = ["ADELANTO", "1RA ETAPA", "SEGUNDA ETAPA"] as const;
export const TEMPORADAS_PLAN = ["VERANO", "INVIERNO"] as const;
export const TemporadaPlanSchema = z.enum(TEMPORADAS_PLAN);
export type TemporadaPlan = z.infer<typeof TemporadaPlanSchema>;

/** Pedidos de Carga Inicial que se leen: CI_<MARCA>_<TEMP>[_sufijo]. */
export const PATRON_PEDIDO_CI = /^CI_[A-Z0-9]+_[A-Z0-9]+(?:_[A-Z0-9]+)*$/i;

/* ---------------- Fila de carga (snake_case = columnas de staging) ---------------- */

const texto = z.string().nullable();
const entero = z.number().int();

export const FilaCargaInicialSchema = z.object({
  numero: z.string().min(1),
  curva: texto,
  /** ISO con zona AR ("2026-07-30T02:00:28-03:00") o null. */
  fecha_creacion: texto,
  sku: texto,
  master: texto,
  descripcion: texto,
  grupo: texto,
  origen: texto,
  cod_color: texto,
  color: texto,
  cod_talle: texto,
  talle: texto,
  pedidas: entero,
  distribuidas: entero,
  pendientes: entero,
  stock_sp: entero,
  stock: entero,
  reservado: entero,
  stock_total: entero,
});
export type FilaCargaInicial = z.infer<typeof FilaCargaInicialSchema>;

/* ---------------- Lectura: GET /api/carga-inicial/resumen ---------------- */

const Metricas = {
  pedidas: entero,
  distribuidas: entero,
  aRepartir: entero,
  stock: entero,
};

/** Agregado por marca · curva · grupo · temporada (la UI filtra y consolida). */
export const FilaResumenCISchema = z.object({
  marca: z.string(),
  curva: z.string(),
  grupo: z.string(),
  temporada: z.string(),
  ...Metricas,
});
export type FilaResumenCI = z.infer<typeof FilaResumenCISchema>;

/** Totales por pedido ("archivo"), orden alfabético. */
export const ArchivoCISchema = z.object({
  archivo: z.string(),
  marca: z.string(),
  temporada: z.string(),
  ...Metricas,
});
export type ArchivoCI = z.infer<typeof ArchivoCISchema>;

export const ResumenCIResponseSchema = z.object({
  /** Fin de la última actualización OK (null si nunca). */
  actualizadoEn: z.iso.datetime({ offset: true }).nullable(),
  filas: z.array(FilaResumenCISchema),
  archivos: z.array(ArchivoCISchema),
  /** El usuario puede borrar pedidos (carga_inicial.eliminar). */
  puedeEliminar: z.boolean(),
});
export type ResumenCIResponse = z.infer<typeof ResumenCIResponseSchema>;

/* ---------------- Lectura: GET /api/carga-inicial/colecciones ---------------- */

export const FilaColeccionSchema = z.object({
  coleccion: z.string(),
  marca: z.string(),
  curva: z.string(),
  grupo: z.string(),
  temporada: z.string(),
  ...Metricas,
});
export type FilaColeccion = z.infer<typeof FilaColeccionSchema>;

export const ColeccionesResponseSchema = z.object({
  actualizadoEn: z.iso.datetime({ offset: true }).nullable(),
  filas: z.array(FilaColeccionSchema),
  /** Cantidad de artículos master por colección (incluye colecciones sin coincidencias). */
  articulosPorColeccion: z.record(z.string(), z.number().int().nonnegative()),
});
export type ColeccionesResponse = z.infer<typeof ColeccionesResponseSchema>;

/* ---------------- Carga Datos: plan y temporada ---------------- */

const fecha = z.iso.date();

export const PlanCISchema = z.object({
  fechaInicio: fecha,
  fechaFin: fecha,
  totalAProcesar: z.number().nonnegative(),
  procesoInicial: z.number().nonnegative(),
});
export type PlanCI = z.infer<typeof PlanCISchema>;

/** PUT /api/carga-inicial/plan */
export const GuardarPlanBodySchema = PlanCISchema.refine((p) => p.fechaFin >= p.fechaInicio, {
  message: "La fecha de fin no puede ser anterior a la de inicio.",
  path: ["fechaFin"],
});

/** PUT /api/carga-inicial/plan/temporada */
export const GuardarTemporadaBodySchema = z.object({ temporada: TemporadaPlanSchema });

/** GET /api/carga-inicial/plan */
export const PlanCIResponseSchema = z.object({
  /** null = todavía no se cargó el plan. */
  plan: PlanCISchema.nullable(),
  temporada: TemporadaPlanSchema,
  actualizadoEn: z.iso.datetime({ offset: true }).nullable(),
  puedeEditar: z.boolean(),
});
export type PlanCIResponse = z.infer<typeof PlanCIResponseSchema>;

/* ---------------- Carga Datos: artículos master por colección ---------------- */

export const ColeccionArticulosSchema = z.object({
  observacion: z.string(),
  /** La menor fecha de la colección. */
  fecha: fecha,
  articulos: z.array(z.string()),
});
export type ColeccionArticulos = z.infer<typeof ColeccionArticulosSchema>;

/** GET /api/carga-inicial/articulos-master */
export const ArticulosMasterResponseSchema = z.object({
  colecciones: z.array(ColeccionArticulosSchema),
  puedeEditar: z.boolean(),
});
export type ArticulosMasterResponse = z.infer<typeof ArticulosMasterResponseSchema>;

/** POST /api/carga-inicial/articulos-master → { agregados } */
export const AgregarArticulosBodySchema = z.object({
  observacion: z.string().trim().min(1, "Falta el nombre de la colección.").max(200),
  fecha: fecha,
  /** Un artículo por elemento; se recortan, pasan a mayúsculas y se deduplican en el servidor. */
  articulos: z.array(z.string()).min(1, "Pegá al menos un artículo.").max(5000),
});
export type AgregarArticulosBody = z.infer<typeof AgregarArticulosBodySchema>;
export const AgregarArticulosResponseSchema = z.object({ agregados: z.number().int().nonnegative() });

/** DELETE /api/carga-inicial/articulos-master?observacion=… → { borrados } */
export const BorrarColeccionResponseSchema = z.object({ borrados: z.number().int().nonnegative() });

/** DELETE /api/carga-inicial/pedidos?numero=… → { borradas } (líneas) */
export const BorrarPedidoResponseSchema = z.object({ borradas: z.number().int().nonnegative() });

/* ---------------- Endpoints, permisos y query keys ---------------- */

export const CARGA_INICIAL_API = {
  /** POST (sin body) → `Ejecucion` o `IngestaError`. */
  actualizar: "/api/ingesta/carga_inicial",
  /** GET `EstadoIngestaResponse`. */
  estado: "/api/ingesta/carga_inicial/estado",
  /** GET `[?marca=]` → `ResumenCIResponse`. */
  resumen: "/api/carga-inicial/resumen",
  /** GET `[?marca=]` → `ColeccionesResponse`. */
  colecciones: "/api/carga-inicial/colecciones",
  /** GET `PlanCIResponse`; PUT `GuardarPlanBody` → `PlanCIResponse`. */
  plan: "/api/carga-inicial/plan",
  /** PUT `GuardarTemporadaBody` → `PlanCIResponse`. */
  temporada: "/api/carga-inicial/plan/temporada",
  /** GET `ArticulosMasterResponse`; POST `AgregarArticulosBody`; DELETE `?observacion=`. */
  articulos: "/api/carga-inicial/articulos-master",
  /** DELETE `?numero=` → `BorrarPedidoResponse`. */
  pedidos: "/api/carga-inicial/pedidos",
} as const;

/** Lo que depende de la foto cuelga de ["datos","carga_inicial",…] (lo invalida "Actualizar"). */
export const cargaInicialKeys = {
  resumen: (marca: string) => ["datos", "carga_inicial", "resumen", marca] as const,
  colecciones: (marca: string) => ["datos", "carga_inicial", "colecciones", marca] as const,
  plan: () => ["carga_inicial", "plan"] as const,
  articulos: () => ["carga_inicial", "articulos"] as const,
};
