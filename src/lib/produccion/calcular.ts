import { MARCA_WMS_SIN_MARCA, type FilaProductividad } from "@/schemas/produccion/produccion";

/**
 * Cálculos puros de la ingesta de Producción (F6): agregación por (fecha, usuario, tipo),
 * remanente "Sin marca" = total − Σ marcas, rango de "Actualizar" y partición de rangos.
 */

/** Fila de productividad ya normalizada desde el WMS (sin marca). */
export type FilaWmsProductividad = {
  /** YYYY-MM-DD */
  fecha: string;
  usuario: string;
  tipo_proceso: string;
  cantidad: number;
};

/* ---------------- Agregación ---------------- */

const clave = (f: Pick<FilaWmsProductividad, "fecha" | "usuario" | "tipo_proceso">): string =>
  `${f.fecha}\u0000${f.usuario}\u0000${f.tipo_proceso}`;

/** Suma `cantidad` por (fecha, usuario, tipo_proceso). Conserva el orden de primera aparición. */
export function agregar(filas: readonly FilaWmsProductividad[]): FilaWmsProductividad[] {
  const porClave = new Map<string, FilaWmsProductividad>();
  for (const f of filas) {
    const k = clave(f);
    const previa = porClave.get(k);
    if (previa) previa.cantidad += f.cantidad;
    else porClave.set(k, { fecha: f.fecha, usuario: f.usuario, tipo_proceso: f.tipo_proceso, cantidad: f.cantidad });
  }
  return [...porClave.values()];
}

/**
 * Filas a cargar en `productividad`:
 *  - las de cada marca (agregadas) con su `marca_wms`;
 *  - "Sin marca" (`MARCA_WMS_SIN_MARCA`) = total − Σ marcas por clave, solo si es > 0
 *    (diferencias 0 o negativas se ignoran).
 */
export function armarFilasCarga(
  total: readonly FilaWmsProductividad[],
  porMarca: ReadonlyMap<string, readonly FilaWmsProductividad[]>,
): FilaProductividad[] {
  const salida: FilaProductividad[] = [];
  const sumaMarcas = new Map<string, number>();

  for (const [marcaWms, filas] of porMarca) {
    for (const f of agregar(filas)) {
      salida.push({ ...f, marca_wms: marcaWms });
      const k = clave(f);
      sumaMarcas.set(k, (sumaMarcas.get(k) ?? 0) + f.cantidad);
    }
  }

  for (const f of agregar(total)) {
    const resto = f.cantidad - (sumaMarcas.get(clave(f)) ?? 0);
    if (resto > 0) salida.push({ ...f, cantidad: resto, marca_wms: MARCA_WMS_SIN_MARCA });
  }
  return salida;
}

/* ---------------- Fechas (YYYY-MM-DD, aritmética de calendario en UTC) ---------------- */

const DIA_MS = 86_400_000;

const aMs = (fecha: string): number => Date.parse(`${fecha}T00:00:00Z`);
const deMs = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export function sumarDias(fecha: string, n: number): string {
  return deMs(aMs(fecha) + n * DIA_MS);
}

/** Días del rango, ambos extremos incluidos (desde = hasta → 1). */
export function diasDelRango(desde: string, hasta: string): number {
  return Math.round((aMs(hasta) - aMs(desde)) / DIA_MS) + 1;
}

/** Día hábil anterior: lunes → viernes anterior; sábado y domingo → viernes; resto → día anterior. */
export function diaHabilAnterior(hoy: string): string {
  const dia = new Date(aMs(hoy)).getUTCDay(); // 0 = domingo … 6 = sábado
  const atras = dia === 1 ? 3 : dia === 0 ? 2 : 1;
  return sumarDias(hoy, -atras);
}

/** Rango de "Actualizar desde WMS": día hábil anterior .. hoy. */
export function rangoActualizar(hoy: string): { desde: string; hasta: string } {
  return { desde: diaHabilAnterior(hoy), hasta: hoy };
}

/** Parte [desde, hasta] en tramos consecutivos de hasta `maxDias` días. `desde > hasta` → []. */
export function partirRango(
  desde: string,
  hasta: string,
  maxDias: number,
): { desde: string; hasta: string }[] {
  if (maxDias < 1 || desde > hasta) return [];
  const tramos: { desde: string; hasta: string }[] = [];
  for (let inicio = desde; inicio <= hasta; inicio = sumarDias(inicio, maxDias)) {
    const fin = sumarDias(inicio, maxDias - 1);
    tramos.push({ desde: inicio, hasta: fin < hasta ? fin : hasta });
  }
  return tramos;
}
