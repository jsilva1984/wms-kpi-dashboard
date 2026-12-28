import { z } from "zod";

/**
 * CONTRATO F3 — Planificar pedidos No Ecom (Reposición y B2B, "Pedidos por GR&T").
 * Doc: replicar-resto-de-modulos.md §12.2 y §12.9-A. Sin AWADA (F4) ni pedidos en revisión (F2).
 *
 * Flujo (todo por endpoint, sin Agente):
 *  1. Leer del WMS (cuenta de planificación) las líneas pendientes → `planificar_grt_lineas` (foto vigente).
 *  2. Cerrar un plan en el árbol: se guarda `cerrado`, sin tocar el WMS (reserva sus líneas).
 *  3. Corrida: se eligen planes cerrados + "GUARDAR"; la pantalla pide al servidor plan por plan
 *     (`siguiente`) y el servidor manda cada subola al WMS verificando antes y después.
 *
 * Permisos (por marca): `noecom.planificar` (ver, leer del WMS, cerrar/deshacer planes) y
 * `noecom.planificar_ejecutar` (crear corridas y planificar en el WMS).
 */

export const TIPOS_GRT = ["REP", "B2B"] as const;
export const TipoGrtSchema = z.enum(TIPOS_GRT);
export type TipoGrt = z.infer<typeof TipoGrtSchema>;
export const ETIQUETA_TIPO_GRT: Record<TipoGrt, string> = { REP: "Reposición", B2B: "B2B" };

export const MAX_LARGO_NOMBRE_OLA = 60;
export const MAX_LINEAS_POR_PLAN = 1000;
export const MAX_PLANES_POR_CORRIDA = 30;
/** Una corrida solo de Bolsas admite más planes (cada plan es una ola chica: un local). También lo controla la base. */
export const MAX_PLANES_POR_CORRIDA_BOLSAS = 100;
/** Pausa por defecto entre envíos al WMS (el usuario la pidió en 0 s el 21/12/2026; se puede cambiar en el diálogo). */
export const PAUSA_SEG_POR_DEFECTO = 0;
export const CONFIRMACION_CORRIDA = "GUARDAR";
export const SUBOLA_CAL_PERF = "CAL/PERF";
/** Ola del resto de la mercadería (todo lo que no es CAL/PERF). */
export const OLA_RESTO = "RESTO";
/** Ola única de un plan con `unaSolaOla` (CAL/PERF y resto juntos). */
export const OLA_TODOS = "TODOS";
/** Límite del WMS: ninguna ola puede pasar de estas unidades. Una ola más grande se parte en olas consecutivas. */
export const MAX_UNIDADES_POR_OLA = 3000;
/** Mínimo sugerido de unidades de la ola de Resto de una tanda (solo marca las tandas que quedan abajo). */
export const MIN_UNIDADES_RESTO_POR_DEFECTO = 2400;

/*
 * Bolsas (28/12/2026): los 4 grupos de insumos se planifican aparte de la mercadería, dentro de Líneas pendientes y en
 * todas las marcas. Un plan = un local = UNA ola del WMS, sin partir aunque pase de MAX_UNIDADES_POR_OLA (el WMS acepta
 * olas de bolsas más grandes). Nombre: "BOLSAS <local>"; en AWADA, "AW BOLSAS <local>".
 */
export const GRUPOS_BOLSAS: readonly string[] = ["VIDRIERA", "MATERIALES EMPAQUE", "PACKAGING", "PROMOCION"];
/** Ola única de un plan de Bolsas. */
export const OLA_BOLSAS = "BOLSAS";
/** Sector y picker por defecto de Bolsas en Cheeky y las demás marcas (los de Ecom SM); AWADA usa los suyos. */
export const SECTOR_BOLSAS = "N2_ALMACEN";
export const PICKER_BOLSAS = "AGUERRERO";

/*
 * F4 — AWADA (modo propio, no se mezcla con otras marcas). Las olas se arman por grupo de producto (o unificadas) de a
 * N unidades PARTIENDO líneas: cada línea queda como trozos {pedido, grupo, tienda, subola, ola, unidades} que suman sus
 * unidades pendientes. Se manda una ola del WMS por (subola, ola), con el trozo como punto de picking de cada línea.
 */
export const MODOS_GRT = ["otras", "awada"] as const;
export const ModoGrtSchema = z.enum(MODOS_GRT);
export type ModoGrt = z.infer<typeof ModoGrtSchema>;
export const MARCA_AWADA = "AWADA";
/** Sector y picker de AWADA (se preseleccionan por nombre; el sector que sugiere el WMS no es el de AWADA). */
export const SECTOR_AWADA = "N3_ALMACEN";
export const PICKER_AWADA = "APANARO";
export const UNIDADES_POR_OLA_AWADA_DEFECTO = 30;
/** Subola de accesorios, perfumes y deco en AWADA (AWADA no usa CAL/PERF). */
export const SUBOLA_ACC_NEW = "ACC NEW";
/** Subola de los trozos de un plan AWADA unificado (todos los grupos comparten olas). */
export const SUBOLA_UNIFICADA = "TODOS LOS GRUPOS";

export const TrozoAwadaSchema = z.object({
  pedido: z.string().min(1),
  grupo: z.string().min(1),
  tienda: z.string().min(1),
  subola: z.string().min(1),
  /** Número de ola dentro de la subola, desde 1. */
  ola: z.number().int().min(1),
  unidades: z.number().int().min(1),
});
export type TrozoAwada = z.infer<typeof TrozoAwadaSchema>;

/** Opciones de un plan AWADA al cerrarlo. */
export const OpcionesAwadaSchema = z.object({
  unidadesPorOla: z.number().int().min(1).max(MAX_UNIDADES_POR_OLA),
  /** true = los grupos comparten olas (subola TODOS LOS GRUPOS); false = olas por grupo. */
  unificar: z.boolean(),
  /**
   * Modo "Pickeados" (22/12/2026): líneas de pedidos en OD_PICKEADA u OD_PLANIFICADA con unidades sin planificar; se
   * planifican solo esas unidades. false = modo actual (OD_PENDIENTE). Un plan no mezcla los dos.
   */
  pickeados: z.boolean().default(false),
});
export type OpcionesAwada = z.infer<typeof OpcionesAwadaSchema>;
export const SIN_GRUPO_CLIENTE = "Sin grupo de clientes";

const fecha = z.iso.date();
const entero = z.number().int();
const texto = z.string().trim().min(1).max(200).regex(/^[^\u0000-\u001f\u007f]*$/, "Tiene caracteres inválidos.");

/** Una línea del WMS en Pedidos por GR&T: la identifica pedido + grupo + tienda. */
export const ClaveLineaSchema = z.object({ pedido: texto, grupo: texto, tienda: texto });
export type ClaveLinea = z.infer<typeof ClaveLineaSchema>;

/* ---------------- Líneas (árbol) ---------------- */

export const LineaGrtSchema = z.object({
  pedido: z.string(),
  grupo: z.string(),
  tienda: z.string(),
  /** Nombre de la tienda (maestro de clientes) o "SIN CLIENTE". */
  tiendaNombre: z.string(),
  /** Grupo de clientes resuelto (asignación manual > maestro por día); SIN_GRUPO_CLIENTE si no hay. */
  grupoCliente: z.string(),
  /** Subola en la que se planifica: CAL/PERF (calzado y accesorios de cosmética) o el grupo. */
  subola: z.string(),
  tipoOrden: TipoGrtSchema,
  nombrePedido: z.string(),
  /** Seller crudo del WMS ("SIN SELLER" si falta). */
  seller: z.string(),
  marcaId: z.uuid(),
  fecha: fecha.nullable(),
  /** Días corridos hasta hoy (hora AR). null sin fecha. */
  dias: entero.nullable(),
  uni: entero,
  uniPend: entero,
  /** Número de pedido PES… (solo importa en B2B). */
  pes: z.boolean(),
  /** "Es retira?" (B2B); false = transporte o sin dato. */
  retira: z.boolean(),
  /** El pedido ya está pickeado (OD_PICKEADA / OD_PLANIFICADA) y se planifica lo que le queda (modo Pickeados, todas las marcas). */
  pickeado: z.boolean().default(false),
});
export type LineaGrt = z.infer<typeof LineaGrtSchema>;

/** GET /api/planificar/lineas — líneas pendientes SIN las reservadas por planes cerrado/pendiente. */
export const LineasGrtResponseSchema = z.object({
  lineas: z.array(LineaGrtSchema),
  /** Líneas ocultas porque ya están en un plan cerrado o en una corrida. */
  reservadas: entero,
  /** Líneas ocultas porque su pedido está en revisión (`planificar_grt_revision`). */
  enRevision: entero,
  /** Última lectura del WMS (null = nunca se leyó). */
  leidoEn: z.iso.datetime({ offset: true }).nullable(),
  leidoPor: z.string().nullable(),
  hoy: fecha,
  /** `noecom.planificar_ejecutar` en alguna marca: muestra la sección de corridas. */
  puedeEjecutar: z.boolean(),
});
export type LineasGrtResponse = z.infer<typeof LineasGrtResponseSchema>;

/** POST /api/planificar/lineas — relee el WMS y reemplaza la foto. */
export const LecturaGrtResponseSchema = z.object({
  pendientes: entero,
  porTipo: z.object({ REP: entero, B2B: entero }),
  /** Líneas descartadas por datos ilegibles. */
  rechazadas: entero,
  /** Líneas de sellers sin marca dada de alta en el tablero (no se guardan). */
  sinMarca: entero,
  segundos: z.number(),
});
export type LecturaGrtResponse = z.infer<typeof LecturaGrtResponseSchema>;

/* ---------------- Opciones de la ventana del WMS ---------------- */

/** GET /api/planificar/opciones — sectores y pickers del WMS (para el formulario del plan). */
export const OpcionesGrtResponseSchema = z.object({
  sectores: z.array(z.object({ id: entero, nombre: z.string() })),
  /** Sectores que sugiere el WMS (los que se usan si el plan no elige uno). */
  sugeridos: z.array(entero),
  pickers: z.array(z.object({ id: entero, ssoId: z.string(), nombre: z.string().nullable() })),
});
export type OpcionesGrtResponse = z.infer<typeof OpcionesGrtResponseSchema>;

/* ---------------- Planes ---------------- */

/** `sin_stock` = planificado lo que se pudo; alguna ola no tenía stock (queda pendiente en el WMS). No es una falla. */
export const EstadoPlanGrtSchema = z.enum(["cerrado", "pendiente", "ok", "sin_stock", "error", "omitida"]);
export type EstadoPlanGrt = z.infer<typeof EstadoPlanGrtSchema>;

const nombreOla = z.string().trim().min(1).max(MAX_LARGO_NOMBRE_OLA).regex(/^[^\u0000-\u001f\u007f]*$/, "Tiene caracteres inválidos.");

/** POST /api/planificar/planes — cerrar un plan (no toca el WMS). */
export const CerrarPlanBodySchema = z
  .object({
    nombre: nombreOla,
    /** Nombre de la ola CAL/PERF; null/"" = el del plan. */
    nombreCalPerf: z.union([nombreOla, z.literal(""), z.null()]).default(null).transform((v) => (v ? v : null)),
    unaSolaOla: z.boolean().default(false),
    tipo: TipoGrtSchema,
    /** Solo B2B (obligatorios ahí; se ignoran en REP). */
    esPes: z.boolean().nullable().default(null),
    retira: z.boolean().nullable().default(null),
    marcaId: z.uuid(),
    /** Sector del WMS elegido; null = los que sugiere el WMS al ejecutar. */
    sector: z.object({ id: z.number().int().positive(), nombre: texto }).nullable().default(null),
    /** Picker del WMS; null = sin picker. */
    picker: z.object({ id: z.number().int().positive(), ssoId: texto }).nullable().default(null),
    lineas: z.array(ClaveLineaSchema).min(1).max(MAX_LINEAS_POR_PLAN),
    /** Solo planes AWADA (todas sus líneas de AWADA); null = plan normal (otras marcas). */
    awada: OpcionesAwadaSchema.nullable().default(null),
    /**
     * Modo Pickeados (cualquier marca): todas las líneas son de pedidos pickeados y se planifica solo lo que les queda.
     * En AWADA también vale `awada.pickeados` (compatibilidad); alcanza con uno de los dos.
     */
    pickeados: z.boolean().default(false),
    /** Plan de Bolsas: todas las líneas son de GRUPOS_BOLSAS y de un mismo local; va en una sola ola. */
    bolsas: z.boolean().default(false),
  })
  .refine((b) => !b.bolsas || (b.awada === null && !b.pickeados && !b.unaSolaOla), {
    message: "Un plan de Bolsas no se combina con las olas de AWADA ni con Pickeados.",
    path: ["bolsas"],
  })
  .refine((b) => !b.bolsas || (b.sector !== null && b.picker !== null), {
    message: "Un plan de Bolsas necesita sector y picker.",
    path: ["sector"],
  })
  .refine((b) => !b.bolsas || new Set(b.lineas.map((l) => l.tienda)).size === 1, {
    message: "Un plan de Bolsas es de un solo local.",
    path: ["lineas"],
  })
  .refine((b) => b.tipo !== "B2B" || (b.esPes !== null && b.retira !== null), {
    message: "Un plan B2B tiene que indicar si es de pedidos PES y si es Retira o Transporte.",
    path: ["esPes"],
  })
  .refine((b) => b.awada === null || b.sector !== null, {
    message: `Un plan de AWADA necesita sector (${SECTOR_AWADA}): el que sugiere el WMS no es el de AWADA.`,
    path: ["sector"],
  })
  .refine((b) => b.awada === null || !b.unaSolaOla, { message: "AWADA arma sus olas de a N unidades: no usa \"una sola ola\".", path: ["unaSolaOla"] });
export type CerrarPlanBody = z.infer<typeof CerrarPlanBodySchema>;

export const PlanGrtSchema = z.object({
  id: entero,
  nombre: z.string(),
  nombreCalPerf: z.string().nullable(),
  unaSolaOla: z.boolean(),
  tipo: TipoGrtSchema,
  esPes: z.boolean().nullable(),
  retira: z.boolean().nullable(),
  marcaId: z.uuid(),
  marca: z.string(),
  sectorNombre: z.string().nullable(),
  pickerSsoId: z.string().nullable(),
  cantidadLineas: entero,
  cantidadSubolas: entero,
  unidades: entero,
  /** Líneas y unidades por subola (= ola del WMS). En AWADA, por grupo, con cuántas olas tiene cada uno. */
  subolas: z.array(z.object({ subola: z.string(), lineas: entero, unidades: entero, olas: entero.optional() })),
  /** Solo planes AWADA. */
  awada: z.object({ unidadesPorOla: entero, unificado: z.boolean(), pickeados: z.boolean().default(false) }).nullable(),
  /** Plan del modo Pickeados (cualquier marca). */
  pickeados: z.boolean().default(false),
  /** Plan de Bolsas (sus líneas son de GRUPOS_BOLSAS). */
  bolsas: z.boolean().default(false),
  estado: EstadoPlanGrtSchema,
  mensaje: z.string().nullable(),
  corridaId: entero.nullable(),
  creadoPor: z.string().nullable(),
  creadoEn: z.iso.datetime({ offset: true }),
  ejecutadoEn: z.iso.datetime({ offset: true }).nullable(),
});
export type PlanGrt = z.infer<typeof PlanGrtSchema>;

/** GET /api/planificar/planes — cerrados + los de las últimas corridas. POST devuelve `{ plan }`. */
export const PlanesGrtResponseSchema = z.object({ planes: z.array(PlanGrtSchema) });
export type PlanesGrtResponse = z.infer<typeof PlanesGrtResponseSchema>;
export const CerrarPlanResponseSchema = z.object({ plan: PlanGrtSchema });

/* ---------------- Corridas ---------------- */

export const EstadoCorridaSchema = z.enum(["en_curso", "completa", "cortada", "cancelada", "error"]);
export type EstadoCorrida = z.infer<typeof EstadoCorridaSchema>;

/** POST /api/planificar/corridas */
export const CrearCorridaBodySchema = z.object({
  confirmacion: z.literal(CONFIRMACION_CORRIDA, { error: `Escribí ${CONFIRMACION_CORRIDA} para confirmar la planificación.` }),
  planIds: z
    .array(z.number().int().positive())
    .min(1, "Elegí al menos un plan cerrado.")
    // El tope de MAX_PLANES_POR_CORRIDA (corridas que no son solo de Bolsas) lo controla planificar_grt_crear_corrida.
    .max(MAX_PLANES_POR_CORRIDA_BOLSAS, `Una corrida lleva hasta ${MAX_PLANES_POR_CORRIDA_BOLSAS} planes.`)
    .refine((ids) => new Set(ids).size === ids.length, "Hay un plan repetido en la lista."),
  pausaSeg: z.number().int().min(0).max(300).default(PAUSA_SEG_POR_DEFECTO),
});
export type CrearCorridaBody = z.infer<typeof CrearCorridaBodySchema>;

export const CorridaGrtSchema = z.object({
  id: entero,
  estado: EstadoCorridaSchema,
  pausaSeg: entero,
  planesPedidos: entero,
  planesOk: entero,
  /** Planificados con alguna ola sin stock (no son error). */
  planesSinStock: entero,
  planesError: entero,
  planesOmitidos: entero,
  /** Planes que todavía no se ejecutaron. */
  planesPendientes: entero,
  cortadaPorFallas: z.boolean(),
  mensaje: z.string().nullable(),
  creadaPor: z.string().nullable(),
  creadaEn: z.iso.datetime({ offset: true }),
  finalizadaEn: z.iso.datetime({ offset: true }).nullable(),
});
export type CorridaGrt = z.infer<typeof CorridaGrtSchema>;

/** GET /api/planificar/corridas — últimas 10 (la en curso primero si hay). POST devuelve `{ corrida }`. */
export const CorridasGrtResponseSchema = z.object({ corridas: z.array(CorridaGrtSchema) });
export const CorridaGrtResponseSchema = z.object({ corrida: CorridaGrtSchema });

/**
 * POST /api/planificar/corridas/[id]/siguiente — ejecuta el siguiente plan pendiente de la corrida
 * (o ninguno si no quedan) y devuelve cómo quedó. La pantalla lo llama en bucle, con `pausaSeg` entre planes.
 */
export const SiguienteGrtResponseSchema = z.object({
  corrida: CorridaGrtSchema,
  /** El plan que se acaba de ejecutar; null = no quedaba ninguno (la corrida terminó). */
  plan: PlanGrtSchema.nullable(),
  /** true = la pantalla debe seguir llamando. */
  continuar: z.boolean(),
});
export type SiguienteGrtResponse = z.infer<typeof SiguienteGrtResponseSchema>;

/** POST /api/planificar/corridas/[id]/cancelar — los planes sin ejecutar vuelven a `cerrado`. */

/* ---------------- Errores ---------------- */

export const ErrorGrtSchema = z.object({
  error: z.enum([
    "NO_AUTENTICADO",
    "SIN_PERMISO",
    "INVALIDO",
    "CONFLICTO",
    "NO_ENCONTRADO",
    "WMS_LOGIN",
    "WMS_ERROR",
    "FALTA_CONFIG_WMS",
    "ERROR",
  ]),
  mensaje: z.string(),
});
export type ErrorGrt = z.infer<typeof ErrorGrtSchema>;

export const grtKeys = {
  todo: ["planificar", "grt"] as const,
  lineas: () => [...grtKeys.todo, "lineas"] as const,
  opciones: () => [...grtKeys.todo, "opciones"] as const,
  planes: () => [...grtKeys.todo, "planes"] as const,
  corridas: () => [...grtKeys.todo, "corridas"] as const,
};

export const GRT_API = {
  lineas: "/api/planificar/lineas",
  opciones: "/api/planificar/opciones",
  planes: "/api/planificar/planes",
  plan: (id: number) => `/api/planificar/planes/${id}`,
  corridas: "/api/planificar/corridas",
  siguiente: (id: number) => `/api/planificar/corridas/${id}/siguiente`,
  cancelar: (id: number) => `/api/planificar/corridas/${id}/cancelar`,
};
