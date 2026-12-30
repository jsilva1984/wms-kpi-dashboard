import { z } from "zod";

/**
 * CONTRATO — Pack and Hold (doc del Panel §7). Todo por endpoint del WMS, sin Agente. Nunca escribe en el WMS.
 *
 * Qué es: en qué posición del rack está cada guía de FRANQUICIA que el WMS tiene en DP_INICIADO, y los planes para retirarla.
 *
 * Reglas:
 *  - Una posición guarda UNA guía; una guía puede ocupar varias. Contenedor y posición se comparan sin espacios y en mayúsculas.
 *  - La posición tiene que existir en el layout y su zona estar habilitada.
 *  - Un plan es de un solo cliente, con guías ya ubicadas, y congela sus posiciones. Mientras está activo, sus guías no suman ni pierden posiciones.
 *  - Recoger: posición del plan + cualquier contenedor de su guía. Con todas, el plan se completa y las posiciones quedan libres.
 *  - Guía que deja DP_INICIADO = despachada: libera sus posiciones y sus posiciones en planes se dan por cumplidas (igual que el Panel).
 *  - Se lee el WMS al abrir una pantalla si pasaron MINUTOS_VIGENCIA, o con el botón. Una lectura incompleta no libera nada.
 */

export const TIPO_GUIA = "FRANQUICIA";
export const ESTADO_GUIA = "DP_INICIADO";
export const MINUTOS_VIGENCIA = 20;
/** Planes cerrados que se listan además de los activos. */
export const MAX_PLANES_CERRADOS = 30;
export const DIAS_EVENTOS = 30;
export const MAX_EVENTOS = 5000;
export const MAX_GUIAS_PLAN = 100;
export const MAX_LAYOUT = 60_000;
/** Zona de otro módulo del Panel: nunca entra al layout. */
export const ZONA_EXCLUIDA = "LOLEA";

const entero = z.number().int().min(0);
const id = z.number().int().positive();
const instante = z.iso.datetime({ offset: true });

/** Como la escribe el lector → como se guarda y compara. */
export const normalizarCodigo = (v: string): string => v.replace(/\s+/g, "").toUpperCase();
const codigo = (que: string) =>
  z.string().transform(normalizarCodigo).pipe(z.string().min(1, `Falta ${que}.`).max(60, `${que} es demasiado largo.`));

/* ---------------- Guías ---------------- */

export const EstadoGuiaSchema = z.enum(["sin_ubicar", "ubicada", "en_plan"]);
export type EstadoGuia = z.infer<typeof EstadoGuiaSchema>;

export const PosicionGuiaSchema = z.object({
  posicion: z.string(),
  registradaEn: instante,
  registradaPor: z.string().nullable(),
});

/** Solo guías pendientes (ni retiradas ni despachadas). */
export const GuiaSchema = z.object({
  cabId: id,
  numero: id,
  /** "2233 NOMBRE", como lo manda el WMS. */
  cliente: z.string(),
  clienteCodigo: z.string().nullable(),
  creadaEn: instante,
  /** Días hábiles desde el día siguiente a la creación hasta hoy (creada hoy = 0). */
  diasHabiles: entero,
  cajas: entero,
  unidades: entero,
  estado: EstadoGuiaSchema,
  posiciones: z.array(PosicionGuiaSchema),
  /** Plan activo que la incluye. */
  plan: z.object({ id, codigo: z.string() }).nullable(),
});
export type Guia = z.infer<typeof GuiaSchema>;

/** GET guias — creada más vieja primero. */
export const GuiasResponseSchema = z.object({
  guias: z.array(GuiaSchema),
  /** Última lectura completa del WMS; null = nunca. */
  actualizadoEn: instante.nullable(),
  /** Sin layout no se puede ubicar nada. */
  hayLayout: z.boolean(),
  puedeActualizar: z.boolean(),
  puedeCorregir: z.boolean(),
});
export type GuiasResponse = z.infer<typeof GuiasResponseSchema>;

/** GET guias/[id] — contenedores guardados, con sus SKU leídos del WMS en el momento. */
export const DetalleGuiaSchema = z.object({
  contenedores: z.array(
    z.object({
      contenedor: z.string(),
      unidades: entero,
      remito: z.string().nullable(),
      skus: z.array(z.object({ sku: z.string(), cantidad: entero })),
    }),
  ),
  /** false = el WMS no devolvió el packing list: `skus` viene vacío. */
  packingLeido: z.boolean(),
});
export type DetalleGuia = z.infer<typeof DetalleGuiaSchema>;

/** POST actualizar. `forzar` (botón) requiere pack_hold.actualizar; sin forzar solo lee si pasaron MINUTOS_VIGENCIA. */
export const ActualizarBodySchema = z.object({ forzar: z.boolean() });
export const ActualizarResponseSchema = z.object({
  /** false = la última lectura todavía es reciente: no se leyó. */
  leido: z.boolean(),
  guias: entero,
  nuevas: entero,
  despachadas: entero,
  /** Guías cuyos contenedores no se pudieron leer: se reintentan en la próxima. */
  sinDetalle: entero,
});
export type ActualizarResponse = z.infer<typeof ActualizarResponseSchema>;

/* ---------------- Lecturas (escritorio y handheld) ---------------- */

export const CodigoResultadoSchema = z.enum([
  "contenedor",
  "registrada",
  "ya_registrada",
  "liberada",
  "recogida",
  "plan_completo",
  "contenedor_desconocido",
  "guia_no_pendiente",
  "posicion_invalida",
  "zona_no_habilitada",
  "posicion_ocupada",
  "posicion_libre",
  "guia_en_plan",
  "plan_no_activo",
  "posicion_no_en_plan",
  "posicion_ya_recogida",
  "contenedor_otra_guia",
]);
export type CodigoResultado = z.infer<typeof CodigoResultadoSchema>;

/** Un rechazo de negocio NO es un error HTTP: responde 200 con ok=false y el motivo en `mensaje`. */
export const ResultadoSchema = z.object({
  ok: z.boolean(),
  codigo: CodigoResultadoSchema,
  mensaje: z.string(),
  guia: id.nullable(),
  cliente: z.string().nullable(),
  posicion: z.string().nullable(),
  /** Posiciones que tiene la guía después de la operación. */
  posiciones: entero,
  /** Posiciones que registró hoy el usuario; solo al ubicar. */
  hoy: entero.nullable(),
});
export type Resultado = z.infer<typeof ResultadoSchema>;

/** POST contenedor — a qué guía pertenece. Si no está guardado, lo busca en el WMS. No registra nada. */
export const ContenedorBodySchema = z.object({ contenedor: codigo("el contenedor") });
/** POST ubicar */
export const UbicarBodySchema = z.object({ contenedor: codigo("el contenedor"), posicion: codigo("la posición") });
/** POST liberar */
export const LiberarBodySchema = z.object({ posicion: codigo("la posición") });
/** POST planes/[id]/recoger */
export const RecogerBodySchema = UbicarBodySchema;

/* ---------------- Planes ---------------- */

export const EstadoPlanSchema = z.enum(["pendiente", "en_curso", "completo", "cancelado"]);
export type EstadoPlan = z.infer<typeof EstadoPlanSchema>;

export const PlanSchema = z.object({
  id,
  /** PH-<CLIENTE>, -2, -3… No se reutilizan. */
  codigo: z.string(),
  cliente: z.string(),
  estado: EstadoPlanSchema,
  creadoEn: instante,
  creadoPor: z.string().nullable(),
  cerradoEn: instante.nullable(),
  guias: z.array(id),
  /** En orden de recorrido. */
  posiciones: z.array(z.object({ posicion: z.string(), guia: id, ok: z.boolean() })),
});
export type Plan = z.infer<typeof PlanSchema>;

/** GET planes (?activos=1: solo activos, sin disponibles; alcanza con pack_hold.handheld). */
export const PlanesResponseSchema = z.object({
  planes: z.array(PlanSchema),
  /** Guías ubicadas y sin plan, por cliente y número. */
  disponibles: z.array(GuiaSchema),
});
export type PlanesResponse = z.infer<typeof PlanesResponseSchema>;

export const CrearPlanBodySchema = z.object({
  cabIds: z.array(id).min(1, "Elegí al menos una guía.").max(MAX_GUIAS_PLAN, `Hasta ${MAX_GUIAS_PLAN} guías por plan.`),
});
export const CrearPlanResponseSchema = z.object({ id, codigo: z.string() });
export type CrearPlanResponse = z.infer<typeof CrearPlanResponseSchema>;
export const OkSchema = z.object({ ok: z.literal(true) });

/* ---------------- Zonas y layout ---------------- */

export const ZonaSchema = z.object({ zona: z.string(), habilitada: z.boolean(), posiciones: entero, ocupadas: entero });
export type Zona = z.infer<typeof ZonaSchema>;
/** GET zonas — habilitadas primero, después por nombre. */
export const ZonasResponseSchema = z.object({
  zonas: z.array(ZonaSchema),
  layoutEn: instante.nullable(),
  layoutPor: z.string().nullable(),
});
export type ZonasResponse = z.infer<typeof ZonasResponseSchema>;
/** PUT zonas */
export const ZonaBodySchema = z.object({ zona: z.string().trim().min(1, "Falta la zona."), habilitada: z.boolean() });

/** Una fila por posición: [posición, zona, nave]. */
export const FilaLayoutSchema = z.tuple([codigo("la posición"), z.string().trim().min(1).max(80), z.string().trim().max(80)]);
export type FilaLayout = z.infer<typeof FilaLayoutSchema>;
/** POST layout — reemplaza el layout completo. */
export const LayoutBodySchema = z.object({
  filas: z.array(FilaLayoutSchema).min(1, "El archivo no tiene posiciones.").max(MAX_LAYOUT, "El archivo tiene demasiadas posiciones."),
});
export const LayoutResponseSchema = z.object({
  posiciones: entero,
  zonas: entero,
  /** Posiciones ocupadas que no están en el layout nuevo: siguen ocupadas hasta liberarlas. */
  ocupadasSinLayout: z.array(z.string()),
});
export type LayoutResponse = z.infer<typeof LayoutResponseSchema>;

/* ---------------- Eventos ---------------- */

export const TipoEventoSchema = z.enum([
  "registrar_posicion",
  "liberar_posicion",
  "guia_despachada",
  "crear_plan",
  "cancelar_plan",
  "plan_completo",
  "recoger_posicion",
  "zona_habilitada",
  "zona_deshabilitada",
  "layout_importado",
]);
export type TipoEvento = z.infer<typeof TipoEventoSchema>;

export const EventoSchema = z.object({
  id,
  tipo: TipoEventoSchema,
  ok: z.boolean(),
  /** Motivo del rechazo o aclaración. */
  mensaje: z.string().nullable(),
  contenedor: z.string().nullable(),
  guia: id.nullable(),
  posicion: z.string().nullable(),
  plan: z.string().nullable(),
  /** null = lo hizo una lectura del WMS. */
  usuario: z.string().nullable(),
  en: instante,
});
export type Evento = z.infer<typeof EventoSchema>;
/** GET eventos — últimos DIAS_EVENTOS días, más nuevo primero. */
export const EventosResponseSchema = z.object({ eventos: z.array(EventoSchema), truncado: z.boolean() });
export type EventosResponse = z.infer<typeof EventosResponseSchema>;

/* ---------------- Rutas y errores ---------------- */

const BASE = "/api/pack-hold";
export const PACK_HOLD_API = {
  guias: `${BASE}/guias`,
  guia: (cabId: number) => `${BASE}/guias/${cabId}`,
  actualizar: `${BASE}/actualizar`,
  contenedor: `${BASE}/contenedor`,
  ubicar: `${BASE}/ubicar`,
  liberar: `${BASE}/liberar`,
  planes: `${BASE}/planes`,
  planesActivos: `${BASE}/planes?activos=1`,
  cancelar: (planId: number) => `${BASE}/planes/${planId}/cancelar`,
  recoger: (planId: number) => `${BASE}/planes/${planId}/recoger`,
  zonas: `${BASE}/zonas`,
  layout: `${BASE}/layout`,
  eventos: `${BASE}/eventos`,
} as const;

export const packHoldKeys = {
  todo: ["pack-hold"] as const,
  guias: ["pack-hold", "guias"] as const,
  guia: (cabId: number) => ["pack-hold", "guia", cabId] as const,
  planes: ["pack-hold", "planes"] as const,
  planesActivos: ["pack-hold", "planes", "activos"] as const,
  zonas: ["pack-hold", "zonas"] as const,
  eventos: ["pack-hold", "eventos"] as const,
};

/** Códigos de error: los mismos de Expedición, así sirven sus helpers. */
export const ErrorPackHoldSchema = z.object({
  error: z.enum(["NO_AUTENTICADO", "SIN_PERMISO", "INVALIDO", "NO_ENCONTRADO", "CONFLICTO", "WMS", "ERROR"]),
  mensaje: z.string(),
});
