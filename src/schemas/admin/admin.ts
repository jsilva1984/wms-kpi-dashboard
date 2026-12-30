import { z } from "zod";
import {
  EmailUsuarioSchema,
  MarcaSchema,
  PERMISOS,
  PermisoOtorgadoSchema,
  PermisoSchema,
} from "@/schemas/auth/permisos";

/**
 * CONTRATO F1 — Administración (usuarios, marcas, permisos, auditoría).
 *
 * Todas las rutas /api/admin/* exigen `perfiles.es_admin` (wrapper `conAdmin`)
 * y usan el JWT del usuario (RLS). Los usuarios se registran solos en /registro
 * o los crea el admin con su contraseña (POST /api/admin/usuarios), lo único que
 * usa la clave secreta de Supabase.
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

/* ---------------- Alta de usuarios ---------------- */

export const CONTRASENA_MIN = 6;
export const CONTRASENA_MAX = 72;

const ContrasenaNuevaSchema = z
  .string()
  .min(CONTRASENA_MIN, `La contraseña necesita al menos ${CONTRASENA_MIN} caracteres.`)
  .max(CONTRASENA_MAX, `La contraseña admite hasta ${CONTRASENA_MAX} caracteres.`);

/** PUT /api/admin/usuarios/[id]/contrasena — le cierra las sesiones abiertas. */
export const CambiarContrasenaInputSchema = z.object({ password: ContrasenaNuevaSchema });
export type CambiarContrasenaInput = z.infer<typeof CambiarContrasenaInputSchema>;

export const ContrasenaCambiadaSchema = z.object({
  /** La contraseña se cambió, pero esto otro no salió. */
  aviso: z.string().nullable(),
});

/** POST /api/admin/usuarios — de a uno. La contraseña no se guarda ni se registra en ningún lado del tablero. */
export const CrearUsuarioInputSchema = z.object({
  email: EmailUsuarioSchema,
  nombre: z.string().trim().min(1, "Falta el nombre.").max(120, "El nombre es demasiado largo."),
  password: ContrasenaNuevaSchema,
  /** Se suman los permisos de todas, en todas las `marcaIds`. Vacío = sin permisos. */
  plantillaIds: z.array(z.uuid()).max(50),
  marcaIds: z.array(z.uuid()).max(200),
});
export type CrearUsuarioInput = z.infer<typeof CrearUsuarioInputSchema>;

export const UsuarioCreadoSchema = z.object({
  userId: z.uuid(),
  email: z.string(),
  /** Permisos otorgados (permiso × marca). */
  permisos: z.number().int().nonnegative(),
  /** La cuenta quedó creada, pero esto otro no salió. */
  aviso: z.string().nullable(),
});
export type UsuarioCreado = z.infer<typeof UsuarioCreadoSchema>;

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
    "SIN_CONFIGURAR", // falta o no sirve SUPABASE_SECRET_KEY
    "AUTO_DEGRADACION", // un admin no puede quitarse a sí mismo el rol
    "ERROR_INTERNO",
  ]),
  mensaje: z.string(),
});
export type AdminError = z.infer<typeof AdminErrorSchema>;

/* ---------------- Plantillas de permisos ---------------- */

export const PlantillaPermisosSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  descripcion: z.string(),
  permisos: z.array(PermisoSchema),
  /** Vacío = las marcas se eligen al aplicarla. */
  marcaIds: z.array(z.uuid()),
});
export type PlantillaPermisos = z.infer<typeof PlantillaPermisosSchema>;
export const PlantillasPermisosResponseSchema = z.array(PlantillaPermisosSchema);

/** POST /api/admin/plantillas y PUT /api/admin/plantillas/[id] (reemplaza todo). */
export const GuardarPlantillaInputSchema = z.object({
  nombre: z.string().trim().min(1, "Ingresá el nombre.").max(60, "El nombre admite hasta 60 caracteres."),
  descripcion: z.string().trim().max(200, "La descripción admite hasta 200 caracteres."),
  permisos: z.array(PermisoSchema).min(1, "Elegí al menos un permiso.").max(PERMISOS.length),
  marcaIds: z.array(z.uuid()).max(200),
});
export type GuardarPlantillaInput = z.infer<typeof GuardarPlantillaInputSchema>;

/** DELETE /api/admin/plantillas/[id] */
export const PlantillaEliminadaSchema = z.object({ id: z.uuid() });

/* ---------------- Endpoints y query keys ---------------- */

export const ADMIN_API = {
  usuarios: "/api/admin/usuarios",
  usuario: (id: string) => `/api/admin/usuarios/${id}`,
  permisos: (id: string) => `/api/admin/usuarios/${id}/permisos`,
  contrasena: (id: string) => `/api/admin/usuarios/${id}/contrasena`,
  marcas: "/api/admin/marcas",
  marca: (id: string) => `/api/admin/marcas/${id}`,
  auditoria: "/api/admin/auditoria",
  plantillas: "/api/admin/plantillas",
  plantilla: (id: string) => `/api/admin/plantillas/${id}`,
} as const;

export const adminKeys = {
  usuarios: ["admin", "usuarios"] as const,
  usuario: (id: string) => ["admin", "usuarios", id] as const,
  marcas: ["admin", "marcas"] as const,
  auditoria: ["admin", "auditoria"] as const,
  plantillas: ["admin", "plantillas"] as const,
};

/** Estado de la server action de /cuenta/contrasena. */
export type ContrasenaState = { error: string | null; ok: boolean };
