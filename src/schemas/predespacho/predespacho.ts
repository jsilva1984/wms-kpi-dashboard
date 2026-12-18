import { z } from "zod";

/**
 * CONTRATO — Predespacho, en dos ORÍGENES que comparten planes y ejecución:
 *   remanentes  Status Remanentes › Predespacho (remanentes.predespacho / remanentes.predespacho_ejecutar):
 *               plan con un cliente destino; SIEMPRE reasigna al destino.
 *   despacho    Pendiente de Despacho › Predespacho (despacho.predespacho / despacho.predespacho_ejecutar):
 *               sin cliente: cada contenedor ya tiene su local en el WMS; NUNCA reasigna. Se arma pegando
 *               contenedores o con "Armar plan de predespacho" desde los filtros de Propios.
 *
 * Un PLAN = contenedores ya preparados + el cliente (local) destino. Al predespachar un plan, por cada contenedor:
 *   1. Pre despacho del WMS (GET pallet/find_pre_despacho?numero=): tiene que figurar y con el remito PENDIENTE.
 *      Con remito ya generado se saltea (nunca se reasigna: el remito impreso toma el cliente actual del contenedor).
 *   2. (solo remanentes) Si el cliente o el lugar de entrega no son los del destino → REASIGNA (Contenedores › Editar):
 *      POST pallet/validar_edicion {palletId} y POST pallet/actualizar con los campos actuales + clienteId + sucursalId.
 *      En Remanentes siempre se reasigna al destino del plan.
 *   3. Un único POST despacho/imprimir_pre_remito_pdf con todos los palletId listos → genera los remitos y devuelve
 *      el PDF (se guarda para descargarlo). Después se verifica cada remito (pendiente_envio=generado).
 * Los planes se ejecutan de a uno (la UI los encadena con 1 s de pausa). Un plan solo se ejecuta una vez.
 */

export const ORIGENES_PREDESPACHO = ["remanentes", "despacho"] as const;
export const OrigenPredespachoSchema = z.enum(ORIGENES_PREDESPACHO);
export type OrigenPredespacho = z.infer<typeof OrigenPredespachoSchema>;

/* ---------------- Clientes del WMS ---------------- */

export const ClienteWmsSchema = z.object({
  /** Id interno del WMS (no es el código): `cliente/find_all` → clienteId. */
  clienteId: z.number().int().positive(),
  codigo: z.string(),
  nombre: z.string(),
});
export type ClienteWms = z.infer<typeof ClienteWmsSchema>;

/** GET /api/remanentes/predespacho/clientes?q=texto (≥ 2 letras; busca en código y nombre, por cualquier parte). */
export const ClientesWmsResponseSchema = z.object({ clientes: z.array(ClienteWmsSchema) });

/* ---------------- Validación ---------------- */

/**
 * LISTO         en Pre despacho, remito pendiente, ya en el cliente destino
 * REASIGNAR     en Pre despacho, remito pendiente, en otro cliente → se reasigna al predespachar
 * CON_REMITO    ya tiene el remito generado → no se incluye
 * NO_ENCONTRADO no figura en Pre despacho → no se incluye
 * EN_OTRO_PLAN  ya está en otro plan pendiente → no se incluye
 * SIN_CLIENTE   (despacho) en Pre despacho pero sin local asignado en el WMS → no se incluye
 */
export const VALIDACIONES = ["LISTO", "REASIGNAR", "CON_REMITO", "NO_ENCONTRADO", "EN_OTRO_PLAN", "SIN_CLIENTE"] as const;
export const ValidacionSchema = z.enum(VALIDACIONES);
export type Validacion = z.infer<typeof ValidacionSchema>;
export const VALIDACION_INCLUIBLE: Record<Validacion, boolean> = {
  LISTO: true,
  REASIGNAR: true,
  CON_REMITO: false,
  NO_ENCONTRADO: false,
  EN_OTRO_PLAN: false,
  SIN_CLIENTE: false,
};

/**
 * Corrección posible de un contenedor que NO figura en Pre despacho (solo remanentes, validacion NO_ENCONTRADO).
 * El Pre despacho del WMS solo muestra contenedores CERRADOS (estado "_C"), con cliente (local) y con el tipo de ese
 * estado (CI para PA_CARGA_INICIAL_C, DP para PA_FINISHING_C).
 *   estadoNuevo   el estado cerrado al que pasa: el mismo valor con "_C" en vez de "_A"
 *                 (PA_CARGA_INICIAL_A → PA_CARGA_INICIAL_C, PA_FINISHING_A → PA_FINISHING_C); null si ya está en "_C".
 *   asignarLocal  true si no tiene cliente en el WMS → se le asigna el local elegido (por defecto el destino del plan).
 * Se corrige con Contenedores › Editar (pallet/validar_edicion + pallet/actualizar con estadoId, clienteId, sucursalId).
 */
export const CorreccionSchema = z.object({
  estadoNuevo: z.string().nullable(),
  asignarLocal: z.boolean(),
  /**
   * El Pre despacho además exige el TIPO que corresponde al estado cerrado (verificado: los 5.483 pendientes son
   * CI + PA_CARGA_INICIAL_C o DP + PA_FINISHING_C). Tipo al que pasa ("GU" → "CI"); null si ya es el correcto.
   */
  tipoNuevo: z.string().nullable().default(null),
  /** Tipo actual en el WMS ("GU"), para mostrar el cambio. */
  tipoActual: z.string().nullable().default(null),
});

/** Tipo de contenedor que exige el Pre despacho para cada estado cerrado. */
export const TIPO_POR_ESTADO_CERRADO: Readonly<Record<string, string>> = {
  PA_CARGA_INICIAL_C: "CI",
  PA_FINISHING_C: "DP",
};
export type Correccion = z.infer<typeof CorreccionSchema>;

export const ContenedorValidadoSchema = z.object({
  contenedor: z.string(),
  validacion: ValidacionSchema,
  /** Cliente actual en el Pre despacho del WMS ("1198 - VILLA DEVOTO - CHEEK S.A."), si figura. */
  clienteActual: z.string().nullable(),
  unidades: z.number().nullable(),
  remito: z.string().nullable(),
  /** Nombre del plan pendiente que ya lo tiene (EN_OTRO_PLAN). */
  otroPlan: z.string().nullable(),
  /**
   * NO_ENCONTRADO (remanentes): estado del contenedor en Contenedores del WMS ("PA_CARGA_INICIAL_A"); null si no
   * existe en el WMS o en los demás casos. Default null: los planes guardados antes no lo tienen.
   */
  estadoWms: z.string().nullable().default(null),
  /** NO_ENCONTRADO (remanentes): qué se le corrige para que entre a Pre despacho; null = no se puede corregir. */
  correccion: CorreccionSchema.nullable().default(null),
});
export type ContenedorValidado = z.infer<typeof ContenedorValidadoSchema>;

/** ¿Se puede corregir desde el tablero? */
export const esCorregible = (c: Pick<ContenedorValidado, "validacion" | "correccion">) =>
  c.validacion === "NO_ENCONTRADO" &&
  c.correccion !== null &&
  (c.correccion.estadoNuevo !== null || c.correccion.asignarLocal || c.correccion.tipoNuevo !== null);

const Contenedor = z.string().trim().toUpperCase().regex(/^[A-Z]{2}\d{3,12}$/, "Contenedor inválido (ej. CI1332764).");

/** Máximo por plan; en despacho se pueden mandar más y se dividen en varios planes. */
export const MAX_POR_PLAN = 100;
export const MAX_DESPACHO = 500;

/** POST /api/remanentes/predespacho/validar → `ValidarResponse`. */
export const ValidarBodySchema = z
  .object({
    origen: OrigenPredespachoSchema.default("remanentes"),
    contenedores: z.array(Contenedor).min(1, "Pegá al menos un contenedor.").max(MAX_DESPACHO, `Máximo ${MAX_DESPACHO} contenedores.`),
    /** Cliente destino elegido (remanentes: obligatorio, para marcar LISTO / REASIGNAR). */
    clienteId: z.number().int().positive().optional(),
  })
  .refine((b) => b.origen !== "remanentes" || b.clienteId !== undefined, { message: "Elegí el cliente destino.", path: ["clienteId"] })
  .refine((b) => b.origen !== "remanentes" || b.contenedores.length <= MAX_POR_PLAN, {
    message: `Máximo ${MAX_POR_PLAN} contenedores por plan.`,
    path: ["contenedores"],
  });
export type ValidarBody = z.infer<typeof ValidarBodySchema>;
export const ValidarResponseSchema = z.object({ contenedores: z.array(ContenedorValidadoSchema) });
export type ValidarResponse = z.infer<typeof ValidarResponseSchema>;

/* ---------------- Planes ---------------- */

export const ESTADOS_PLAN = ["PENDIENTE", "EJECUTANDO", "EJECUTADO", "PARCIAL", "ERROR"] as const;
export const EstadoPlanSchema = z.enum(ESTADOS_PLAN);
export type EstadoPlan = z.infer<typeof EstadoPlanSchema>;

/** Resultado por contenedor de una ejecución. */
export const ResultadoContenedorSchema = z.object({
  contenedor: z.string(),
  ok: z.boolean(),
  /** Cliente anterior si se reasignó ("1198 - VILLA DEVOTO…"); null si no hizo falta. */
  reasignadoDesde: z.string().nullable(),
  remito: z.string().nullable(),
  /** Motivo si no se predespachó. */
  error: z.string().nullable(),
});
export type ResultadoContenedor = z.infer<typeof ResultadoContenedorSchema>;

const fechaHora = z.iso.datetime({ offset: true });

export const PlanSchema = z.object({
  id: z.uuid(),
  origen: OrigenPredespachoSchema,
  nombre: z.string(),
  /** remanentes: cliente destino. despacho: null (o el local, si todos los contenedores son del mismo). */
  clienteId: z.number().int().nullable(),
  clienteCodigo: z.string().nullable(),
  clienteNombre: z.string().nullable(),
  /** Contenedores guardados con su validación al armar el plan. */
  contenedores: z.array(ContenedorValidadoSchema),
  unidades: z.number(),
  estado: EstadoPlanSchema,
  creadoPor: z.string().nullable(),
  creadoEn: fechaHora,
  ejecutadoPor: z.string().nullable(),
  ejecutadoEn: fechaHora.nullable(),
  resultados: z.array(ResultadoContenedorSchema),
  /** Mensaje general si la ejecución falló (ERROR) o quedó incompleta. */
  mensaje: z.string().nullable(),
  tienePdf: z.boolean(),
});
export type Plan = z.infer<typeof PlanSchema>;

/** GET /api/remanentes/predespacho?origen= → planes pendientes y los ejecutados de los últimos 30 días de ese origen. */
export const PredespachoResponseSchema = z.object({
  pendientes: z.array(PlanSchema),
  ejecutados: z.array(PlanSchema),
  puedeEjecutar: z.boolean(),
});
export type PredespachoResponse = z.infer<typeof PredespachoResponseSchema>;

/**
 * POST /api/remanentes/predespacho → crea el/los plan(es) (revalida en el WMS) y responde `CrearPlanResponse`.
 * despacho: más de 100 contenedores se dividen en varios planes; `porLocal` arma un plan por local.
 */
export const CrearPlanBodySchema = z
  .object({
    origen: OrigenPredespachoSchema.default("remanentes"),
    nombre: z.string().trim().min(1, "Poné un nombre al plan.").max(100),
    clienteId: z.number().int().positive().optional(),
    contenedores: z.array(Contenedor).min(1, "Pegá al menos un contenedor.").max(MAX_DESPACHO, `Máximo ${MAX_DESPACHO} contenedores.`),
    porLocal: z.boolean().default(false),
  })
  .refine((b) => b.origen !== "remanentes" || b.clienteId !== undefined, { message: "Elegí el cliente destino.", path: ["clienteId"] })
  .refine((b) => b.origen !== "remanentes" || b.contenedores.length <= MAX_POR_PLAN, {
    message: `Máximo ${MAX_POR_PLAN} contenedores por plan.`,
    path: ["contenedores"],
  });
export type CrearPlanBody = z.infer<typeof CrearPlanBodySchema>;
export type CrearPlanEntrada = z.input<typeof CrearPlanBodySchema>;

/** Respuesta de crear: la vista + cuántos planes se crearon y qué quedó afuera. */
export const CrearPlanResponseSchema = PredespachoResponseSchema.extend({
  creados: z.array(z.object({ id: z.uuid(), nombre: z.string(), contenedores: z.number().int() })),
  excluidos: z.array(ContenedorValidadoSchema),
});
export type CrearPlanResponse = z.infer<typeof CrearPlanResponseSchema>;

/** POST /api/remanentes/predespacho/ejecutar { plan, confirmacion: "GUARDAR" } → `EjecutarResponse` (remanentes.predespacho_ejecutar). */
export const EjecutarBodySchema = z.object({ plan: z.uuid(), confirmacion: z.literal("GUARDAR") });
export type EjecutarBody = z.infer<typeof EjecutarBodySchema>;
export const EjecutarResponseSchema = z.object({ plan: PlanSchema });
export type EjecutarResponse = z.infer<typeof EjecutarResponseSchema>;

/* ---------------- Corregir contenedores (ESCRIBE en el WMS; solo remanentes) ---------------- */

/**
 * POST /api/remanentes/predespacho/corregir → `CorregirResponse` (permiso remanentes.predespacho_ejecutar).
 * Por cada contenedor (de a uno, sin reintentos), con datos RELEÍDOS del WMS (no se confía en el cliente):
 *   - si ya figura en Pre despacho → no se toca (ok, "Ya figura en Pre despacho").
 *   - si no es corregible (estado que no termina en _A/_C, no existe, ya cerrado y con local) → error, no se toca.
 *   - pallet/validar_edicion {palletId} (EXITO) y pallet/actualizar con los campos actuales + tipo CI/DP + estadoId del "_C"
 *     (si estaba en "_A") + clienteId/sucursalId del local elegido (solo si no tenía cliente; si tenía, se conservan).
 *   - relee el contenedor y verifica estado y cliente nuevos.
 * Al final revalida TODOS los `contenedores` contra `destinoId` (como /validar) y los devuelve.
 */
export const CorregirBodySchema = z.object({
  /** Los contenedores a corregir (los que el usuario dejó tildados). */
  contenedores: z.array(Contenedor).min(1, "Elegí al menos un contenedor.").max(MAX_POR_PLAN, `Máximo ${MAX_POR_PLAN} contenedores.`),
  /** Cliente destino del plan (para revalidar). */
  destinoId: z.number().int().positive(),
  /** Local a asignar a los que no tienen cliente (por defecto = destinoId). */
  clienteId: z.number().int().positive(),
  /** Todos los contenedores del plan en armado, para revalidarlos juntos (≤ MAX_POR_PLAN). */
  todos: z.array(Contenedor).min(1).max(MAX_POR_PLAN),
  confirmacion: z.literal("CORREGIR"),
});
export type CorregirBody = z.infer<typeof CorregirBodySchema>;

export const ResultadoCorreccionSchema = z.object({
  contenedor: z.string(),
  ok: z.boolean(),
  /** "PA_CARGA_INICIAL_A" → "PA_CARGA_INICIAL_C"; iguales si no cambió. null si no se pudo leer. */
  estadoAntes: z.string().nullable(),
  estadoDespues: z.string().nullable(),
  /** "1116 - SAN JUSTO - CHEEK S.A." o null si no tenía. */
  localAntes: z.string().nullable(),
  localDespues: z.string().nullable(),
  /** Tipo de contenedor antes → después ("GU" → "CI"). */
  tipoAntes: z.string().nullable(),
  tipoDespues: z.string().nullable(),
  /** Motivo si no se corrigió (o aviso, ej. "Ya figura en Pre despacho"). */
  mensaje: z.string().nullable(),
});
export type ResultadoCorreccion = z.infer<typeof ResultadoCorreccionSchema>;

export const CorregirResponseSchema = z.object({
  resultados: z.array(ResultadoCorreccionSchema),
  /** Revalidación de `todos` contra el destino, en el mismo orden. */
  contenedores: z.array(ContenedorValidadoSchema),
});
export type CorregirResponse = z.infer<typeof CorregirResponseSchema>;

export const PREDESPACHO_API = {
  /** POST `CorregirBody` → `CorregirResponse` (solo remanentes; escribe en el WMS). */
  corregir: "/api/remanentes/predespacho/corregir",
  /** GET `?origen=` vista; POST crear plan(es); DELETE `?plan=<uuid>` (solo pendientes) → `PredespachoResponse`. */
  base: "/api/remanentes/predespacho",
  clientes: "/api/remanentes/predespacho/clientes",
  validar: "/api/remanentes/predespacho/validar",
  ejecutar: "/api/remanentes/predespacho/ejecutar",
  /** GET `?plan=<uuid>` → application/pdf (los remitos que devolvió el WMS). */
  pdf: "/api/remanentes/predespacho/pdf",
} as const;

export const predespachoKeys = {
  todo: ["predespacho"] as const,
  vista: (origen: OrigenPredespacho) => [...predespachoKeys.todo, "vista", origen] as const,
  clientes: (q: string) => [...predespachoKeys.todo, "clientes", q] as const,
};

/** Pausa entre planes al ejecutar varios. */
export const PAUSA_ENTRE_PLANES_MS = 1000;

/** Páginas de cada origen (para links "Ir a Predespacho"). */
export const PAGINA_PREDESPACHO: Record<OrigenPredespacho, string> = {
  remanentes: "/remanentes/predespacho",
  despacho: "/pendiente-despacho/predespacho",
};
