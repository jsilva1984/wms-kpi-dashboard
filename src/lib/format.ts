/**
 * Formato regional único del dashboard: Argentina (es-AR, America/Argentina/Buenos_Aires).
 * Usar SIEMPRE estos formateadores; no instanciar Intl con otro locale.
 */
export const LOCALE = "es-AR";
export const TIMEZONE = "America/Argentina/Buenos_Aires";

export const fmtEntero = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
export const fmtDecimal = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
export const fmtPorcentaje = new Intl.NumberFormat(LOCALE, {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
export const fmtHora = new Intl.DateTimeFormat(LOCALE, {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIMEZONE,
});
export const fmtFecha = new Intl.DateTimeFormat(LOCALE, {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: TIMEZONE,
});
export const fmtFechaHora = new Intl.DateTimeFormat(LOCALE, {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: TIMEZONE,
});
