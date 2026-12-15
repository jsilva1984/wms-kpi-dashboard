/**
 * Helpers de fechas ISO (YYYY-MM-DD) sin pasar por la zona horaria local:
 * se arman en UTC para que el día de la semana no se corra.
 */

const DIAS_LARGOS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"] as const;
const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] as const;

function partes(iso: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function indiceDia(iso: string): number | null {
  const p = partes(iso);
  if (!p) return null;
  return new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay();
}

/** 'YYYY-MM-DD' → 'lunes'. */
export function diaSemanaLargo(iso: string): string {
  const i = indiceDia(iso);
  return i === null ? "" : (DIAS_LARGOS[i] ?? "");
}

/** 'YYYY-MM-DD' → 'lun'. */
export function diaSemanaCorto(iso: string): string {
  const i = indiceDia(iso);
  return i === null ? "" : (DIAS_CORTOS[i] ?? "");
}

/** 'YYYY-MM-DD' → 'DD/MM'. */
export function diaMes(iso: string): string {
  const p = partes(iso);
  if (!p) return iso;
  return `${String(p[2]).padStart(2, "0")}/${String(p[1]).padStart(2, "0")}`;
}
