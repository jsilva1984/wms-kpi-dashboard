import {
  FILAS_POR_TANDA,
  TIPOS_TRASPASO,
  type ArchivoTraspaso,
  type CantidadesTraspaso,
  type TipoTraspaso,
} from "@/schemas/expedicion/traspaso";
import type { CantidadesPackHold } from "@/schemas/pack-hold/traspaso";

export const ETIQUETA_TIPO: Record<TipoTraspaso, string> = {
  hojas: "Hojas de ruta",
  interlocales: "Interlocales",
  guias: "Guías",
  items: "Envíos en hojas",
  controles: "Controles",
};

/** En el orden en que se muestran. */
const CANTIDADES: readonly { clave: keyof CantidadesTraspaso; etiqueta: string }[] = [
  { clave: "interlocales", etiqueta: "Interlocales" },
  { clave: "pendientes", etiqueta: "Interlocales pendientes" },
  { clave: "etiquetas", etiqueta: "Etiquetas" },
  { clave: "hojas", etiqueta: "Hojas de ruta" },
  { clave: "envios", etiqueta: "Envíos en hojas" },
  { clave: "guiasEnHoja", etiqueta: "Guías en hoja" },
  { clave: "controles", etiqueta: "Controles" },
  { clave: "bultos", etiqueta: "Bultos controlados" },
  { clave: "lecturas", etiqueta: "Otras lecturas" },
];

export interface Tanda {
  tipo: TipoTraspaso;
  /** Número de tanda dentro del tipo, desde 1. */
  numero: number;
  /** Tandas del tipo. */
  de: number;
  filas: Record<string, unknown>[];
}

/** Todas las tandas, en el orden en que hay que importarlas. Los tipos sin filas no generan ninguna. */
export function partirEnTandas(filas: ArchivoTraspaso["filas"]): Tanda[] {
  return TIPOS_TRASPASO.flatMap((tipo) => {
    const tamano = FILAS_POR_TANDA[tipo];
    const de = Math.ceil(filas[tipo].length / tamano);
    return Array.from({ length: de }, (_, i) => ({
      tipo,
      numero: i + 1,
      de,
      filas: filas[tipo].slice(i * tamano, (i + 1) * tamano),
    }));
  });
}

export interface FilaComparacion {
  clave: string;
  etiqueta: string;
  /** null = no hay archivo elegido. */
  archivo: number | null;
  /** null = todavía no se importó. */
  tablero: number | null;
  coincide: boolean;
}

export function compararCantidades(archivo: CantidadesTraspaso | null, tablero: CantidadesTraspaso): FilaComparacion[] {
  return CANTIDADES.map(({ clave, etiqueta }) => ({
    clave,
    etiqueta,
    archivo: archivo?.[clave] ?? null,
    tablero: tablero[clave],
    coincide: archivo?.[clave] === tablero[clave],
  }));
}

const CANTIDADES_PACK_HOLD: readonly { clave: keyof CantidadesPackHold; etiqueta: string }[] = [
  { clave: "layout", etiqueta: "Posiciones del layout" },
  { clave: "posiciones", etiqueta: "Posiciones ocupadas" },
  { clave: "guias", etiqueta: "Guías" },
  { clave: "contenedores", etiqueta: "Contenedores" },
  { clave: "planes", etiqueta: "Planes" },
  { clave: "posicionesDePlanes", etiqueta: "Posiciones de los planes" },
  { clave: "eventos", etiqueta: "Eventos" },
];

export function compararPackHold(archivo: CantidadesPackHold | null, tablero: CantidadesPackHold | null): FilaComparacion[] {
  return CANTIDADES_PACK_HOLD.map(({ clave, etiqueta }) => ({
    clave,
    etiqueta,
    archivo: archivo?.[clave] ?? null,
    tablero: tablero?.[clave] ?? null,
    coincide: archivo !== null && archivo[clave] === tablero?.[clave],
  }));
}

export const todoCoincide = (filas: readonly FilaComparacion[]): boolean => filas.every((f) => f.coincide);
