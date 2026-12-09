/**
 * Filtro de fecha de las pantallas No Ecom (spec §2.8). Puro, cliente y servidor.
 * Fechas ISO 'YYYY-MM-DD' (comparables como string). Las filas sin fecha solo
 * pasan con `{ tipo: "todos" }`.
 */

export type FiltroFecha =
  | { tipo: "todos" }
  /** Últimos N días u otro rango: [desde, hasta] inclusivo. */
  | { tipo: "rango"; desde: string; hasta: string }
  /** Fecha puntual (`<input type="date">`). */
  | { tipo: "fecha"; fecha: string }
  /** Semana del año (domingo–sábado), inclusiva. */
  | { tipo: "semana"; desde: string; hasta: string };

/** ¿La fecha entra en el filtro? */
export function fechaEnFiltro(fecha: string | null, filtro: FiltroFecha): boolean {
  if (filtro.tipo === "todos") return true;
  if (fecha === null) return false;
  if (filtro.tipo === "fecha") return fecha === filtro.fecha;
  return fecha >= filtro.desde && fecha <= filtro.hasta;
}

export function filtrarPorRango<T extends { fecha: string | null }>(
  filas: readonly T[],
  filtro: FiltroFecha,
): T[] {
  if (filtro.tipo === "todos") return [...filas];
  return filas.filter((f) => fechaEnFiltro(f.fecha, filtro));
}
