import { z } from "zod";

/**
 * CONTRATO — Status Remanentes › Predespacho (permisos remanentes.predespacho / remanentes.predespacho_ejecutar).
 *
 * Un PLAN = contenedores ya preparados + el cliente (local) destino. Al predespachar un plan, por cada contenedor:
 *   1. Pre despacho del WMS (GET pallet/find_pre_despacho?numero=): tiene que figurar y con el remito PENDIENTE.
 *      Con remito ya generado se saltea (nunca se reasigna: el remito impreso toma el cliente actual del contenedor).
 *   2. Si el cliente o el lugar de entrega no son los del destino → REASIGNA (pantalla Contenedores › Editar):
 *      POST pallet/validar_edicion {palletId} y POST pallet/actualizar con los campos actuales + clienteId + sucursalId.
 *      En Remanentes siempre se reasigna al destino del plan.
 *   3. Un único POST despacho/imprimir_pre_remito_pdf con todos los palletId listos → genera los remitos y devuelve
 *      el PDF (se guarda para descargarlo). Después se verifica cada remito (pendiente_envio=generado).
 * Los planes se ejecutan de a uno (la UI los encadena con 1 s de pausa). Un plan solo se ejecuta una vez.
 */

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
 */
export const VALIDACIONES = ["LISTO", "REASIGNAR", "CON_REMITO", "NO_ENCONTRADO", "EN_OTRO_PLAN"] as const;
export const ValidacionSchema = z.enum(VALIDACIONES);
export type Validacion = z.infer<typeof ValidacionSchema>;
export const VALIDACION_INCLUIBLE: Record<Validacion, boolean> = {
  LISTO: true,
  REASIGNAR: true,
  CON_REMITO: false,
  NO_ENCONTRADO: false,
  EN_OTRO_PLAN: false,
};

export const ContenedorValidadoSchema = z.object({
  contenedor: z.string(),
  validacion: ValidacionSchema,
  /** Cliente actual en el Pre despacho del WMS ("1198 - VILLA DEVOTO - CHEEK S.A."), si figura. */
  clienteActual: z.string().nullable(),
  unidades: z.number().nullable(),
  remito: z.string().nullable(),
  /** Nombre del plan pendiente que ya lo tiene (EN_OTRO_PLAN). */
  otroPlan: z.string().nullable(),
});
export type ContenedorValidado = z.infer<typeof ContenedorValidadoSchema>;

const Contenedor = z.string().trim().toUpperCase().regex(/^[A-Z]{2}\d{3,12}$/, "Contenedor inválido (ej. CI1332764).");

/** POST /api/remanentes/predespacho/validar → `ValidarResponse`. */
export const ValidarBodySchema = z.object({
  contenedores: z.array(Contenedor).min(1, "Pegá al menos un contenedor.").max(100, "Máximo 100 contenedores por plan."),
  /** Cliente destino elegido (para marcar LISTO / REASIGNAR). */
  clienteId: z.number().int().positive(),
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
  nombre: z.string(),
  clienteId: z.number().int(),
  clienteCodigo: z.string(),
  clienteNombre: z.string(),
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

/** GET /api/remanentes/predespacho → planes pendientes y los ejecutados de los últimos 30 días. */
export const PredespachoResponseSchema = z.object({
  pendientes: z.array(PlanSchema),
  ejecutados: z.array(PlanSchema),
  puedeEjecutar: z.boolean(),
});
export type PredespachoResponse = z.infer<typeof PredespachoResponseSchema>;

/** POST /api/remanentes/predespacho → crea el plan (revalida en el WMS) y responde `PredespachoResponse`. */
export const CrearPlanBodySchema = z.object({
  nombre: z.string().trim().min(1, "Poné un nombre al plan.").max(120),
  clienteId: z.number().int().positive(),
  contenedores: ValidarBodySchema.shape.contenedores,
});
export type CrearPlanBody = z.infer<typeof CrearPlanBodySchema>;

/** POST /api/remanentes/predespacho/ejecutar { plan, confirmacion: "GUARDAR" } → `EjecutarResponse` (remanentes.predespacho_ejecutar). */
export const EjecutarBodySchema = z.object({ plan: z.uuid(), confirmacion: z.literal("GUARDAR") });
export type EjecutarBody = z.infer<typeof EjecutarBodySchema>;
export const EjecutarResponseSchema = z.object({ plan: PlanSchema });
export type EjecutarResponse = z.infer<typeof EjecutarResponseSchema>;

export const PREDESPACHO_API = {
  /** GET vista; POST crear plan; DELETE `?plan=<uuid>` (solo pendientes) → `PredespachoResponse`. */
  base: "/api/remanentes/predespacho",
  clientes: "/api/remanentes/predespacho/clientes",
  validar: "/api/remanentes/predespacho/validar",
  ejecutar: "/api/remanentes/predespacho/ejecutar",
  /** GET `?plan=<uuid>` → application/pdf (los remitos que devolvió el WMS). */
  pdf: "/api/remanentes/predespacho/pdf",
} as const;

export const predespachoKeys = {
  todo: ["predespacho"] as const,
  vista: () => [...predespachoKeys.todo, "vista"] as const,
  clientes: (q: string) => [...predespachoKeys.todo, "clientes", q] as const,
};

/** Pausa entre planes al ejecutar varios. */
export const PAUSA_ENTRE_PLANES_MS = 1000;
