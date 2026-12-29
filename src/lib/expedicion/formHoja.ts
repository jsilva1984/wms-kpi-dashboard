import { buscadorInterlocal, normalizar } from "@/lib/expedicion/formInterlocal";
import { fmtFechaHora } from "@/lib/format";
import type { Celda, Hoja as HojaExcel } from "@/lib/productividad/escribirXlsx";
import {
  claveEnvio,
  codigoHoja,
  GuardarHojaBodySchema,
  type Envio,
  type GuardarHojaBody,
  type Hoja,
  type InterlocalDespachado,
  type LocalPendiente,
} from "@/schemas/expedicion/hojasRuta";
import { ETIQUETA_MARCA, ETIQUETA_TIPO_ENVIO } from "@/schemas/expedicion/interlocales";

/* ---------------- Formulario ---------------- */

export interface DatosHoja {
  fecha: string;
  transporte: string;
  patente: string;
  chofer: string;
}

/** `hoja` = la que se modifica; null = alta. */
export const datosIniciales = (hoja: Hoja | null, hoy: string): DatosHoja => ({
  fecha: hoja?.fecha ?? hoy,
  transporte: hoja?.transporte ?? "",
  patente: hoja?.patente ?? "",
  chofer: hoja?.chofer ?? "",
});

/** Claves de los envíos tildados. */
export type Seleccion = ReadonlySet<string>;

/** Alta: los recientes. Al modificar: solo los que ya estaban en la hoja. */
export const seleccionInicial = (envios: readonly Envio[], modificando: boolean): Seleccion =>
  new Set(envios.filter((e) => (modificando ? e.incluido : e.reciente)).map(claveEnvio));

/** Los tildados que siguen disponibles, en el orden recibido. */
export const elegidosDe = (envios: readonly Envio[], seleccion: Seleccion): Envio[] =>
  envios.filter((e) => seleccion.has(claveEnvio(e)));

export function marcarEnvios(seleccion: Seleccion, envios: readonly Envio[], valor: boolean): Seleccion {
  const copia = new Set(seleccion);
  for (const e of envios) {
    if (valor) copia.add(claveEnvio(e));
    else copia.delete(claveEnvio(e));
  }
  return copia;
}

/** `viejos` va en un bloque aparte; los que ya están en la hoja quedan siempre arriba. */
export function separarPorAntiguedad(envios: readonly Envio[]): { principales: Envio[]; viejos: Envio[] } {
  const arriba = (e: Envio) => e.reciente || e.incluido;
  return { principales: envios.filter(arriba), viejos: envios.filter((e) => !arriba(e)) };
}

/** Por qué no se puede imprimir lo elegido; null = se puede. */
export function motivoNoImprime(elegidos: readonly Envio[]): string | null {
  const guias = elegidos.filter((e) => e.sinSeparar).map((e) => e.referencia);
  if (guias.length === 0) return null;
  const sujeto =
    guias.length === 1
      ? `la guía ${guias[0]} todavía no tiene separados`
      : `las guías ${guias.join(", ")} todavía no tienen separados`;
  return `No se puede imprimir: ${sujeto} producto e insumos. Actualizá desde el WMS.`;
}

export type ErroresHoja = Partial<Record<keyof GuardarHojaBody, string>>;
export type ResultadoHoja = { ok: true; body: GuardarHojaBody } | { ok: false; errores: ErroresHoja };

export function armarBody(local: string, datos: DatosHoja, elegidos: readonly Envio[]): ResultadoHoja {
  const r = GuardarHojaBodySchema.safeParse({
    local,
    ...datos,
    envios: elegidos.map(({ tipo, id }) => ({ tipo, id })),
  });
  if (r.success) return { ok: true, body: r.data };
  const errores: ErroresHoja = {};
  for (const issue of r.error.issues) {
    const campo = issue.path[0] as keyof GuardarHojaBody;
    errores[campo] ??= issue.message;
  }
  return { ok: false, errores };
}

/* ---------------- Locales con envíos ---------------- */

/** Valor del filtro para los locales sin grupo de clientes. */
export const SIN_GRUPO = "__sin_grupo__";

export interface FiltrosLocales {
  texto: string;
  /** "" = todos. */
  grupo: string;
}
export const FILTROS_LOCALES_VACIOS: FiltrosLocales = { texto: "", grupo: "" };

/** Grupos presentes, por nombre; "Sin grupo" al final si hace falta. */
export function opcionesGrupo(locales: readonly LocalPendiente[]): { valor: string; etiqueta: string }[] {
  const grupos = [...new Set(locales.flatMap((l) => l.grupos))].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  const opciones = grupos.map((g) => ({ valor: g, etiqueta: g }));
  if (locales.some((l) => l.grupos.length === 0)) opciones.push({ valor: SIN_GRUPO, etiqueta: "Sin grupo" });
  return opciones;
}

export function filtrarLocales(locales: readonly LocalPendiente[], { texto, grupo }: FiltrosLocales): LocalPendiente[] {
  const q = normalizar(texto);
  return locales.filter(
    (l) =>
      (grupo === "" || (grupo === SIN_GRUPO ? l.grupos.length === 0 : l.grupos.includes(grupo))) &&
      normalizar(`${l.codigo} ${l.nombre}`).includes(q)
  );
}

/** El código tipeado, si es numérico y ese local no está en la lista (puede tener guías de más de 30 días). */
export function codigoFueraDeLista(locales: readonly LocalPendiente[], texto: string): string | null {
  const codigo = texto.trim();
  return /^\d{1,20}$/.test(codigo) && !locales.some((l) => l.codigo === codigo) ? codigo : null;
}

/* ---------------- Hojas creadas ---------------- */

export interface FiltrosHojas {
  /** Local, código HDR, transporte, patente o chofer. */
  texto: string;
  /** "" = todos. */
  estado: string;
}
export const FILTROS_HOJAS_VACIOS: FiltrosHojas = { texto: "", estado: "" };

/** Los lectores con otro idioma de teclado cambian el guion de "HDR-12" por otro símbolo. */
export const normalizarHdr =(texto: string): string => normalizar(texto).replace(/^hdr[^a-z0-9]?(?=\d|$)/, "hdr-");

export function filtrarHojas(hojas: readonly Hoja[], { texto, estado }: FiltrosHojas): Hoja[] {
  const q = normalizarHdr(texto);
  return hojas.filter(
    (h) =>
      (estado === "" || h.estado === estado) &&
      [codigoHoja(h.id), `${h.local.codigo} ${h.local.nombre}`, h.transporte, h.patente, h.chofer].some((v) =>
        normalizar(v ?? "").includes(q)
      )
  );
}

/* ---------------- Histórico Despachados ---------------- */

export interface FiltrosDespachados {
  /** Local, movimiento, remito, etiqueta, observaciones o código HDR. */
  texto: string;
  /** "" = todas. */
  marca: string;
  /** "" = todos. */
  tipo: string;
}
export const FILTROS_DESPACHADOS_VACIOS: FiltrosDespachados = { texto: "", marca: "", tipo: "" };

export function filtrarDespachados(
  interlocales: readonly InterlocalDespachado[],
  { texto, marca, tipo }: FiltrosDespachados
): InterlocalDespachado[] {
  const coincide = buscadorInterlocal(texto);
  const hdr = normalizarHdr(texto);
  return interlocales.filter(
    (i) =>
      (marca === "" || i.marca === marca) &&
      (tipo === "" || i.tipo === tipo) &&
      (coincide(i) || (i.hoja !== null && normalizar(codigoHoja(i.hoja.id)).includes(hdr)))
  );
}

/** Para las celdas del Excel; "" si no hay dato. */
export const fechaHora = (iso: string | null | undefined): string =>
  iso ? fmtFechaHora.format(new Date(iso)).replace(",", "") : "";

const COLUMNAS: readonly { titulo: string; ancho: number; valor: (i: InterlocalDespachado) => Celda }[] = [
  { titulo: "Movimiento", ancho: 14, valor: (i) => i.movimiento },
  { titulo: "Remito", ancho: 14, valor: (i) => i.remito },
  { titulo: "Fecha", ancho: 12, valor: (i) => ({ fecha: i.fecha }) },
  { titulo: "Código origen", ancho: 14, valor: (i) => i.origen.codigo },
  { titulo: "Origen", ancho: 28, valor: (i) => i.origen.nombre },
  { titulo: "Código destino", ancho: 15, valor: (i) => i.destino.codigo },
  { titulo: "Destino", ancho: 28, valor: (i) => i.destino.nombre },
  { titulo: "Marca", ancho: 15, valor: (i) => (i.marca ? ETIQUETA_MARCA[i.marca] : null) },
  { titulo: "Tipo", ancho: 18, valor: (i) => ETIQUETA_TIPO_ENVIO[i.tipo] },
  { titulo: "Bultos", ancho: 9, valor: (i) => i.bultos },
  { titulo: "Etiquetas", ancho: 40, valor: (i) => i.etiquetas.join(", ") },
  { titulo: "Observaciones", ancho: 34, valor: (i) => i.observaciones },
  { titulo: "Hoja de ruta", ancho: 13, valor: (i) => (i.hoja ? codigoHoja(i.hoja.id) : null) },
  { titulo: "Salió", ancho: 18, valor: (i) => fechaHora(i.hoja?.impresaEn) },
  { titulo: "Registrado por", ancho: 22, valor: (i) => i.creadoPor },
  { titulo: "Registrado", ancho: 18, valor: (i) => fechaHora(i.creadoEn) },
];

export const excelDespachados = (interlocales: readonly InterlocalDespachado[]): HojaExcel[] => [
  {
    nombre: "Despachados",
    filas: [COLUMNAS.map((c) => c.titulo), ...interlocales.map((i) => COLUMNAS.map((c) => c.valor(i)))],
    anchos: COLUMNAS.map((c) => c.ancho),
    autofiltro: true,
  },
];
