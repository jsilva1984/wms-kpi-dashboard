import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { cache } from "react";

import { marcasConPermiso } from "@/lib/auth/permisos";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { crearClienteServidor } from "@/lib/supabase/server";
import { usuarioVerificado } from "@/lib/supabase/usuario";
import type { AdminError } from "@/schemas/admin/admin";
import {
  SesionSchema,
  type AuthError,
  type Permiso,
  type Sesion,
} from "@/schemas/auth/permisos";

/* ------------------------------------------------------------------ */
/* Filas crudas de Supabase (snake_case)                               */
/* ------------------------------------------------------------------ */

type PerfilRow = { nombre: string | null; es_admin: boolean };
type MarcaRow = {
  id: string;
  nombre: string;
  nombre_wms: string;
  wms_seller_id: number | null;
  color: string | null;
  tipo: string;
};
type PermisoRow = { marca_id: string; permiso: string };

/* ------------------------------------------------------------------ */
/* getSesion                                                           */
/* ------------------------------------------------------------------ */

/**
 * Sesión del usuario actual (deduplicada por render con `cache()` de React).
 * Devuelve `null` si no hay usuario autenticado o si falta configurar Supabase.
 * RLS ya filtra: marcas visibles, permisos propios y perfil propio.
 */
export const getSesion = cache(async (): Promise<Sesion | null> => {
  if (!getSupabaseEnv()) return null;

  const supabase = await crearClienteServidor();

  // Valida la firma del JWT (getSession() solo no es seguro en server).
  const user = await usuarioVerificado(supabase);
  if (!user) return null;

  const [perfilRes, marcasRes, permisosRes] = await Promise.all([
    supabase
      .from("perfiles")
      .select("nombre, es_admin")
      .eq("user_id", user.id)
      .maybeSingle<PerfilRow>(),
    supabase
      .from("marcas")
      .select("id, nombre, nombre_wms, wms_seller_id, color, tipo")
      .eq("activa", true)
      .order("nombre", { ascending: true })
      .overrideTypes<MarcaRow[], { merge: false }>(),
    supabase
      .from("usuario_marca_permiso")
      .select("marca_id, permiso")
      .eq("user_id", user.id)
      .overrideTypes<PermisoRow[], { merge: false }>(),
  ]);

  if (perfilRes.error) {
    throw new Error(`[getSesion] Error leyendo perfiles: ${perfilRes.error.message}`);
  }
  if (marcasRes.error) {
    throw new Error(`[getSesion] Error leyendo marcas: ${marcasRes.error.message}`);
  }
  if (permisosRes.error) {
    throw new Error(
      `[getSesion] Error leyendo usuario_marca_permiso: ${permisosRes.error.message}`,
    );
  }

  const perfil = perfilRes.data;
  const esAdmin = perfil?.es_admin === true;

  return SesionSchema.parse({
    userId: user.id,
    email: user.email,
    nombre: perfil?.nombre ?? null,
    esAdmin,
    marcas: (marcasRes.data ?? []).map((m) => ({
      id: m.id,
      nombre: m.nombre,
      nombreWms: m.nombre_wms,
      wmsSellerId: m.wms_seller_id,
      color: m.color,
      tipo: m.tipo,
    })),
    // Admin: su acceso no depende de la lista de permisos.
    permisos: esAdmin
      ? []
      : (permisosRes.data ?? []).map((p) => ({
          marcaId: p.marca_id,
          permiso: p.permiso,
        })),
  });
});

/* ------------------------------------------------------------------ */
/* Wrappers para Route Handlers                                        */
/* ------------------------------------------------------------------ */

export type RouteCtx = {
  sesion: Sesion;
  supabase: SupabaseClient;
  /** Marcas sobre las que se puede operar (filtradas por permiso y `?marca=`). */
  marcaIds: string[];
};

/** Respuesta de error de auth tipada y sin caché. */
function errorAuth(cuerpo: AuthError, status: 401 | 403): NextResponse<AuthError> {
  return NextResponse.json(cuerpo, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/** Exige sesión. Sin sesión → 401 `{ error: "NO_AUTENTICADO" }`. */
export function conSesion(
  handler: (req: NextRequest, ctx: Omit<RouteCtx, "marcaIds">) => Promise<Response>,
): (req: NextRequest) => Promise<Response> {
  return async (req) => {
    const sesion = await getSesion();
    if (!sesion) return errorAuth({ error: "NO_AUTENTICADO" }, 401);
    const supabase = await crearClienteServidor();
    return handler(req, { sesion, supabase });
  };
}

/**
 * Exige sesión + `permiso` en al menos una marca.
 *  - Sin sesión → 401 NO_AUTENTICADO.
 *  - Sin marcas con el permiso → 403 SIN_PERMISO.
 *  - `?marca=<uuid>` fuera de las permitidas → 403 MARCA_NO_PERMITIDA;
 *    si está permitida, `marcaIds` se restringe a esa marca.
 */
export function conPermiso(
  permiso: Permiso,
  handler: (req: NextRequest, ctx: RouteCtx) => Promise<Response>,
): (req: NextRequest) => Promise<Response> {
  return async (req) => {
    const sesion = await getSesion();
    if (!sesion) return errorAuth({ error: "NO_AUTENTICADO" }, 401);

    let marcaIds = marcasConPermiso(sesion, permiso);
    if (marcaIds.length === 0) {
      return errorAuth({ error: "SIN_PERMISO", permiso }, 403);
    }

    const marca = req.nextUrl.searchParams.get("marca");
    if (marca !== null) {
      if (!marcaIds.includes(marca)) {
        return errorAuth({ error: "MARCA_NO_PERMITIDA", permiso }, 403);
      }
      marcaIds = [marca];
    }

    const supabase = await crearClienteServidor();
    return handler(req, { sesion, supabase, marcaIds });
  };
}

/* ------------------------------------------------------------------ */
/* Administración (/api/admin/*)                                       */
/* ------------------------------------------------------------------ */

/** Respuesta de error de administración (contrato `AdminError`), sin caché. */
export function respuestaAdminError(
  error: AdminError["error"],
  mensaje: string,
  status: number,
): NextResponse<AdminError> {
  return NextResponse.json<AdminError>(
    { error, mensaje },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

/** Contexto de las rutas de administración. */
export type AdminCtx = { sesion: Sesion; supabase: SupabaseClient };

/**
 * Exige sesión + `perfiles.es_admin`.
 *  - Sin sesión → 401 NO_AUTENTICADO.
 *  - Sin rol admin → 403 SOLO_ADMIN.
 *
 * El handler devuelto tiene la firma que Next 16 espera para GET/POST/PUT/PATCH:
 * `(req, { params: Promise<P> })`. Rutas estáticas reciben `Promise<{}>`, que es
 * asignable al default `Record<string, never>`; rutas dinámicas indican `P`
 * explícitamente, p. ej. `conAdmin<{ id: string }>(...)`.
 * El cliente Supabase usa el JWT del usuario (RLS sigue aplicando).
 */
export function conAdmin<P extends Record<string, string> = Record<string, never>>(
  handler: (
    req: NextRequest,
    ctx: AdminCtx,
    route: { params: Promise<P> },
  ) => Promise<Response>,
): (req: NextRequest, route: { params: Promise<P> }) => Promise<Response> {
  return async (req, route) => {
    const sesion = await getSesion();
    if (!sesion) {
      return respuestaAdminError("NO_AUTENTICADO", "Tenés que iniciar sesión.", 401);
    }
    if (!sesion.esAdmin) {
      return respuestaAdminError(
        "SOLO_ADMIN",
        "Solo los administradores pueden acceder a esta sección.",
        403,
      );
    }
    const supabase = await crearClienteServidor();
    return handler(req, { sesion, supabase }, route);
  };
}
