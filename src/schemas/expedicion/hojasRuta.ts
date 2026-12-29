import { z } from "zod";

import { InterlocalSchema, LocalSchema } from "@/schemas/expedicion/interlocales";

/**
 * CONTRATO — Expedición › Hoja de Ruta e Histórico Despachados (doc §4.5 y §4.6). No escribe en el WMS.
 *
 * Una hoja junta, para un local y una fecha, interlocales y guías del WMS. Reglas (mockup aprobado el 28/12/2026):
 *  - Disponibles de un local: interlocales `pendiente` con ese destino + guías activas de ese cliente que no están en otra
 *    hoja y no tienen el COT aprobado (DP_COT_OK).
 *  - La lista de locales mira las guías de los últimos DIAS_RECIENTES días (los interlocales, todos). Las guías más viejas
 *    solo aparecen al abrir el local, con `reciente: false` y sin tildar.
 *  - Bultos de una guía: producto e insumos según su packing list. Si no es PROPIO no se separan: van todos como producto.
 *  - Una guía PROPIO sin separar (`sinSeparar`) deja guardar la hoja, pero no imprimirla.
 *  - Imprimir la hoja = la mercadería salió: sus interlocales pasan a `despachado`. Se puede reimprimir.
 *  - Modificar una hoja impresa la vuelve a dejar `borrador` (el papel ya no coincide): hay que imprimirla de nuevo.
 *  - Anular libera los envíos. Los de una hoja anulada se siguen viendo en su detalle.
 *  - `bloqueo` (lo calcula la base): no se modifica ni se anula si alguna guía tiene el COT aprobado, o es de Outlet
 *    Fábrica (1254) y la fecha de la hoja llega hasta el próximo día hábil (lun-vie, sin feriados).
 *  - El código de barras de la hoja es Code128 con `HDR-<id>`.
 */

export const DIAS_RECIENTES = 30;
export const MAX_ENVIOS_HOJA = 300;
/** Hojas creadas: se muestran las últimas. */
export const MAX_HOJAS = 300;
export const MAX_DIAS_HISTORICO = 366;

export const codigoHoja = (id: number): string => `HDR-${id}`;

const entero = z.number().int().min(0);
const id = z.number().int().positive();
const version = z.number().int().positive();
const instante = z.iso.datetime({ offset: true });

export const TipoEnvioHojaSchema = z.enum(["interlocal", "guia"]);
export type TipoEnvioHoja = z.infer<typeof TipoEnvioHojaSchema>;

export const EnvioSchema = z.object({
  tipo: TipoEnvioHojaSchema,
  /** Interlocal: su id. Guía: su cab_id del WMS. */
  id,
  /** N° de movimiento o de guía. */
  referencia: z.string(),
  /** Interlocal: "33000 CASA CENTRAL". Guía: "CD". */
  origen: z.string(),
  /** Interlocal: su marca (o null). Guía: su tipo (PROPIO, FRANQUICIA…). */
  detalle: z.string().nullable(),
  observaciones: z.string().nullable(),
  producto: entero,
  insumos: entero,
  /** Guía PROPIO cuyo packing list falta leer: todos sus bultos figuran como producto. */
  sinSeparar: z.boolean(),
  creadoEn: instante,
  reciente: z.boolean(),
  /** Ya está en la hoja que se está modificando. */
  incluido: z.boolean(),
});
export type Envio = z.infer<typeof EnvioSchema>;

/** Clave única de un envío dentro de una hoja. */
export const claveEnvio = (e: Pick<Envio, "tipo" | "id">): string => `${e.tipo}:${e.id}`;

export const LocalPendienteSchema = LocalSchema.extend({
  /** Grupos de clientes que rigen hoy (con el temporal activo). Vacío = sin grupo. */
  grupos: z.array(z.string()),
  envios: entero,
  bultos: entero,
});
export type LocalPendiente = z.infer<typeof LocalPendienteSchema>;

export const EstadoHojaSchema = z.enum(["borrador", "impresa", "anulada"]);
export type EstadoHoja = z.infer<typeof EstadoHojaSchema>;
export const ETIQUETA_ESTADO_HOJA: Record<EstadoHoja, string> = {
  borrador: "Sin imprimir",
  impresa: "Impresa",
  anulada: "Anulada",
};

export const HojaSchema = z.object({
  id,
  /** Sube en cada cambio: se manda al modificar, imprimir o anular. */
  version,
  fecha: z.iso.date(),
  local: LocalSchema,
  estado: EstadoHojaSchema,
  envios: entero,
  bultos: entero,
  transporte: z.string().nullable(),
  patente: z.string().nullable(),
  chofer: z.string().nullable(),
  creadaPor: z.string().nullable(),
  creadaEn: instante,
  impresaPor: z.string().nullable(),
  impresaEn: instante.nullable(),
  /** Por qué no se puede modificar ni anular; null = se puede (salvo anulada). */
  bloqueo: z.string().nullable(),
});
export type Hoja = z.infer<typeof HojaSchema>;

/** GET /api/expedicion/hojas-ruta — locales ordenados por código y hojas más nuevas primero (hasta MAX_HOJAS). */
export const HojasResponseSchema = z.object({
  locales: z.array(LocalPendienteSchema),
  hojas: z.array(HojaSchema),
  /** Última lectura de guías del WMS; null = nunca. Se actualiza con GUIAS_API.actualizar. */
  actualizadoEn: instante.nullable(),
});
export type HojasResponse = z.infer<typeof HojasResponseSchema>;

const codigoLocal = z.string().trim().min(1, "Elegí el local.").max(20);

/** GET disponibles?local=1017[&hoja=12] — con `hoja` suma los envíos de esa hoja (`incluido: true`). */
export const DisponiblesQuerySchema = z.object({ local: codigoLocal, hoja: z.coerce.number().int().positive().optional() });
export const DisponiblesResponseSchema = z.object({
  local: LocalSchema,
  grupos: z.array(z.string()),
  /** Interlocales primero y después guías; dentro de cada uno, los más viejos primero. */
  envios: z.array(EnvioSchema),
});
export type DisponiblesResponse = z.infer<typeof DisponiblesResponseSchema>;

/** GET hojas-ruta/[id] — para ver e imprimir. Envíos en el orden de la hoja. */
export const DetalleHojaResponseSchema = z.object({ hoja: HojaSchema, envios: z.array(EnvioSchema) });
export type DetalleHojaResponse = z.infer<typeof DetalleHojaResponseSchema>;

const opcional = (nombre: string) =>
  z
    .string()
    .trim()
    .max(80, `${nombre}: hasta 80 caracteres.`)
    .nullable()
    .transform((v) => v || null);

export const GuardarHojaBodySchema = z.object({
  /** Al modificar tiene que ser el mismo local. */
  local: codigoLocal,
  fecha: z.iso.date("Falta la fecha."),
  transporte: opcional("Transporte"),
  patente: opcional("Patente"),
  chofer: opcional("Chofer"),
  envios: z
    .array(z.object({ tipo: TipoEnvioHojaSchema, id }))
    .min(1, "Elegí al menos un envío.")
    .max(MAX_ENVIOS_HOJA, `Hasta ${MAX_ENVIOS_HOJA} envíos por hoja.`)
    .refine((v) => new Set(v.map(claveEnvio)).size === v.length, "Hay un envío repetido."),
});
export type GuardarHojaBody = z.infer<typeof GuardarHojaBodySchema>;

/** POST hojas-ruta (alta) → { id, version }. PUT hojas-ruta/[id] → igual. */
export const ModificarHojaBodySchema = z.object({ version, datos: GuardarHojaBodySchema });
export const GuardarHojaResponseSchema = z.object({ id, version });
export type GuardarHojaResponse = z.infer<typeof GuardarHojaResponseSchema>;

/** POST hojas-ruta/[id]/imprimir (primera impresión o reimpresión) y POST hojas-ruta/[id]/anular → { ok: true }. */
export const VersionHojaBodySchema = z.object({ version });
export const OkHojaResponseSchema = z.object({ ok: z.literal(true) });

/* ---------------- Histórico Despachados (permiso expedicion.historico_despachados) ---------------- */

export const InterlocalDespachadoSchema = InterlocalSchema.omit({ version: true, automatico: true }).extend({
  /** Hoja en la que salió; null en datos viejos del Panel. */
  hoja: z.object({ id, impresaEn: instante.nullable() }).nullable(),
});
export type InterlocalDespachado = z.infer<typeof InterlocalDespachadoSchema>;

/** GET /api/expedicion/despachados?desde=&hasta= — por fecha del interlocal, los más nuevos primero. */
export const DespachadosQuerySchema = z
  .object({ desde: z.iso.date("Falta la fecha desde."), hasta: z.iso.date("Falta la fecha hasta.") })
  .refine((q) => q.desde <= q.hasta, "La fecha desde es posterior a la fecha hasta.")
  .refine(
    (q) => (Date.parse(q.hasta) - Date.parse(q.desde)) / 86_400_000 <= MAX_DIAS_HISTORICO,
    `Elegí un rango de hasta ${MAX_DIAS_HISTORICO} días.`,
  );
export const DespachadosResponseSchema = z.object({ interlocales: z.array(InterlocalDespachadoSchema) });
export type DespachadosResponse = z.infer<typeof DespachadosResponseSchema>;

/** CONFLICTO: otro usuario la cambió o tomó un envío, está bloqueada, anulada o falta separar bultos. */
export const ErrorHojasSchema = z.object({
  error: z.enum(["NO_AUTENTICADO", "SIN_PERMISO", "INVALIDO", "NO_ENCONTRADO", "CONFLICTO", "ERROR"]),
  mensaje: z.string(),
});

export const HOJAS_API = {
  base: "/api/expedicion/hojas-ruta",
  disponibles: "/api/expedicion/hojas-ruta/disponibles",
  una: (n: number) => `/api/expedicion/hojas-ruta/${n}`,
  imprimir: (n: number) => `/api/expedicion/hojas-ruta/${n}/imprimir`,
  anular: (n: number) => `/api/expedicion/hojas-ruta/${n}/anular`,
  despachados: "/api/expedicion/despachados",
};
export const hojasKeys = {
  todo: ["expedicion", "hojas-ruta"] as const,
  lista: ["expedicion", "hojas-ruta", "lista"] as const,
  disponibles: (local: string, hoja: number | null) => ["expedicion", "hojas-ruta", "disponibles", local, hoja] as const,
  detalle: (n: number) => ["expedicion", "hojas-ruta", "detalle", n] as const,
  despachados: (desde: string, hasta: string) => ["expedicion", "hojas-ruta", "despachados", desde, hasta] as const,
};
