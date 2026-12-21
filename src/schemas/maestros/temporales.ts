import { z } from "zod";

/**
 * CONTRATO — Maestro de grupos de clientes TEMPORAL (pedido del usuario 21/12/2026: cronograma especial por los
 * feriados 24-25/12 y 31/12-01/01; "se tiene que poder activar y desactivar según necesidad").
 *
 * Un temporal es una lista de EXCEPCIONES al maestro base (grupos_clientes_miembros): código de cliente → grupo.
 * Mientras está VIGENTE, `cargarMaestros` (src/lib/maestros/cargar.ts) reemplaza los grupos de esos códigos por el
 * grupo del temporal (uno solo por código); el resto de los clientes sigue con su grupo base. Lo usan la ingesta de
 * No Ecom, el recálculo de derivados y Planificar pedidos. Las asignaciones manuales pedido → grupo siguen ganando.
 *
 *  - Solo uno activo a la vez (índice único parcial). Activar uno desactiva el que estuviera activo.
 *  - VIGENTE = activo y (hasta es null o hasta >= hoy en Argentina). Pasado `hasta` deja de aplicarse solo
 *    (la próxima actualización de No Ecom o "Recalcular" vuelve al grupo base).
 *  - Activar / desactivar / guardar uno activo / borrar → recalcula derivados (recalcularDerivadosNoEcom).
 *    Lo ya planificado no cambia.
 *  - El grupo puede ser uno existente o uno nuevo (texto libre, ej. "Lunes 29 Especial"); en los nombres de ola se
 *    abrevia con abreviaturaGrupoCliente (días → LUN/MAR…; otros → el nombre en mayúsculas, 12 letras).
 *
 * Tablas: grupos_temporales, grupos_temporales_miembros (RLS select = lectores de No Ecom, igual que grupos_clientes).
 * Escritura: solo admin, por RPC (grupos_temporales_guardar / _activar / _eliminar).
 */

export const MAX_MIEMBROS_TEMPORAL = 2000;

const fecha = z.iso.date();
const fechaHora = z.iso.datetime({ offset: true });
const codigo = z.string().trim().min(1, { error: "Falta el código de cliente." }).max(50);
const grupo = z.string().trim().min(1, { error: "Falta el grupo." }).max(120);

/* ---------------- Lectura ---------------- */

export const GrupoTemporalResumenSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  /** Se desactiva solo después de esta fecha (inclusive hasta ese día). null = hasta que lo desactiven. */
  hasta: fecha.nullable(),
  activo: z.boolean(),
  /** activo y no vencido (hoy AR <= hasta). */
  vigente: z.boolean(),
  /** Cantidad de clientes que cambian de grupo. */
  cambios: z.number().int().nonnegative(),
  activadoEn: fechaHora.nullable(),
  activadoPorEmail: z.string().nullable(),
  actualizadoEn: fechaHora,
  creadoPorEmail: z.string().nullable(),
});
export type GrupoTemporalResumen = z.infer<typeof GrupoTemporalResumenSchema>;

/** Cliente del maestro base (para el editor: nombre y grupos actuales). */
export const ClienteBaseSchema = z.object({
  codigoCliente: z.string(),
  clienteNombre: z.string().nullable(),
  /** Grupos del maestro base (puede estar en varios o en ninguno). */
  grupos: z.array(z.string()),
});
export type ClienteBase = z.infer<typeof ClienteBaseSchema>;

/** GET /api/admin/maestros/temporales */
export const TemporalesResponseSchema = z.object({
  temporales: z.array(GrupoTemporalResumenSchema),
  /** Nombres de los grupos del maestro base (para elegir destino). */
  grupos: z.array(z.string()),
  /** Todos los clientes con membresía en el maestro base (y los que figuren en algún temporal). */
  base: z.array(ClienteBaseSchema),
});
export type TemporalesResponse = z.infer<typeof TemporalesResponseSchema>;

export const MiembroTemporalSchema = z.object({
  codigoCliente: z.string(),
  grupo: z.string(),
});
export type MiembroTemporal = z.infer<typeof MiembroTemporalSchema>;

/** GET /api/admin/maestros/temporales?id=<uuid> */
export const TemporalDetalleResponseSchema = z.object({
  temporal: GrupoTemporalResumenSchema,
  miembros: z.array(MiembroTemporalSchema),
});
export type TemporalDetalleResponse = z.infer<typeof TemporalDetalleResponseSchema>;

/* ---------------- Escritura (solo admin) ---------------- */

/** POST /api/admin/maestros/temporales — crea (sin id) o reemplaza (con id) nombre, hasta y TODOS los miembros. */
export const GuardarTemporalInputSchema = z.object({
  id: z.uuid().optional(),
  nombre: z.string().trim().min(1, { error: "Poné un nombre." }).max(80),
  hasta: fecha.nullable(),
  miembros: z
    .array(z.object({ codigoCliente: codigo, grupo }))
    .min(1, { error: "Cargá al menos un cliente." })
    .max(MAX_MIEMBROS_TEMPORAL, { error: `Máximo ${MAX_MIEMBROS_TEMPORAL} clientes.` })
    .refine((xs) => new Set(xs.map((x) => x.codigoCliente)).size === xs.length, { error: "Hay clientes repetidos." }),
});
export type GuardarTemporalInput = z.infer<typeof GuardarTemporalInputSchema>;

/** PATCH /api/admin/maestros/temporales — activa (desactiva el que estuviera activo) o desactiva. */
export const ActivarTemporalInputSchema = z.object({
  id: z.uuid(),
  activo: z.boolean(),
});
export type ActivarTemporalInput = z.infer<typeof ActivarTemporalInputSchema>;

/**
 * Respuesta de POST / PATCH / DELETE. `recalculo` = resultado del recálculo de derivados si se hizo (cambió lo
 * vigente); null si no hizo falta (ej. guardar uno inactivo).
 */
export const TemporalEscrituraResponseSchema = z.object({
  id: z.uuid().nullable(),
  mensaje: z.string(),
  recalculo: z
    .object({
      filas: z.object({ grupo_pedidos: z.number().int().nonnegative(), grupo_tienda_pedidos: z.number().int().nonnegative() }),
      duracionMs: z.number().int().nonnegative(),
    })
    .nullable(),
});
export type TemporalEscrituraResponse = z.infer<typeof TemporalEscrituraResponseSchema>;

/* ---------------- Aviso (cualquier lector de No Ecom) ---------------- */

/** GET /api/maestros/temporal-activo — el temporal vigente (para el banner de No Ecom y Planificar pedidos). */
export const TemporalActivoResponseSchema = z.object({
  activo: z
    .object({ id: z.uuid(), nombre: z.string(), hasta: fecha.nullable(), cambios: z.number().int().nonnegative() })
    .nullable(),
});
export type TemporalActivoResponse = z.infer<typeof TemporalActivoResponseSchema>;

export const TEMPORALES_API = {
  /** GET (lista / ?id= detalle), POST guardar, PATCH activar, DELETE ?id= (solo inactivos). */
  base: "/api/admin/maestros/temporales",
  detalle: (id: string) => `/api/admin/maestros/temporales?id=${encodeURIComponent(id)}`,
  activo: "/api/maestros/temporal-activo",
} as const;

export const temporalesKeys = {
  lista: ["admin", "maestros", "temporales"] as const,
  detalle: (id: string) => ["admin", "maestros", "temporales", id] as const,
  activo: ["maestros", "temporal-activo"] as const,
};
