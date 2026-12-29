import { z } from "zod";
import {
  MarcaSchema,
  PermisoOtorgadoSchema,
  PermisoSchema,
  type Permiso,
} from "@/schemas/auth/permisos";

/**
 * CONTRATO F1 — Administración (usuarios, marcas, permisos, auditoría).
 *
 * Todas las rutas /api/admin/* exigen `perfiles.es_admin` (wrapper `conAdmin`)
 * y usan el JWT del usuario (RLS). No hay invitaciones: los usuarios se
 * registran solos en /registro y el admin les otorga permisos.
 *
 * SQL asociado: supabase/migrations/20261209124854_admin.sql
 *  - perfiles.email (sincronizado desde auth.users)
 *  - auditoria + vista auditoria_detalle (security_invoker)
 *  - rpc aplicar_permisos(p_user, p_otorgar, p_revocar) (security invoker, atómica)
 */

/* ---------------- Usuarios ---------------- */

export const UsuarioAdminSchema = z.object({
  userId: z.uuid(),
  email: z.string(),
  nombre: z.string().nullable(),
  esAdmin: z.boolean(),
  creadoEn: z.iso.datetime({ offset: true }),
  /** Cantidad total de permisos otorgados (filas de usuario_marca_permiso). */
  cantidadPermisos: z.number().int().nonnegative(),
  /** IDs de marcas donde tiene al menos un permiso. */
  marcaIds: z.array(z.uuid()),
});
export type UsuarioAdmin = z.infer<typeof UsuarioAdminSchema>;

export const UsuariosAdminResponseSchema = z.array(UsuarioAdminSchema);

export const UsuarioDetalleResponseSchema = z.object({
  usuario: UsuarioAdminSchema,
  permisos: z.array(PermisoOtorgadoSchema),
});
export type UsuarioDetalleResponse = z.infer<typeof UsuarioDetalleResponseSchema>;

/** PATCH /api/admin/usuarios/[id] */
export const ActualizarUsuarioInputSchema = z
  .object({
    nombre: z.string().trim().min(1).max(120).optional(),
    esAdmin: z.boolean().optional(),
  })
  .refine((v) => v.nombre !== undefined || v.esAdmin !== undefined, {
    error: "Nada para actualizar.",
  });
export type ActualizarUsuarioInput = z.infer<typeof ActualizarUsuarioInputSchema>;

/** PUT /api/admin/usuarios/[id]/permisos — diff atómico. Responde UsuarioDetalleResponse. */
export const AplicarPermisosInputSchema = z.object({
  otorgar: z.array(PermisoOtorgadoSchema).max(2000),
  revocar: z.array(PermisoOtorgadoSchema).max(2000),
});
export type AplicarPermisosInput = z.infer<typeof AplicarPermisosInputSchema>;

/* ---------------- Marcas ---------------- */

export const MarcaAdminSchema = MarcaSchema.extend({
  activa: z.boolean(),
  creadaEn: z.iso.datetime({ offset: true }),
});
export type MarcaAdmin = z.infer<typeof MarcaAdminSchema>;
export const MarcasAdminResponseSchema = z.array(MarcaAdminSchema);

/** POST /api/admin/marcas (siempre tipo 'seller'). */
export const CrearMarcaInputSchema = z.object({
  nombre: z.string().trim().min(1).max(60),
  nombreWms: z.string().min(1).max(120), // sin trim: razon_social exacta
  wmsSellerId: z.number().int().positive().nullable(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable(),
});
export type CrearMarcaInput = z.infer<typeof CrearMarcaInputSchema>;

/** PATCH /api/admin/marcas/[id]. Las marcas no se borran: se desactivan. */
export const ActualizarMarcaInputSchema = z.object({
  nombre: z.string().trim().min(1).max(60).optional(),
  nombreWms: z.string().min(1).max(120).optional(),
  wmsSellerId: z.number().int().positive().nullable().optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable().optional(),
  activa: z.boolean().optional(),
});
export type ActualizarMarcaInput = z.infer<typeof ActualizarMarcaInputSchema>;

/* ---------------- Auditoría ---------------- */

export const EntidadAuditoriaSchema = z.enum(["permiso", "perfil", "marca"]);
export const AccionAuditoriaSchema = z.enum([
  "otorgar",
  "revocar",
  "crear",
  "actualizar",
  "eliminar",
]);

export const AuditoriaEntradaSchema = z.object({
  id: z.uuid(),
  creadoEn: z.iso.datetime({ offset: true }),
  actorEmail: z.string().nullable(), // null = sistema / service role
  entidad: EntidadAuditoriaSchema,
  accion: AccionAuditoriaSchema,
  usuarioEmail: z.string().nullable(),
  marcaNombre: z.string().nullable(),
  permiso: PermisoSchema.nullable(),
  detalle: z.record(z.string(), z.unknown()),
});
export type AuditoriaEntrada = z.infer<typeof AuditoriaEntradaSchema>;

/** GET /api/admin/auditoria?limite=100&antes=<iso> — orden descendente. */
export const AuditoriaResponseSchema = z.object({
  entradas: z.array(AuditoriaEntradaSchema),
  /** creadoEn de la última entrada si puede haber más; si no, null. */
  siguienteAntes: z.iso.datetime({ offset: true }).nullable(),
});
export type AuditoriaResponse = z.infer<typeof AuditoriaResponseSchema>;

/* ---------------- Errores ---------------- */

export const AdminErrorSchema = z.object({
  error: z.enum([
    "NO_AUTENTICADO",
    "SOLO_ADMIN",
    "DATOS_INVALIDOS",
    "NO_ENCONTRADO",
    "YA_EXISTE",
    "AUTO_DEGRADACION", // un admin no puede quitarse a sí mismo el rol
    "ERROR_INTERNO",
  ]),
  mensaje: z.string(),
});
export type AdminError = z.infer<typeof AdminErrorSchema>;

/* ---------------- Plantillas de rol ---------------- */

export const PLANTILLAS_ROL = [
  {
    id: "lectura_status",
    nombre: "Lectura Status",
    descripcion: "Las 9 pantallas de Status de Preparación, sin acciones.",
    permisos: [
      "noecom.resumen",
      "noecom.por_fecha",
      "noecom.por_pedidos",
      "noecom.por_clientes",
      "noecom.pendientes",
      "ecom.resumen",
      "ecom.por_fecha",
      "ecom.por_pedidos",
      "ecom.pendientes",
    ],
  },
  {
    id: "supervisor",
    nombre: "Supervisor",
    descripcion: "Todo: pantallas, actualizar desde WMS, exportar e importar.",
    permisos: [
      "noecom.resumen",
      "noecom.por_fecha",
      "noecom.por_pedidos",
      "noecom.por_clientes",
      "noecom.pendientes",
      "noecom.planificar",
      "noecom.actualizar",
      "noecom.exportar",
      "ecom.resumen",
      "ecom.por_fecha",
      "ecom.por_pedidos",
      "ecom.pendientes",
      "ecom.planificar",
      "ecom.actualizar",
      "ecom.exportar",
      "produccion.resumen",
      "produccion.importar",
      "produccion.actualizar",
      "productividad.ver",
      "productividad.actualizar",
      "productividad.configurar",
      "despacho.clientes",
      "despacho.propios",
      "despacho.actualizar",
      "despacho.predespacho",
      "despacho.predespacho_ejecutar",
      "carga_inicial.resumen",
      "carga_inicial.colecciones",
      "carga_inicial.datos",
      "carga_inicial.actualizar",
      "carga_inicial.eliminar",
      "carga_inicial.avance",
      "remanentes.resumen",
      "remanentes.datos",
      "remanentes.actualizar",
      "remanentes.eliminar",
      "remanentes.ocultar",
      "remanentes.avance",
      "remanentes.seguimiento",
      "remanentes.seguimiento_importar",
      "remanentes.seguimiento_eliminar",
      "remanentes.predespacho",
      "remanentes.predespacho_ejecutar",
      "exportaciones.pl",
      "exportaciones.rotulos",
      "exportaciones.clientes",
      "expedicion.etiquetas",
      "expedicion.para_imprimir",
      "expedicion.guias_impresas",
      "expedicion.marcar_impresas",
      "expedicion.interlocales",
      "expedicion.hoja_ruta",
      "expedicion.historico_despachados",
      "expedicion.control_bultos",
      "expedicion.historico_escaneos",
      "precios.transferir",
      "ciclo.ver",
      "ciclo.actualizar",
    ],
  },
  {
    id: "produccion",
    nombre: "Producción",
    descripcion: "Resumen de Producción e importación de Excel.",
    permisos: ["produccion.resumen", "produccion.importar"],
  },
  {
    id: "productividad",
    nombre: "Productividad del CD",
    descripcion: "Tablero de productividad del CD: ver y actualizar.",
    permisos: ["productividad.ver", "productividad.actualizar"],
  },
  {
    id: "despacho",
    nombre: "Pendiente de Despacho",
    descripcion: "Clientes y Propios pendientes de despacho: ver, actualizar desde el WMS y predespachar.",
    permisos: ["despacho.clientes", "despacho.propios", "despacho.actualizar", "despacho.predespacho", "despacho.predespacho_ejecutar"],
  },
  {
    id: "carga_inicial",
    nombre: "Status Carga Inicial",
    descripcion: "Resumen y Colecciones de Carga Inicial y actualizar desde el WMS.",
    permisos: ["carga_inicial.resumen", "carga_inicial.colecciones", "carga_inicial.avance", "carga_inicial.actualizar"],
  },
  {
    id: "remanentes",
    nombre: "Status Remanentes",
    descripcion: "Resumen de Remanentes y actualizar desde el WMS.",
    permisos: ["remanentes.resumen", "remanentes.avance", "remanentes.seguimiento", "remanentes.actualizar"],
  },
  {
    id: "exportaciones",
    nombre: "Exportaciones",
    descripcion: "Crear PL y rótulos de exportación (los clientes por país los edita un supervisor).",
    permisos: ["exportaciones.pl", "exportaciones.rotulos"],
  },
  {
    id: "expedicion",
    nombre: "Expedición",
    descripcion: "Etiquetas interlocal en la Zebra, impresión de guías y remitos, interlocales, hojas de ruta y control de bultos.",
    permisos: [
      "expedicion.etiquetas",
      "expedicion.para_imprimir",
      "expedicion.guias_impresas",
      "expedicion.interlocales",
      "expedicion.hoja_ruta",
      "expedicion.historico_despachados",
      "expedicion.control_bultos",
      "expedicion.historico_escaneos",
    ],
  },
  {
    id: "precios",
    nombre: "Precios",
    descripcion: "Validar SKU (PT más nueva con stock) y transferirlos a una PA del sector de precios.",
    permisos: ["precios.transferir"],
  },
  {
    id: "ciclo",
    nombre: "Ciclo del pedido",
    descripcion: "Seguir cada pedido desde que ingresa hasta que se despacha y actualizar desde el WMS.",
    permisos: ["ciclo.ver", "ciclo.actualizar"],
  },
] as const satisfies ReadonlyArray<{
  id: string;
  nombre: string;
  descripcion: string;
  permisos: readonly Permiso[];
}>;
export type PlantillaRol = (typeof PLANTILLAS_ROL)[number];

/* ---------------- Endpoints y query keys ---------------- */

export const ADMIN_API = {
  usuarios: "/api/admin/usuarios",
  usuario: (id: string) => `/api/admin/usuarios/${id}`,
  permisos: (id: string) => `/api/admin/usuarios/${id}/permisos`,
  marcas: "/api/admin/marcas",
  marca: (id: string) => `/api/admin/marcas/${id}`,
  auditoria: "/api/admin/auditoria",
} as const;

export const adminKeys = {
  usuarios: ["admin", "usuarios"] as const,
  usuario: (id: string) => ["admin", "usuarios", id] as const,
  marcas: ["admin", "marcas"] as const,
  auditoria: ["admin", "auditoria"] as const,
};

/** Estado de la server action de /cuenta/contrasena. */
export type ContrasenaState = { error: string | null; ok: boolean };
