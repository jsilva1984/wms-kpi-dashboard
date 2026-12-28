import { cotOk, llevaRemito, MAX_GUIAS_PDF, SIN_GRUPO, type Guia } from "@/schemas/expedicion/guias";

export interface FiltrosGuias {
  /** Número de guía o cliente. */
  texto: string;
  /** "" = todos. */
  tipo: string;
  /** "" = todos; SIN_GRUPO = guías sin ningún grupo. */
  grupo: string;
}

export const FILTROS_VACIOS: FiltrosGuias = { texto: "", tipo: "", grupo: "" };

const normalizar = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/** Conserva el orden recibido. */
export function filtrarGuias(guias: readonly Guia[], { texto, tipo, grupo }: FiltrosGuias): Guia[] {
  const q = normalizar(texto);
  return guias.filter(
    (g) =>
      (tipo === "" || g.tipo === tipo) &&
      (grupo === "" || (grupo === SIN_GRUPO ? g.grupos.length === 0 : g.grupos.includes(grupo))) &&
      (q === "" || String(g.numero).includes(q) || normalizar(g.cliente).includes(q))
  );
}

export interface ResumenGuias {
  guias: number;
  sinCot: number;
  bultos: number;
}

export function resumirGuias(guias: readonly Guia[]): ResumenGuias {
  let sinCot = 0;
  let bultos = 0;
  for (const g of guias) {
    if (!cotOk(g.estado)) sinCot += 1;
    bultos += g.cajas;
  }
  return { guias: guias.length, sinCot, bultos };
}

/** Copias de guía + un remito por caja (si el tipo lleva remito). */
export function hojasEstimadas(guias: readonly Guia[]): number {
  return guias.reduce((total, g) => total + (g.copias ?? 0) + (llevaRemito(g.tipo) ? g.cajas : 0), 0);
}

export function partirEnTandas<T>(items: readonly T[], maximo: number = MAX_GUIAS_PDF): T[][] {
  const tandas: T[][] = [];
  for (let i = 0; i < items.length; i += maximo) tandas.push(items.slice(i, i + maximo));
  return tandas;
}
