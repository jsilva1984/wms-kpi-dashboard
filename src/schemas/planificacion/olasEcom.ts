import { z } from "zod";

/**
 * CONTRATO — Planeamiento › Olas Ecom (F5). Reemplaza "ECOM Olas" del Panel (doc §12.7 y §12.9 C) sin Agente:
 * el servidor lee los pedidos Ecom pendientes del WMS en vivo, arma la propuesta con reglas puras y la pantalla
 * ejecuta la corrida ola por ola (`/siguiente`), igual que Planificar pedidos.
 *
 * Decisiones aprobadas por el usuario (18/12/2026):
 *  - Solo FIFO: no se portan los pisos (en el Panel están apagados: no lee líneas ni stock).
 *  - Sin tope de olas por corrida (se pueden destildar olas). MAX_OLAS_POR_CORRIDA es solo un límite técnico.
 */

/* ---------------- Constantes del circuito ---------------- */

export const COURIERS_ECOM = ["intralog", "meli"] as const;
export const CourierEcomSchema = z.enum(COURIERS_ECOM);
export type CourierEcom = z.infer<typeof CourierEcomSchema>;

/** Canal del WMS, prefijo del nombre de ola y etiqueta de same day de cada courier. */
export const DATOS_COURIER: Record<CourierEcom, { canal: string; prefijo: string; sameday: string; etiqueta: string }> = {
  intralog: { canal: "1", prefijo: "INTRA", sameday: "SD", etiqueta: "Intralog" },
  meli: { canal: "5", prefijo: "MELI", sameday: "FLEX", etiqueta: "Meli" },
};

/** multi = pedidos de 2+ unidades (sin AWADA); su = de 1 unidad (sin AWADA); awada = seller AWADA (1+ unidades). */
export const TIPOS_OLA_ECOM = ["multi", "su", "awada"] as const;
export const TipoOlaEcomSchema = z.enum(TIPOS_OLA_ECOM);
export type TipoOlaEcom = z.infer<typeof TipoOlaEcomSchema>;
export const ETIQUETA_TIPO_OLA: Record<TipoOlaEcom, string> = { multi: "Multi (2+ u.)", su: "SU (1 u.)", awada: "AWADA" };

export const SELLER_AWADA = "AWADA";
export const SECTOR_ECOM = "N2_ALMACEN";
export const SECTOR_AWADA = "N3_ALMACEN";
export const PICKER_ECOM = "AGUERRERO";
export const PICKER_AWADA = "APANARO";
export const ESTADO_PENDIENTE = "OD_PENDIENTE";
export const ESTADO_PLANIFICADA = "OD_PLANIFICADA";

/** Días hacia atrás de la lectura de pendientes (como el Panel). */
export const DIAS_LECTURA_ECOM = 30;

export const MAX_PEDIDOS_POR_OLA = 10;
/** Multi: tope de unidades por ola (configurable 1–100, por defecto 40). Un pedido con ≥ tope va solo. */
export const UNIDADES_MULTI = { defecto: 40, min: 1, max: 100 } as const;
/** SU: pedidos (= unidades) por ola (1–1000, por defecto 1000). */
export const UNIDADES_SU = { defecto: 1000, min: 1, max: 1000 } as const;
/** AWADA: tope estricto de unidades por ola (1–100, por defecto 25); hasta 10 pedidos; un pedido nunca se parte. */
export const UNIDADES_AWADA = { defecto: 25, min: 1, max: 100 } as const;

export const MAX_LARGO_NOMBRE_OLA = 60;
/** Límite técnico (no de negocio): olas por corrida. */
export const MAX_OLAS_POR_CORRIDA = 500;
/** Pausa por defecto entre olas (el usuario la pidió en 0 s el 21/12/2026). */
export const PAUSA_SEG_POR_DEFECTO = 0;
export const FALLAS_SEGUIDAS_PARA_CORTAR = 3;
export const CONFIRMACION_CORRIDA = "GUARDAR";

/** Modalidad del envío: SU solo en olas SU (sin picker); Multi y AWADA siempre SM. */
export type ModalidadEcom = "SM" | "SU";
export const modalidadDe = (tipo: TipoOlaEcom): ModalidadEcom => (tipo === "su" ? "SU" : "SM");
export const sectorDe = (tipo: TipoOlaEcom): string => (tipo === "awada" ? SECTOR_AWADA : SECTOR_ECOM);
/** Picker por ssoId; null = sin picker (SU). */
export const pickerDe = (tipo: TipoOlaEcom): string | null => (tipo === "su" ? null : tipo === "awada" ? PICKER_AWADA : PICKER_ECOM);

/* ---------------- Filtro / propuesta ---------------- */

const bool01 = z.union([z.boolean(), z.enum(["0", "1"]).transform((v) => v === "1")]);

/** Filtro de la propuesta. GET usa query string (`sameday=0|1`, `incluirSu=0|1`, `incompleta=0|1`); POST lo manda en el cuerpo. */
export const FiltroOlasEcomSchema = z.object({
  courier: CourierEcomSchema,
  sameday: bool01,
  tipo: TipoOlaEcomSchema,
  /** Tope de unidades según el tipo (ver UNIDADES_*). Si falta, el defecto del tipo; fuera de rango → 400. */
  unidades: z.coerce.number().int().positive().optional(),
  /** Solo Multi: completar las olas con pedidos SU más viejos (los SU nunca arman una ola solos). */
  incluirSu: bool01.default(false),
  /** Armar también la última ola aunque quede incompleta. */
  incompleta: bool01.default(false),
});
export type FiltroOlasEcom = z.infer<typeof FiltroOlasEcomSchema>;

const entero = z.number().int().min(0);
const paqueteId = z.number().int().positive();

export const OlaPropuestaSchema = z.object({
  /** Nombre sugerido (`INTRA 16/12`, `MELI SU FLEX 16/12`, `AW INTRA 16/12`…), editable antes de planificar. */
  nombre: z.string().min(1).max(MAX_LARGO_NOMBRE_OLA),
  /** Día (YYYY-MM-DD) del pedido más viejo de la ola. */
  dia: z.iso.date(),
  /** Por qué se cerró: "pedidos" | "unidades" | "tope-unidades" | "pedido-grande" | "relleno-su" | "incompleta" | … */
  motivo: z.string(),
  pedidos: entero,
  unidades: entero,
  /** De estos, cuántos son SU agregados como relleno (solo Multi con incluirSu). */
  pedidosSu: entero,
  /** Fecha-hora de creación del primer y último pedido, "dd/mm/yyyy hh:mm" tal como viene del WMS (sin segundos). */
  desde: z.string(),
  hasta: z.string(),
  paqueteIds: z.array(paqueteId).min(1),
});
export type OlaPropuesta = z.infer<typeof OlaPropuestaSchema>;

/** Conteo de pedidos pendientes del courier leído (para los chips de la pantalla). */
export const ConteoPendientesSchema = z.object({
  sameday: z.boolean(),
  tipo: TipoOlaEcomSchema,
  pedidos: entero,
  unidades: entero,
});

/** GET /api/planificar/olas-ecom?courier=&sameday=&tipo=&unidades=&incluirSu=&incompleta= — lee el WMS en vivo. */
export const PropuestaOlasEcomResponseSchema = z.object({
  filtro: z.object({
    courier: CourierEcomSchema,
    sameday: z.boolean(),
    tipo: TipoOlaEcomSchema,
    unidades: z.number().int().positive(),
    incluirSu: z.boolean(),
    incompleta: z.boolean(),
  }),
  leidoEn: z.iso.datetime({ offset: true }),
  /** 6 combinaciones (normal / same day × multi / su / awada) del courier pedido. */
  conteos: z.array(ConteoPendientesSchema),
  olas: z.array(OlaPropuestaSchema),
  /** Pedidos candidatos que no entraron en ninguna ola (sobrantes por no completar). */
  sobrantes: z.object({ pedidos: entero, unidades: entero }),
  /** Filas que no se pudieron leer (fecha o unidades ilegibles). */
  descartados: entero,
  sector: z.string(),
  picker: z.string().nullable(),
  modalidad: z.enum(["SM", "SU"]),
});
export type PropuestaOlasEcomResponse = z.infer<typeof PropuestaOlasEcomResponseSchema>;

/* ---------------- Corridas ---------------- */

export const EstadoCorridaEcomSchema = z.enum(["en_curso", "completa", "cortada", "cancelada", "error"]);
export type EstadoCorridaEcom = z.infer<typeof EstadoCorridaEcomSchema>;
/** `cancelada` = no se envió porque la corrida se canceló o se cortó. */
export const EstadoOlaEcomSchema = z.enum(["pendiente", "ok", "error", "omitida", "cancelada"]);
export type EstadoOlaEcom = z.infer<typeof EstadoOlaEcomSchema>;

/** POST /api/planificar/olas-ecom/corridas — el servidor rearma la propuesta con `filtro` y exige que cada ola sea una de ellas. */
export const CrearCorridaEcomBodySchema = z.object({
  confirmacion: z.literal(CONFIRMACION_CORRIDA, { error: `Escribí ${CONFIRMACION_CORRIDA} para confirmar la planificación.` }),
  filtro: FiltroOlasEcomSchema,
  olas: z
    .array(
      z.object({
        nombre: z.string().trim().min(1, "Toda ola necesita nombre.").max(MAX_LARGO_NOMBRE_OLA),
        paqueteIds: z.array(paqueteId).min(1),
      }),
    )
    .min(1, "Elegí al menos una ola.")
    .max(MAX_OLAS_POR_CORRIDA)
    .refine((olas) => {
      const ids = olas.flatMap((o) => o.paqueteIds);
      return new Set(ids).size === ids.length;
    }, "Un pedido figura en dos olas."),
  pausaSeg: z.number().int().min(0).max(300).default(PAUSA_SEG_POR_DEFECTO),
});
export type CrearCorridaEcomBody = z.infer<typeof CrearCorridaEcomBodySchema>;

export const OlaEcomSchema = z.object({
  id: entero,
  orden: z.number().int().min(1),
  nombre: z.string(),
  dia: z.iso.date(),
  pedidos: entero,
  unidades: entero,
  desde: z.string(),
  hasta: z.string(),
  estado: EstadoOlaEcomSchema,
  mensaje: z.string().nullable(),
  ejecutadaEn: z.iso.datetime({ offset: true }).nullable(),
});
export type OlaEcom = z.infer<typeof OlaEcomSchema>;

export const CorridaEcomSchema = z.object({
  id: entero,
  estado: EstadoCorridaEcomSchema,
  courier: CourierEcomSchema,
  sameday: z.boolean(),
  tipo: TipoOlaEcomSchema,
  sector: z.string(),
  picker: z.string().nullable(),
  modalidad: z.enum(["SM", "SU"]),
  pausaSeg: entero,
  olasPedidas: entero,
  olasOk: entero,
  olasError: entero,
  olasOmitidas: entero,
  olasCanceladas: entero,
  olasPendientes: entero,
  cortadaPorFallas: z.boolean(),
  mensaje: z.string().nullable(),
  creadaPor: z.string().nullable(),
  creadaEn: z.iso.datetime({ offset: true }),
  finalizadaEn: z.iso.datetime({ offset: true }).nullable(),
  olas: z.array(OlaEcomSchema),
});
export type CorridaEcom = z.infer<typeof CorridaEcomSchema>;

/** GET /api/planificar/olas-ecom/corridas — últimas 10 (la en curso primero). POST y cancelar devuelven `{ corrida }`. */
export const CorridasEcomResponseSchema = z.object({ corridas: z.array(CorridaEcomSchema) });
export const CorridaEcomResponseSchema = z.object({ corrida: CorridaEcomSchema });

/** POST /api/planificar/olas-ecom/corridas/[id]/siguiente — ESCRIBE EN EL WMS: ejecuta la siguiente ola pendiente. */
export const SiguienteEcomResponseSchema = z.object({
  corrida: CorridaEcomSchema,
  /** La ola recién ejecutada; null = no quedaba ninguna libre. */
  ola: OlaEcomSchema.nullable(),
  /** true = la pantalla espera `pausaSeg` y vuelve a llamar. */
  continuar: z.boolean(),
});
export type SiguienteEcomResponse = z.infer<typeof SiguienteEcomResponseSchema>;

/* ---------------- Errores / claves / rutas ---------------- */

export const ErrorOlasEcomSchema = z.object({
  error: z.enum(["NO_AUTENTICADO", "SIN_PERMISO", "INVALIDO", "CONFLICTO", "NO_ENCONTRADO", "WMS_LOGIN", "WMS_ERROR", "FALTA_CONFIG_WMS", "ERROR"]),
  mensaje: z.string(),
});
export type ErrorOlasEcom = z.infer<typeof ErrorOlasEcomSchema>;

export const olasEcomKeys = {
  todo: ["planificar", "olas-ecom"] as const,
  propuesta: (f: { courier: CourierEcom; sameday: boolean; tipo: TipoOlaEcom; unidades: number; incluirSu: boolean; incompleta: boolean }) =>
    [...olasEcomKeys.todo, "propuesta", f] as const,
  corridas: () => [...olasEcomKeys.todo, "corridas"] as const,
};

export const OLAS_ECOM_API = {
  propuesta: "/api/planificar/olas-ecom",
  corridas: "/api/planificar/olas-ecom/corridas",
  siguiente: (id: number) => `/api/planificar/olas-ecom/corridas/${id}/siguiente`,
  cancelar: (id: number) => `/api/planificar/olas-ecom/corridas/${id}/cancelar`,
};
