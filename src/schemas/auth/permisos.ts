import { z } from "zod";

/**
 * CONTRATO F0 — Tenancy por marca (seller del WMS) y permisos por submódulo.
 *
 * Fuente de verdad compartida entre:
 *  - SQL: tablas `marcas`, `permisos`, `usuario_marca_permiso`, `perfiles`
 *    (supabase/drafts/20261209_tenancy.sql). El catálogo `PERMISOS` debe
 *    coincidir 1:1 con el seed de `public.permisos`.
 *  - Server: `getSesion()` / `conPermiso()` en src/lib/auth/sesion.ts y GET /api/sesion.
 *  - Client: `useSesion()`, sidebar, selector de marca y guardas de página.
 *
 * Un permiso se otorga SIEMPRE sobre una marca concreta. `admin` no es un
 * permiso de catálogo: es `perfiles.es_admin` y da acceso total a todas las marcas.
 */

/**
 * Con qué se ingresa: un email o un usuario con la misma forma pero sin ".com" (seguridad usa "mariano@cantero").
 * Es el mismo criterio de Supabase Auth. /registro exige un email real porque puede pedir confirmarlo.
 */
export const EmailUsuarioSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(255, "El usuario es demasiado largo.")
  .regex(
    /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/,
    "Tiene que ser un email o un usuario con @, sin espacios ni acentos."
  );

export const MODULOS = ["noecom", "ecom", "produccion", "productividad", "despacho", "carga_inicial", "remanentes", "exportaciones", "expedicion", "precios", "ciclo", "pack_hold"] as const;
export const ModuloSchema = z.enum(MODULOS);
export type Modulo = z.infer<typeof ModuloSchema>;

export const PERMISOS = [
  "noecom.resumen",
  "noecom.por_fecha",
  "noecom.por_pedidos",
  "noecom.por_clientes",
  "noecom.pendientes",
  "noecom.planificar",
  "noecom.planificar_ejecutar",
  "noecom.actualizar",
  "noecom.exportar",
  "ecom.resumen",
  "ecom.por_fecha",
  "ecom.por_pedidos",
  "ecom.pendientes",
  "ecom.planificar",
  "ecom.planificar_ejecutar",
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
  "expedicion.generador_etiquetas",
  "expedicion.para_imprimir",
  "expedicion.guias_impresas",
  "expedicion.marcar_impresas",
  "expedicion.interlocales",
  "expedicion.interlocales_eliminar",
  "expedicion.hoja_ruta",
  "expedicion.historico_despachados",
  "expedicion.control_bultos",
  "expedicion.historico_escaneos",
  "expedicion.kpi_control_guias",
  "precios.transferir",
  "ciclo.ver",
  "ciclo.actualizar",
  "pack_hold.posiciones",
  "pack_hold.actualizar",
  "pack_hold.corregir",
  "pack_hold.planes",
  "pack_hold.handheld",
  "pack_hold.zonas",
  "pack_hold.eventos",
] as const;
export const PermisoSchema = z.enum(PERMISOS);
export type Permiso = z.infer<typeof PermisoSchema>;

/** Módulo al que pertenece un permiso ("noecom.por_pedidos" → "noecom"). */
export function moduloDePermiso(permiso: Permiso): Modulo {
  return ModuloSchema.parse(permiso.split(".")[0]);
}

/**
 * Tipo de tenant:
 *  - seller:     un seller del WMS (CHEEKY, CQQTQ, FLY…).
 *  - sin_marca:  reservado para productividad sin SKU (Guardado, traslados, cerrar caja).
 *  - sin_seller: cuarentena de filas con razon_social desconocida; solo admin.
 */
export const TipoMarcaSchema = z.enum(["seller", "sin_marca", "sin_seller"]);
export type TipoMarca = z.infer<typeof TipoMarcaSchema>;

export const MarcaSchema = z.object({
  id: z.uuid(),
  nombre: z.string().min(1),
  /** razon_social exacta del WMS (sin trim ni cambio de mayúsculas). */
  nombreWms: z.string().min(1),
  wmsSellerId: z.number().int().nullable(),
  /** Hex #RRGGBB o null (la UI asigna uno de la paleta). */
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable(),
  tipo: TipoMarcaSchema,
});
export type Marca = z.infer<typeof MarcaSchema>;

export const PermisoOtorgadoSchema = z.object({
  marcaId: z.uuid(),
  permiso: PermisoSchema,
});
export type PermisoOtorgado = z.infer<typeof PermisoOtorgadoSchema>;

/** Respuesta de GET /api/sesion. */
export const SesionSchema = z.object({
  userId: z.uuid(),
  email: z.string(),
  nombre: z.string().nullable(),
  esAdmin: z.boolean(),
  /** Marcas visibles para el usuario (admin: todas las activas), ordenadas por nombre. */
  marcas: z.array(MarcaSchema),
  /** Vacío para admin: su acceso no depende de esta lista. */
  permisos: z.array(PermisoOtorgadoSchema),
});
export type Sesion = z.infer<typeof SesionSchema>;

export const SESION_ENDPOINT = "/api/sesion";
export const sesionQueryKey = ["auth", "sesion"] as const;

/** Cuerpo de error estándar de las rutas protegidas. */
export const AuthErrorSchema = z.object({
  error: z.enum(["NO_AUTENTICADO", "SIN_PERMISO", "MARCA_NO_PERMITIDA"]),
  permiso: PermisoSchema.optional(),
});
export type AuthError = z.infer<typeof AuthErrorSchema>;

/** Estado del formulario de login (useActionState). */
export type LoginState = { error: string | null };

/** Valor del selector global de marca. */
export type MarcaSeleccionada = "todas" | string; // string = Marca.id

/** Estado del formulario de registro (`useActionState`). */
export type RegistroState = {
  error: string | null;
  /** Cuenta creada pero falta confirmar el email: mostrar "revisá tu correo". */
  confirmarEmail: boolean;
};
