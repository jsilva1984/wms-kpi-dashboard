import { z } from "zod";

/**
 * CONTRATO — Avance Plan de Status Carga Inicial y Status Remanentes, y feriados (maestro: los edita
 * solo un admin desde Administración › Maestros).
 *
 * Réplica de /api/{carga-inicial,remanentes}/avance del Panel Logístico (doc §4.4 y §5.4):
 *   paraProcesar       = totalAProcesar − procesoInicial
 *   diasHabilesPlan    = días hábiles (lun–vie, sin feriados) entre inicio y fin, inclusive
 *   necesidadPorDia    = paraProcesar / diasHabilesPlan
 *   hasta              = min(hoy AR, fin)
 *   produccionActual   = Σ producción de días HÁBILES en [inicio, hasta] / días hábiles en [inicio, hasta]
 *   diferencia         = necesidadPorDia − produccionActual      (≥ 0 verde, < 0 rojo en la UI)
 *   diasHabilesTransc. = días hábiles en [inicio, hoy AR]
 *   avanceIdeal        = diasHabilesTranscurridos × necesidadPorDia
 *   avanceReal         = Σ producción de TODOS los días en [inicio, hoy AR]
 *   pctAvance          = avanceReal / totalAProcesar × 100
 *   unidadesPendientes = avanceIdeal − avanceReal                (> 0 rojo, ≤ 0 verde)
 * Diferencia con el Panel: "hoy" es la fecha de Argentina (el Panel usaba UTC y de 21 a 24 h contaba
 * un día hábil de más).
 *
 * Producción (tabla productividad_cd, "foto del día siguiente": llega hasta ayer):
 *   Carga Inicial = tipo_proceso CARGA INICIAL; Remanentes = SEPARACION + DEVOLUCIONES.
 *   Solo Ropa y Shoes (grupos A y C, como el Excel que cargaba el Panel), todas las marcas.
 *
 * Total a procesar:
 *   Carga Inicial: el del plan (Carga Datos).
 *   Remanentes:    Σ pedidas de los archivos remanentes NO ocultos × target / 100.
 * Carga Inicial además muestra los archivos de la temporada del plan: pedidos CI_CHK_VER / CI_CHK_INV
 * (con o sin sufijo) cuya temporada coincide con la elegida.
 */

const fecha = z.iso.date();
const num = z.number();

export const TablaAvanceSchema = z.object({
  totalAProcesar: num,
  procesoInicial: num,
  paraProcesar: num,
  diasHabilesPlan: z.number().int(),
  necesidadPorDia: num,
  produccionActual: num,
  diferencia: num,
});
export type TablaAvance = z.infer<typeof TablaAvanceSchema>;

export const TarjetasAvanceSchema = z.object({
  fechaInicio: fecha,
  fechaFin: fecha,
  diasHabilesTranscurridos: z.number().int(),
  avanceIdeal: num,
  avanceReal: num,
  pctAvance: num,
  unidadesPendientes: num,
});
export type TarjetasAvance = z.infer<typeof TarjetasAvanceSchema>;

/** Producción diaria del rango del plan (para el gráfico). */
export const DiaProduccionSchema = z.object({ fecha, unidades: num, habil: z.boolean() });
export type DiaProduccion = z.infer<typeof DiaProduccionSchema>;

export const ArchivosTemporadaSchema = z.object({
  temporada: z.enum(["VERANO", "INVIERNO"]),
  cantidadArchivos: z.number().int(),
  pedidas: num,
  distribuidas: num,
  pendientes: num,
  pctDistribuido: num,
});
export type ArchivosTemporada = z.infer<typeof ArchivosTemporadaSchema>;

const Comun = {
  /** null = todavía no se cargó el plan (la UI manda a Carga Datos). */
  tabla: TablaAvanceSchema.nullable(),
  tarjetas: TarjetasAvanceSchema.nullable(),
  produccionPorDia: z.array(DiaProduccionSchema),
  /** Hoy en Argentina (YYYY-MM-DD). */
  hoy: fecha,
  /** Último día con productividad cargada (o null): la producción llega hasta ayer. */
  ultimoDiaProduccion: fecha.nullable(),
};

/** GET /api/carga-inicial/avance */
export const AvanceCIResponseSchema = z.object({
  ...Comun,
  archivos: ArchivosTemporadaSchema.nullable(),
});
export type AvanceCIResponse = z.infer<typeof AvanceCIResponseSchema>;

/** GET /api/remanentes/avance */
export const AvanceRemResponseSchema = z.object({
  ...Comun,
  /** Σ pedidas de archivos remanentes visibles y target % del plan (para explicar el total). */
  pedidasVisibles: num.nullable(),
  target: num.nullable(),
  archivosOcultos: z.array(z.string()),
});
export type AvanceRemResponse = z.infer<typeof AvanceRemResponseSchema>;

/* ---------------- Feriados ---------------- */

export const FeriadoSchema = z.object({ fecha, descripcion: z.string().nullable() });
export type Feriado = z.infer<typeof FeriadoSchema>;

/** GET /api/feriados */
export const FeriadosResponseSchema = z.object({ feriados: z.array(FeriadoSchema), puedeEditar: z.boolean() });
export type FeriadosResponse = z.infer<typeof FeriadosResponseSchema>;

/** POST /api/feriados → FeriadosResponse */
export const AgregarFeriadoBodySchema = z.object({
  fecha,
  descripcion: z.string().trim().max(120).optional(),
});
export type AgregarFeriadoBody = z.infer<typeof AgregarFeriadoBodySchema>;

/* ---------------- Endpoints y keys ---------------- */

export const AVANCE_API = {
  carga_inicial: "/api/carga-inicial/avance",
  remanentes: "/api/remanentes/avance",
  /** GET `FeriadosResponse`; POST `AgregarFeriadoBody`; DELETE `?fecha=` → `FeriadosResponse`. */
  feriados: "/api/feriados",
} as const;

/** Avance depende de la foto del módulo (["datos", modulo, …]), del plan y de los feriados. */
export const avanceKeys = {
  carga_inicial: () => ["datos", "carga_inicial", "avance"] as const,
  remanentes: () => ["datos", "remanentes", "avance"] as const,
  feriados: () => ["feriados"] as const,
};
