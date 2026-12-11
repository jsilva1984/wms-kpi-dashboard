/**
 * Nombre de operario del WMS. `usuario_nombre` ya suele traer nombre y apellido
 * ("AGUSTIN  LALANDA", con doble espacio) y `usuario_apellido` repite el apellido.
 */

export const SIN_USUARIO = "SIN USUARIO";

/** Colapsa espacios (incluye tabs / NBSP), trim y mayúsculas. */
function limpiar(v: string | null | undefined): string {
  return (v ?? "").replace(/\s+/g, " ").trim().toUpperCase();
}

/**
 * Nombre limpio y en mayúsculas. Agrega el apellido solo si no está ya al final del nombre.
 * Ambos vacíos → "SIN USUARIO". Puro.
 */
export function nombreUsuarioWms(
  nombre: string | null | undefined,
  apellido: string | null | undefined,
): string {
  const n = limpiar(nombre);
  const a = limpiar(apellido);
  if (a === "") return n === "" ? SIN_USUARIO : n;
  if (n === "") return a;
  if (n === a || n.endsWith(` ${a}`)) return n;
  return `${n} ${a}`;
}
