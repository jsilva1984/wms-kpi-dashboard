/** Fechas ISO distintas en orden asc, con null al final (si alguna fila no tiene fecha). Puro. */
export function ordenarFechasDisponibles(fechas: readonly (string | null)[]): (string | null)[] {
  const conFecha = [...new Set(fechas.filter((f): f is string => f !== null))].sort();
  return fechas.includes(null) ? [...conFecha, null] : conFecha;
}
