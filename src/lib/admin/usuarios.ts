import type { SupabaseClient } from "@supabase/supabase-js";

import {
  UsuarioDetalleResponseSchema,
  UsuariosAdminResponseSchema,
  type UsuarioAdmin,
  type UsuarioDetalleResponse,
} from "@/schemas/admin/admin";

/* ------------------------------------------------------------------ */
/* Filas crudas de Supabase (snake_case)                               */
/* ------------------------------------------------------------------ */

export type PerfilAdminRow = {
  user_id: string;
  nombre: string | null;
  es_admin: boolean;
  email: string | null;
  created_at: string;
};

type PermisoUsuarioRow = { user_id: string; marca_id: string; permiso: string };

export const COLUMNAS_PERFIL = "user_id, nombre, es_admin, email, created_at";

/** Tamaño de página por defecto de PostgREST (max-rows). */
const TAM_PAGINA = 1000;

type RespuestaPagina<T> = {
  data: T[] | null;
  error: { message: string } | null;
};

/**
 * Lee todas las filas de una consulta paginando con `.range()`, para no quedar
 * truncados por el límite de filas de PostgREST.
 */
async function leerPaginado<T>(
  pagina: (desde: number, hasta: number) => PromiseLike<RespuestaPagina<T>>,
): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += TAM_PAGINA) {
    const { data, error } = await pagina(desde, desde + TAM_PAGINA - 1);
    if (error) throw new Error(error.message);
    const lote = data ?? [];
    filas.push(...lote);
    if (lote.length < TAM_PAGINA) return filas;
  }
}

/* ------------------------------------------------------------------ */
/* Mapeo snake → camel                                                 */
/* ------------------------------------------------------------------ */

/**
 * Construye un `UsuarioAdmin` (sin validar) a partir del perfil y sus permisos.
 * La validación final la hace el schema del contrato antes de responder.
 */
export function mapearUsuario(
  perfil: PerfilAdminRow,
  permisos: ReadonlyArray<{ marca_id: string }>,
): UsuarioAdmin {
  return {
    userId: perfil.user_id,
    email: perfil.email ?? "",
    nombre: perfil.nombre,
    esAdmin: perfil.es_admin,
    creadoEn: perfil.created_at,
    cantidadPermisos: permisos.length,
    marcaIds: [...new Set(permisos.map((p) => p.marca_id))],
  };
}

/* ------------------------------------------------------------------ */
/* Consultas                                                           */
/* ------------------------------------------------------------------ */

/**
 * Lista de usuarios para el admin (orden: admins primero, luego email).
 * 2 queries (perfiles + usuario_marca_permiso) y agregación en TS.
 * Lanza Error si falla la DB o si los datos no cumplen el contrato.
 */
export async function listarUsuarios(supabase: SupabaseClient): Promise<UsuarioAdmin[]> {
  const [perfiles, permisos] = await Promise.all([
    leerPaginado<PerfilAdminRow>((desde, hasta) =>
      supabase
        .from("perfiles")
        .select(COLUMNAS_PERFIL)
        .order("es_admin", { ascending: false })
        .order("email", { ascending: true })
        .order("user_id", { ascending: true })
        .range(desde, hasta)
        .overrideTypes<PerfilAdminRow[], { merge: false }>(),
    ),
    leerPaginado<PermisoUsuarioRow>((desde, hasta) =>
      supabase
        .from("usuario_marca_permiso")
        .select("user_id, marca_id, permiso")
        .order("user_id", { ascending: true })
        .order("marca_id", { ascending: true })
        .order("permiso", { ascending: true })
        .range(desde, hasta)
        .overrideTypes<PermisoUsuarioRow[], { merge: false }>(),
    ),
  ]);

  const porUsuario = new Map<string, PermisoUsuarioRow[]>();
  for (const p of permisos) {
    const lista = porUsuario.get(p.user_id);
    if (lista) lista.push(p);
    else porUsuario.set(p.user_id, [p]);
  }

  return UsuariosAdminResponseSchema.parse(
    perfiles.map((perfil) => mapearUsuario(perfil, porUsuario.get(perfil.user_id) ?? [])),
  );
}

/** Lee el perfil de un usuario o `null` si no existe. Lanza Error si falla la DB. */
export async function leerPerfil(
  supabase: SupabaseClient,
  userId: string,
): Promise<PerfilAdminRow | null> {
  const { data, error } = await supabase
    .from("perfiles")
    .select(COLUMNAS_PERFIL)
    .eq("user_id", userId)
    .maybeSingle<PerfilAdminRow>();
  if (error) throw new Error(`Error leyendo perfiles: ${error.message}`);
  return data;
}

/**
 * Detalle de un usuario (perfil + lista de permisos otorgados), validado con
 * `UsuarioDetalleResponseSchema`. Devuelve `null` si no existe el perfil.
 * Lanza Error si falla la DB o si los datos no cumplen el contrato.
 */
export async function leerDetalleUsuario(
  supabase: SupabaseClient,
  userId: string,
): Promise<UsuarioDetalleResponse | null> {
  const [perfil, permisos] = await Promise.all([
    leerPerfil(supabase, userId),
    leerPaginado<PermisoUsuarioRow>((desde, hasta) =>
      supabase
        .from("usuario_marca_permiso")
        .select("user_id, marca_id, permiso")
        .eq("user_id", userId)
        .order("marca_id", { ascending: true })
        .order("permiso", { ascending: true })
        .range(desde, hasta)
        .overrideTypes<PermisoUsuarioRow[], { merge: false }>(),
    ),
  ]);
  if (!perfil) return null;

  return UsuarioDetalleResponseSchema.parse({
    usuario: mapearUsuario(perfil, permisos),
    permisos: permisos.map((p) => ({ marcaId: p.marca_id, permiso: p.permiso })),
  });
}
