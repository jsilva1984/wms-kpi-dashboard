import { fmtEntero } from "@/lib/format";
import type { MiembroTemporal } from "@/schemas/maestros/temporales";

/**
 * Lógica pura del maestro de grupos TEMPORAL (ver contrato en src/schemas/maestros/temporales.ts).
 * Sin I/O: la usan cargarMaestros, temporalesServidor y las rutas.
 */

/**
 * VIGENTE = activo y (hasta null o hasta >= hoy). `hoy` y `hasta` en YYYY-MM-DD (hoy en Argentina:
 * `hoyArgentina()`); la comparación de strings ISO equivale a la de fechas.
 */
export function esVigente(t: { activo: boolean; hasta: string | null }, hoy: string): boolean {
  return t.activo && (t.hasta === null || t.hasta >= hoy);
}

/**
 * Aplica las excepciones del temporal al maestro base: cada código del temporal queda con UN solo
 * grupo (el del temporal), reemplazando los que tuviera; el resto queda igual. No muta la entrada.
 * Grupos vacíos (tras trim) se ignoran; si un código se repite, gana la última fila.
 */
export function aplicarTemporal(
  gruposPorCodigo: ReadonlyMap<string, readonly string[]>,
  miembros: readonly MiembroTemporal[],
): Map<string, string[]> {
  const salida = new Map<string, string[]>();
  for (const [codigo, grupos] of gruposPorCodigo) salida.set(codigo, [...grupos]);
  for (const m of miembros) {
    const grupo = m.grupo.trim();
    if (!grupo) continue;
    salida.set(m.codigoCliente, [grupo]);
  }
  return salida;
}

/**
 * ¿El temporal rige para un pedido que entró el día `fecha`? Desde el día en que se activó hasta su vencimiento,
 * inclusive. Lo que entra el fin de semana se prepara el lunes: toma el grupo que rige ese lunes.
 */
export function regiaEl(t: { desde: string; hasta: string | null }, fecha: string): boolean {
  const d = new Date(fecha);
  const dia = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() + (dia === 6 ? 2 : dia === 0 ? 1 : 0));
  const habil = d.toISOString().slice(0, 10);
  return habil >= t.desde && (t.hasta === null || habil <= t.hasta);
}

/* ---------------- Mensajes de las rutas ---------------- */

/** YYYY-MM-DD → DD/MM/YYYY (si no tiene ese formato, se devuelve tal cual). */
export function fechaCorta(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

function clientesCambian(n: number): string {
  return n === 1 ? "1 cliente cambia de grupo" : `${fmtEntero.format(n)} clientes cambian de grupo`;
}

/** Mensaje de PATCH (activar / desactivar). */
export function mensajeActivar(t: {
  nombre: string;
  activo: boolean;
  vigente: boolean;
  hasta: string | null;
  cambios: number;
}): string {
  if (!t.activo) return `Temporal «${t.nombre}» desactivado: los clientes vuelven a su grupo base.`;
  if (!t.vigente && t.hasta) {
    return `Temporal «${t.nombre}» activado, pero venció el ${fechaCorta(t.hasta)}: no se aplica.`;
  }
  const hasta = t.hasta ? ` hasta el ${fechaCorta(t.hasta)}` : "";
  return `Temporal «${t.nombre}» activado${hasta}: ${clientesCambian(t.cambios)}.`;
}

/** Mensaje de POST (guardar). `aplicado` = está vigente (o lo estaba) y se recalculó. */
export function mensajeGuardar(t: { nombre: string; cambios: number }, aplicado: boolean): string {
  return aplicado
    ? `Temporal «${t.nombre}» guardado y aplicado: ${clientesCambian(t.cambios)}.`
    : `Temporal «${t.nombre}» guardado.`;
}
