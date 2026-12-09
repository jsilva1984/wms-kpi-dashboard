/**
 * Semanas del año y rangos de fecha (spec §2.7 y §2.8).
 * Portado de `components/dashboard/formatters.ts`; se calcula en UTC sobre fechas ISO
 * para no depender de la zona horaria del proceso.
 */

import { hoyArgentina } from "@/lib/reglas/ecom";

export type Semana = {
  numero: number;
  /** ISO YYYY-MM-DD (domingo). */
  desde: string;
  /** ISO YYYY-MM-DD (sábado). */
  hasta: string;
  /** "Semana N • AAAA (dd/mm - dd/mm)". */
  label: string;
};

export type Rango = { desde: string; hasta: string };

const DIA_MS = 86_400_000;

const isoDe = (d: Date): string => d.toISOString().slice(0, 10);

const ddmm = (d: Date): string =>
  `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;

/** 'YYYY-MM-DD' → Date a medianoche UTC; null si no es una fecha válida. */
function desdeIso(iso: string): Date | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return isoDe(d) === iso ? d : null;
}

/**
 * Calendario laboral anual, domingo a sábado, numeración continua.
 * La Semana 1 contiene el 1° de enero (se retrocede hasta el domingo).
 */
export function semanasDelAnio(anio: number): Semana[] {
  const ultimoDia = Date.UTC(anio, 11, 31);
  const primerDia = new Date(Date.UTC(anio, 0, 1));
  let cursor = primerDia.getTime() - primerDia.getUTCDay() * DIA_MS;
  const semanas: Semana[] = [];
  let n = 1;
  while (cursor <= ultimoDia) {
    const desde = new Date(cursor);
    const hasta = new Date(cursor + 6 * DIA_MS);
    semanas.push({
      numero: n,
      desde: isoDe(desde),
      hasta: isoDe(hasta),
      label: `Semana ${n} • ${anio} (${ddmm(desde)} - ${ddmm(hasta)})`,
    });
    cursor += 7 * DIA_MS;
    n++;
  }
  return semanas;
}

/** Semanas de los años presentes que contienen al menos una fecha (ignora "SIN FECHA"). */
export function semanasConDatosDe(fechas: readonly string[]): Semana[] {
  const validas = fechas.filter((f) => f !== "SIN FECHA");
  if (validas.length === 0) return [];

  const min = validas.reduce((a, b) => (a < b ? a : b));
  const max = validas.reduce((a, b) => (a > b ? a : b));
  const anioMin = Number(min.slice(0, 4));
  const anioMax = Number(max.slice(0, 4));

  let todas: Semana[] = [];
  for (let y = anioMin; y <= anioMax; y++) todas = todas.concat(semanasDelAnio(y));
  return todas.filter((s) => validas.some((f) => f >= s.desde && f <= s.hasta));
}

/**
 * Últimos `n` días incluyendo hoy: [hoy − (n−1), hoy]. "Hoy" en America/Argentina/Buenos_Aires
 * salvo que se pase `hoy` (YYYY-MM-DD).
 */
export function rangoUltimosDias(n: number, hoy: string = hoyArgentina()): Rango {
  const fin = desdeIso(hoy);
  if (!fin) throw new Error(`Fecha inválida: "${hoy}" (se espera YYYY-MM-DD).`);
  const dias = Math.max(1, Math.trunc(n));
  return { desde: isoDe(new Date(fin.getTime() - (dias - 1) * DIA_MS)), hasta: hoy };
}
