import type { Marca, Permiso, Sesion } from "@/schemas/auth/permisos";

/**
 * Helpers puros de autorización (server y client). La autorización real la
 * hace la base (RLS) y `conPermiso()`; esto decide qué mostrar.
 */

/** IDs de marcas en las que el usuario tiene `permiso`. Admin: todas sus marcas visibles. */
export function marcasConPermiso(sesion: Sesion, permiso: Permiso): string[] {
  if (sesion.esAdmin) return sesion.marcas.map((m) => m.id);
  const ids = new Set(
    sesion.permisos.filter((p) => p.permiso === permiso).map((p) => p.marcaId),
  );
  return sesion.marcas.filter((m) => ids.has(m.id)).map((m) => m.id);
}

/** ¿Tiene `permiso` en `marcaId` (o en alguna marca, si se omite)? */
export function puede(sesion: Sesion, permiso: Permiso, marcaId?: string): boolean {
  const ids = marcasConPermiso(sesion, permiso);
  return marcaId === undefined ? ids.length > 0 : ids.includes(marcaId);
}

/** Marcas (objetos) con `permiso`, en el orden de `sesion.marcas`. */
export function marcasObjConPermiso(sesion: Sesion, permiso: Permiso): Marca[] {
  const ids = new Set(marcasConPermiso(sesion, permiso));
  return sesion.marcas.filter((m) => ids.has(m.id));
}

/** ¿Su único permiso es Control de bultos? */
export const soloControlBultos = (sesion: Sesion): boolean =>
  !sesion.esAdmin && sesion.permisos.length > 0 && sesion.permisos.every((p) => p.permiso === "expedicion.control_bultos");
