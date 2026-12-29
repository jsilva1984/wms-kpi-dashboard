import { fechaHora, normalizarHdr } from "@/lib/expedicion/formHoja";
import { normalizar } from "@/lib/expedicion/formInterlocal";
import type { Celda, Hoja as HojaExcel } from "@/lib/productividad/escribirXlsx";
import { ETIQUETA_TIPO_BULTO, type Escaneo } from "@/schemas/expedicion/controlBultos";
import { codigoHoja } from "@/schemas/expedicion/hojasRuta";
import { numeroDeEtiqueta } from "@/schemas/expedicion/interlocales";

/* ---------------- Datos derivados ---------------- */

export const ESTADOS_ESCANEO = ["completo", "incompleto", "abierto"] as const;
export type EstadoEscaneo = (typeof ESTADOS_ESCANEO)[number];
export const ETIQUETA_ESTADO_ESCANEO: Record<EstadoEscaneo, string> = {
  completo: "Completo",
  incompleto: "Con faltante",
  abierto: "Sin terminar",
};

export type BultoEscaneo = Escaneo["bultos"][number];

export const estadoDe = (e: Escaneo): EstadoEscaneo => e.resultado ?? "abierto";

/** Mientras el control sigue abierto, lo no escaneado todavía no es un faltante. */
export const textoSinEscanear = (e: Escaneo): "Falta" | "Pendiente" => (e.resultado === null ? "Pendiente" : "Falta");

export function separarBultos(e: Escaneo): { sinEscanear: BultoEscaneo[]; escaneados: BultoEscaneo[] } {
  return {
    sinEscanear: e.bultos.filter((b) => b.leidoEn === null),
    escaneados: e.bultos.filter((b) => b.leidoEn !== null),
  };
}

/** Minutos entre el inicio y el cierre; null = sin terminar. */
export function minutosDe(e: Escaneo): number | null {
  if (e.resultado === null || e.finalizadoEn === null) return null;
  return Math.max(0, Math.round((Date.parse(e.finalizadoEn) - Date.parse(e.iniciadoEn)) / 60_000));
}

/* ---------------- Filtros y resumen ---------------- */

export interface FiltrosEscaneos {
  /** HDR, local, usuario, código de bulto o ajeno, N° de guía o movimiento. */
  texto: string;
  /** Un `EstadoEscaneo`; "" = todos. */
  resultado: string;
}
export const FILTROS_ESCANEOS_VACIOS: FiltrosEscaneos = { texto: "", resultado: "" };

/** Un solo texto por control: normalizar bulto por bulto traba el tipeo con miles de bultos. */
const textoBuscable = (e: Escaneo): string =>
  normalizar(
    [
      codigoHoja(e.hojaId),
      `${e.local.codigo} ${e.local.nombre}`,
      e.iniciadoPor ?? "",
      ...e.bultos.map((b) => `${b.codigo}\n${ETIQUETA_TIPO_BULTO[b.tipo]} ${b.referencia}\n${b.leidoPor ?? ""}`),
      ...e.ajenos.map((a) => `${a.codigo}\n${a.leidoPor ?? ""}`),
    ].join("\n")
  );

function buscadorEscaneo(texto: string): (e: Escaneo) => boolean {
  const q = normalizar(texto);
  if (q === "") return () => true;
  const hdr = normalizarHdr(texto);
  const etiqueta = numeroDeEtiqueta(texto);
  return (e) => {
    const buscable = textoBuscable(e);
    return (
      buscable.includes(q) ||
      buscable.includes(hdr) ||
      (etiqueta !== null &&
        (e.bultos.some((b) => b.tipo === "interlocal" && numeroDeEtiqueta(b.codigo) === etiqueta) ||
          e.ajenos.some((a) => numeroDeEtiqueta(a.codigo) === etiqueta)))
    );
  };
}

/** Conserva el orden recibido. */
export function filtrarEscaneos(escaneos: readonly Escaneo[], { texto, resultado }: FiltrosEscaneos): Escaneo[] {
  const coincide = buscadorEscaneo(texto);
  return escaneos.filter((e) => (resultado === "" || estadoDe(e) === resultado) && coincide(e));
}

export type ResumenEscaneos = Record<EstadoEscaneo, number> & { controles: number };

export function resumirEscaneos(escaneos: readonly Escaneo[]): ResumenEscaneos {
  const resumen: ResumenEscaneos = { controles: escaneos.length, completo: 0, incompleto: 0, abierto: 0 };
  for (const e of escaneos) resumen[estadoDe(e)] += 1;
  return resumen;
}

/* ---------------- Excel ---------------- */

interface Columna<T> {
  titulo: string;
  ancho: number;
  valor: (fila: T) => Celda;
}

const COLUMNAS_CONTROL: readonly Columna<Escaneo>[] = [
  { titulo: "Hoja de ruta", ancho: 13, valor: (e) => codigoHoja(e.hojaId) },
  { titulo: "Fecha de la hoja", ancho: 16, valor: (e) => ({ fecha: e.hojaFecha }) },
  { titulo: "Código local", ancho: 13, valor: (e) => e.local.codigo },
  { titulo: "Local", ancho: 28, valor: (e) => e.local.nombre },
  { titulo: "Inicio", ancho: 18, valor: (e) => fechaHora(e.iniciadoEn) },
];

const COLUMNAS_CONTROLES: readonly Columna<Escaneo>[] = [
  ...COLUMNAS_CONTROL,
  { titulo: "Fin", ancho: 18, valor: (e) => fechaHora(e.finalizadoEn) },
  { titulo: "Minutos", ancho: 10, valor: minutosDe },
  { titulo: "Usuario", ancho: 22, valor: (e) => e.iniciadoPor },
  { titulo: "Esperados", ancho: 11, valor: (e) => e.bultos.length },
  { titulo: "Escaneados", ancho: 12, valor: (e) => separarBultos(e).escaneados.length },
  { titulo: "Sin escanear", ancho: 13, valor: (e) => separarBultos(e).sinEscanear.length },
  { titulo: "Ajenos", ancho: 9, valor: (e) => e.ajenos.length },
  { titulo: "Resultado", ancho: 14, valor: (e) => ETIQUETA_ESTADO_ESCANEO[estadoDe(e)] },
  { titulo: "Avisos", ancho: 50, valor: (e) => e.avisos.join(" ") },
];

interface FilaBulto {
  escaneo: Escaneo;
  codigo: string;
  tipo: string | null;
  referencia: string | null;
  resultado: "Escaneado" | "Falta" | "Pendiente" | "Ajeno";
  leidoEn: string | null;
  leidoPor: string | null;
}

const COLUMNAS_BULTOS: readonly Columna<FilaBulto>[] = [
  ...COLUMNAS_CONTROL.map((c): Columna<FilaBulto> => ({ ...c, valor: (f) => c.valor(f.escaneo) })),
  { titulo: "Bulto", ancho: 26, valor: (f) => f.codigo },
  { titulo: "Tipo", ancho: 12, valor: (f) => f.tipo },
  { titulo: "Guía o movimiento", ancho: 19, valor: (f) => f.referencia },
  { titulo: "Resultado", ancho: 13, valor: (f) => f.resultado },
  { titulo: "Escaneado", ancho: 18, valor: (f) => fechaHora(f.leidoEn) },
  { titulo: "Escaneado por", ancho: 22, valor: (f) => f.leidoPor },
];

const filasBulto = (e: Escaneo): FilaBulto[] => [
  ...e.bultos.map(
    (b): FilaBulto => ({
      escaneo: e,
      codigo: b.codigo,
      tipo: b.tipo === "guia" ? "Guía" : "Interlocal",
      referencia: b.referencia,
      resultado: b.leidoEn === null ? textoSinEscanear(e) : "Escaneado",
      leidoEn: b.leidoEn,
      leidoPor: b.leidoPor,
    })
  ),
  ...e.ajenos.map((a): FilaBulto => ({ escaneo: e, ...a, tipo: null, referencia: null, resultado: "Ajeno" })),
];

const hojaDe = <T>(nombre: string, columnas: readonly Columna<T>[], filas: readonly T[]): HojaExcel => ({
  nombre,
  filas: [columnas.map((c) => c.titulo), ...filas.map((f) => columnas.map((c) => c.valor(f)))],
  anchos: columnas.map((c) => c.ancho),
  autofiltro: true,
});

export const excelEscaneos = (escaneos: readonly Escaneo[]): HojaExcel[] => [
  hojaDe("Controles", COLUMNAS_CONTROLES, escaneos),
  hojaDe("Bultos", COLUMNAS_BULTOS, escaneos.flatMap(filasBulto)),
];
