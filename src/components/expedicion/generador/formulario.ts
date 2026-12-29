import type { DatosLista, DatosModelo, DisenoEtiqueta, GuardarModeloBody } from "@/schemas/expedicion/generador";

/** Estado del editor y sus conversiones con el contrato. Puro. */

export type DatosSerie = Extract<DatosModelo, { origen: "serie" }>;

/** La serie y la lista conviven para que cambiar de una a otra no borre lo cargado. */
export interface Formulario {
  nombre: string;
  diseno: DisenoEtiqueta;
  origen: DatosModelo["origen"];
  serie: DatosSerie;
  lista: DatosLista | null;
}

const SERIE_NUEVA: DatosSerie = { origen: "serie", prefijo: "", desde: "001", hasta: "190" };

export const MODELO_NUEVO: GuardarModeloBody = {
  nombre: "",
  diseno: { tamano: "10x15", codigo: "barras", titulo: "", texto: "mediano", alineacion: "centro", dosPorEtiqueta: false },
  datos: SERIE_NUEVA,
};

export const formularioDe = (m: GuardarModeloBody): Formulario => ({
  nombre: m.nombre,
  diseno: m.diseno,
  origen: m.datos.origen,
  serie: m.datos.origen === "serie" ? m.datos : SERIE_NUEVA,
  lista: m.datos.origen === "lista" ? m.datos : null,
});

/** El diseño tal como se guarda y se imprime. */
export const normalizarDiseno = (d: DisenoEtiqueta): DisenoEtiqueta => ({
  ...d,
  titulo: d.titulo.trim(),
  dosPorEtiqueta: d.tamano === "10x15" && d.dosPorEtiqueta,
});

function mismosDatos(a: DatosModelo, b: DatosModelo): boolean {
  if (a.origen === "serie") {
    return b.origen === "serie" && a.prefijo === b.prefijo && a.desde === b.desde && a.hasta === b.hasta;
  }
  // Las filas se comparan por referencia: solo cambian al importar otro Excel.
  return (
    b.origen === "lista" &&
    a.filas === b.filas &&
    a.columnaCodigo === b.columnaCodigo &&
    a.columnaSegunda === b.columnaSegunda &&
    a.columnaFiltro === b.columnaFiltro
  );
}

export function hayCambios(nombre: string, diseno: DisenoEtiqueta, datos: DatosModelo | null, base: GuardarModeloBody): boolean {
  const d = normalizarDiseno(base.diseno);
  return (
    nombre.trim() !== base.nombre.trim() ||
    diseno.tamano !== d.tamano ||
    diseno.codigo !== d.codigo ||
    diseno.titulo !== d.titulo ||
    diseno.texto !== d.texto ||
    diseno.alineacion !== d.alineacion ||
    diseno.dosPorEtiqueta !== d.dosPorEtiqueta ||
    !datos ||
    !mismosDatos(datos, base.datos)
  );
}

/** Lista recién leída; si reemplaza a otra, conserva las columnas elegidas que sigan existiendo con el mismo nombre. */
export function armarLista(
  previa: DatosLista | null,
  leida: { archivo: string; columnas: string[]; filas: string[][] },
): DatosLista {
  const conservar = (columna: number | null | undefined): number | null => {
    if (!previa || columna === null || columna === undefined) return null;
    const i = leida.columnas.indexOf(previa.columnas[columna]);
    return i < 0 ? null : i;
  };
  return {
    origen: "lista",
    archivo: leida.archivo.slice(0, 200),
    columnas: leida.columnas,
    filas: leida.filas,
    columnaCodigo: conservar(previa?.columnaCodigo) ?? 0,
    columnaSegunda: conservar(previa?.columnaSegunda),
    columnaFiltro: conservar(previa?.columnaFiltro),
  };
}

/** Primer mensaje de un `safeParse`, o null si pasó. */
export const primerProblema = (r: {
  success: boolean;
  error?: { issues: readonly { message: string }[] };
}): string | null => (r.success ? null : (r.error?.issues[0]?.message ?? "Revisá los datos."));

export const mensajeDe = (err: unknown) => (err instanceof Error && err.message ? err.message : String(err));
