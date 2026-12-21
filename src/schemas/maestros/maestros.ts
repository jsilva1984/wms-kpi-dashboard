import { z } from "zod";

/**
 * CONTRATO F3 — Maestros compartidos (no son por marca) que alimentan los derivados de No Ecom.
 *
 *  - clientes: código de tienda → nombre, canal (+ datos opcionales del maestro del WMS).
 *  - grupos de clientes de despacho (Lunes Propios, Franquicias 1…) y sus miembros (un código
 *    puede estar en VARIOS grupos).
 *  - pedidos REMA manual: fuerzan tipo REMA aunque el nombre no diga "rema".
 *  - asignación manual pedido → grupo de clientes: gana siempre sobre la resolución por tienda.
 *
 * Lectura: usuarios con algún permiso de No Ecom (o admin). Escritura: solo admin.
 * Toda escritura dispara el recálculo de derivados de las tablas vigentes de No Ecom
 * (`recalcularDerivadosNoEcom`), así el cambio se ve sin volver a leer el WMS.
 *
 * Fuentes: supabase/migrations/*_maestros.sql, src/app/api/admin/maestros/*,
 * src/components/admin/maestros/*, src/lib/reglas/*.
 */

/* ---------------- Importación (filas que manda el navegador, ya normalizadas) ---------------- */
// Encabezados del CSV/pegado normalizados: minúsculas, sin acentos, no alfanumérico → "_".
// Todo como texto (se respetan ceros a la izquierda de los códigos).

const textoOpcional = z.string().trim().max(500).nullable().optional();

export const ClienteImportSchema = z.object({
  codigo: z.string().trim().min(1, { error: "Falta el código de tienda." }).max(50),
  nombre: z.string().trim().min(1, { error: "Falta el nombre." }).max(300),
  canal: textoOpcional,
  cp: textoOpcional,
  tipo_doc: textoOpcional,
  num_doc: textoOpcional,
  provincia: textoOpcional,
  localidad: textoOpcional,
  barrio: textoOpcional,
  calle: textoOpcional,
  num: textoOpcional,
  piso: textoOpcional,
  depto: textoOpcional,
  mail: textoOpcional,
  tel: textoOpcional,
  tipo: textoOpcional,
  borrado: textoOpcional,
});
export type ClienteImport = z.infer<typeof ClienteImportSchema>;

/** POST /api/admin/maestros/clientes — agrega solo los clientes nuevos (no borra ni modifica). */
export const ImportarClientesInputSchema = z.object({
  filas: z.array(ClienteImportSchema).min(1, { error: "El archivo no tiene filas." }).max(20000),
});
export type ImportarClientesInput = z.infer<typeof ImportarClientesInputSchema>;

/** Una fila = una membresía (grupo, código de cliente). */
export const MiembroGrupoImportSchema = z.object({
  grupo: z.string().trim().min(1, { error: "Falta el nombre del grupo." }).max(120),
  codigo_cliente: z.string().trim().min(1, { error: "Falta el código de cliente." }).max(50),
});
export type MiembroGrupoImport = z.infer<typeof MiembroGrupoImportSchema>;

/**
 * POST /api/admin/maestros/grupos — agrega sin borrar: crea los grupos nuevos (por nombre) e
 * inserta solo las membresías (código, grupo) que no existen. Nada se borra ni se modifica.
 */
export const ImportarGruposInputSchema = z.object({
  filas: z.array(MiembroGrupoImportSchema).min(1, { error: "El archivo no tiene filas." }).max(50000),
});
export type ImportarGruposInput = z.infer<typeof ImportarGruposInputSchema>;

/** Los grupos que debe tener un cliente (exactamente esos; [] = ninguno). */
export const GruposDeClienteSchema = z.object({
  codigo_cliente: z.string().trim().min(1, { error: "Falta el código de cliente." }).max(50),
  grupos: z
    .array(z.string().trim().min(1, { error: "Nombre de grupo vacío." }).max(120))
    .max(50)
    .transform((g) => [...new Set(g)]),
});
export type GruposDeCliente = z.infer<typeof GruposDeClienteSchema>;

export const MAX_CLIENTES_FIJAR = 5000;

/**
 * PUT /api/admin/maestros/grupos — fija los grupos de cada cliente del array (RPC
 * `maestros_grupos_fijar_clientes`): quita las membresías que no están y agrega las que faltan.
 * Sirve para quitar a un cliente de un grupo o moverlo. Los clientes que no vienen no se tocan.
 */
export const FijarGruposClientesInputSchema = z.object({
  clientes: z
    .array(GruposDeClienteSchema)
    .min(1, { error: "No hay clientes." })
    .max(MAX_CLIENTES_FIJAR)
    .refine((c) => new Set(c.map((x) => x.codigo_cliente)).size === c.length, {
      error: "Hay códigos de cliente repetidos.",
    }),
});
export type FijarGruposClientesInput = z.input<typeof FijarGruposClientesInputSchema>;

/**
 * Agrupa filas (grupo, código) por cliente para "Mover clientes": cada cliente queda solo con los
 * grupos que figuran en el archivo.
 */
export function agruparPorCliente(
  filas: readonly { grupo: string; codigo_cliente: string }[]
): { codigo_cliente: string; grupos: string[] }[] {
  const porCliente = new Map<string, Set<string>>();
  for (const f of filas) {
    const set = porCliente.get(f.codigo_cliente) ?? new Set<string>();
    set.add(f.grupo);
    porCliente.set(f.codigo_cliente, set);
  }
  return [...porCliente].map(([codigo_cliente, grupos]) => ({ codigo_cliente, grupos: [...grupos] }));
}

/** POST /api/admin/maestros/rema */
export const AgregarRemaInputSchema = z.object({
  pedido: z.string().trim().min(1, { error: "Ingresá el N° de pedido." }).max(50),
  nota: z.string().trim().max(300).nullable().optional(),
});
export type AgregarRemaInput = z.infer<typeof AgregarRemaInputSchema>;

/** POST /api/admin/maestros/asignaciones (upsert por pedido). */
export const AsignarGrupoInputSchema = z.object({
  pedido: z.string().trim().min(1, { error: "Ingresá el N° de pedido." }).max(50),
  grupoId: z.uuid({ error: "Elegí un grupo." }),
});
export type AsignarGrupoInput = z.infer<typeof AsignarGrupoInputSchema>;

/* ---------------- Lectura ---------------- */

export const GrupoClienteSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  miembros: z.number().int().nonnegative(),
  /** 1 = lunes … 5 = viernes según el nombre (§5.5); null si no se reconoce. */
  diaDespacho: z.number().int().min(1).max(5).nullable(),
});
export type GrupoCliente = z.infer<typeof GrupoClienteSchema>;

export const PedidoRemaSchema = z.object({
  pedido: z.string(),
  nota: z.string().nullable(),
  creadoEn: z.iso.datetime({ offset: true }),
  creadoPorEmail: z.string().nullable(),
});
export type PedidoRema = z.infer<typeof PedidoRemaSchema>;

export const AsignacionGrupoSchema = z.object({
  pedido: z.string(),
  grupoId: z.uuid(),
  grupoNombre: z.string(),
  creadoEn: z.iso.datetime({ offset: true }),
  creadoPorEmail: z.string().nullable(),
});
export type AsignacionGrupo = z.infer<typeof AsignacionGrupoSchema>;

/** GET /api/admin/maestros */
export const MaestrosResumenResponseSchema = z.object({
  clientes: z.object({
    total: z.number().int().nonnegative(),
    sinCanal: z.number().int().nonnegative(),
    /** Canales distintos con su cantidad de tiendas, orden desc. */
    canales: z.array(z.object({ canal: z.string(), tiendas: z.number().int().nonnegative() })),
    actualizadoEn: z.iso.datetime({ offset: true }).nullable(),
  }),
  grupos: z.array(GrupoClienteSchema),
  rema: z.array(PedidoRemaSchema),
  asignaciones: z.array(AsignacionGrupoSchema),
});
export type MaestrosResumenResponse = z.infer<typeof MaestrosResumenResponseSchema>;

/** Resultado del recálculo de derivados que corre después de cada escritura. */
export const RecalculoSchema = z.object({
  /** Filas de grupo_pedidos y grupo_tienda_pedidos actualizadas. */
  filas: z.object({
    grupo_pedidos: z.number().int().nonnegative(),
    grupo_tienda_pedidos: z.number().int().nonnegative(),
  }),
  duracionMs: z.number().int().nonnegative(),
});
export type Recalculo = z.infer<typeof RecalculoSchema>;

/** Respuesta de toda escritura de maestros. */
export const MaestrosEscrituraResponseSchema = z.object({
  /** Mensaje para el usuario ("2.178 clientes cargados."). */
  mensaje: z.string(),
  /** Asignaciones manuales borradas porque su grupo desapareció (solo import de grupos). */
  asignacionesBorradas: z.number().int().nonnegative().optional(),
  recalculo: RecalculoSchema,
});
export type MaestrosEscrituraResponse = z.infer<typeof MaestrosEscrituraResponseSchema>;

/* ---------------- Endpoints y keys ---------------- */
// Errores: mismo formato que Administración (`AdminErrorSchema` de src/schemas/admin/admin.ts).

export const MAESTROS_API = {
  resumen: "/api/admin/maestros",
  clientes: "/api/admin/maestros/clientes",
  grupos: "/api/admin/maestros/grupos",
  rema: "/api/admin/maestros/rema",
  /** DELETE */
  remaPedido: (pedido: string) => `/api/admin/maestros/rema?pedido=${encodeURIComponent(pedido)}`,
  asignaciones: "/api/admin/maestros/asignaciones",
  /** DELETE */
  asignacionPedido: (pedido: string) =>
    `/api/admin/maestros/asignaciones?pedido=${encodeURIComponent(pedido)}`,
  /** POST: recalcula derivados sin cambiar maestros. */
  recalcular: "/api/admin/maestros/recalcular",
} as const;

export const maestrosKeys = {
  resumen: ["admin", "maestros"] as const,
};
