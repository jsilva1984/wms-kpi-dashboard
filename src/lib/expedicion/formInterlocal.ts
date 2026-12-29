import {
  esNumeroAutomatico,
  GuardarInterlocalBodySchema,
  numeroDeEtiqueta,
  ORIGEN_NUMERACION_AUTOMATICA,
  textoEtiqueta,
  type GuardarInterlocalBody,
  type Interlocal,
  type Local,
  type MarcaInterlocal,
  type TipoEnvio,
} from "@/schemas/expedicion/interlocales";

/* ---------------- Estado ---------------- */

/** El interlocal que se está modificando, tal como estaba al abrirlo. */
export interface EdicionInterlocal {
  id: number;
  version: number;
  movimiento: string;
  remito: string;
  automatico: boolean;
}

export interface FormInterlocal {
  tipo: TipoEnvio;
  fecha: string;
  marca: MarcaInterlocal | null;
  origen: Local | null;
  destino: Local | null;
  /** Texto del campo; ver `bultosDe`. */
  bultos: string;
  /** Solo lo tipeado: el número automático nunca se guarda acá (ver `numeracion`). */
  movimiento: string;
  remito: string;
  observaciones: string;
  etiquetas: readonly string[];
  /** null = alta. */
  edicion: EdicionInterlocal | null;
}

export function formVacio(locales: readonly Local[], hoy: string): FormInterlocal {
  return {
    tipo: "productos",
    fecha: hoy,
    marca: null,
    origen: locales.find((l) => l.codigo === ORIGEN_NUMERACION_AUTOMATICA) ?? null,
    destino: null,
    bultos: "1",
    movimiento: "",
    remito: "",
    observaciones: "",
    etiquetas: [],
    edicion: null,
  };
}

/** Después de guardar: conserva tipo, fecha, marca y origen; vacía el resto. */
export const formSiguiente = (form: FormInterlocal): FormInterlocal => ({
  ...form,
  destino: null,
  bultos: "1",
  movimiento: "",
  remito: "",
  observaciones: "",
  etiquetas: [],
  edicion: null,
});

export function interlocalAForm(i: Interlocal): FormInterlocal {
  return {
    tipo: i.tipo,
    fecha: i.fecha,
    marca: i.marca,
    origen: i.origen,
    destino: i.destino,
    bultos: String(i.bultos),
    movimiento: i.automatico ? "" : i.movimiento,
    remito: i.automatico ? "" : (i.remito ?? ""),
    observaciones: i.observaciones ?? "",
    etiquetas: i.etiquetas,
    edicion: {
      id: i.id,
      version: i.version,
      movimiento: i.movimiento,
      remito: i.remito ?? "",
      automatico: i.automatico,
    },
  };
}

/** ¿Hay algo cargado que se perdería? `base` = el formulario recién abierto. */
export const hayCambios = (form: FormInterlocal, base: FormInterlocal): boolean =>
  JSON.stringify(form) !== JSON.stringify(base);

/** NaN si el campo está vacío o no es un número. */
export const bultosDe = (form: FormInterlocal): number => (form.bultos.trim() === "" ? Number.NaN : Number(form.bultos));

/* ---------------- Numeración ---------------- */

export type Numeracion =
  | { modo: "manual" }
  /** Ya tenía número automático: lo conserva. */
  | { modo: "conserva"; movimiento: string; remito: string }
  /** Lo asigna el servidor al guardar. null = falta cargar el último del Panel. */
  | { modo: "nuevo"; proximo: number | null };

export function numeracion(form: FormInterlocal, proximoNumero: number | null): Numeracion {
  if (!esNumeroAutomatico(form.tipo, form.origen?.codigo ?? "")) return { modo: "manual" };
  if (form.edicion?.automatico) {
    return { modo: "conserva", movimiento: form.edicion.movimiento, remito: form.edicion.remito };
  }
  return { modo: "nuevo", proximo: proximoNumero };
}

/* ---------------- Etiquetas ---------------- */

export type ResultadoEtiqueta = { ok: true; form: FormInterlocal } | { ok: false; error: string };

/** Agrega lo escaneado. Compara por número, para reconocer también los códigos viejos con otro formato. */
export function agregarEtiqueta(
  form: FormInterlocal,
  crudo: string,
  { ultimaEtiqueta, interlocales }: { ultimaEtiqueta: number; interlocales: readonly Interlocal[] }
): ResultadoEtiqueta {
  const fallo = (error: string): ResultadoEtiqueta => ({ ok: false, error });
  const numero = numeroDeEtiqueta(crudo);
  if (numero === null) return fallo("Eso no es una etiqueta de interlocal.");

  const texto = textoEtiqueta(numero);
  const esLaMisma = (codigo: string) => numeroDeEtiqueta(codigo) === numero;

  if (numero > ultimaEtiqueta) return fallo(`La etiqueta ${texto} todavía no se imprimió.`);
  if (form.etiquetas.some(esLaMisma)) return fallo(`La etiqueta ${texto} ya está cargada.`);
  const otro = interlocales.find((i) => i.id !== form.edicion?.id && i.etiquetas.some(esLaMisma));
  if (otro) return fallo(`La etiqueta ${texto} ya está en el movimiento ${otro.movimiento}.`);

  const bultos = bultosDe(form);
  if (!(bultos >= 1)) return fallo("Ingresá primero cuántos bultos son.");
  if (form.etiquetas.length >= bultos) {
    return fallo(bultos === 1 ? "Ya está la etiqueta del único bulto." : `Ya están las etiquetas de los ${bultos} bultos.`);
  }
  return { ok: true, form: { ...form, etiquetas: [...form.etiquetas, texto] } };
}

/* ---------------- Form → body ---------------- */

export type ErroresForm = Partial<Record<keyof GuardarInterlocalBody, string>>;
export type ResultadoForm = { ok: true; body: GuardarInterlocalBody } | { ok: false; errores: ErroresForm };

export const FALTA_NUMERACION = "Falta cargar el último número de movimiento del panel";

export function validarForm(form: FormInterlocal, proximoNumero: number | null): ResultadoForm {
  const num = numeracion(form, proximoNumero);
  const manual = num.modo === "manual";
  const r = GuardarInterlocalBodySchema.safeParse({
    tipo: form.tipo,
    fecha: form.fecha,
    marca: form.marca,
    origen: form.origen?.codigo ?? "",
    destino: form.destino?.codigo ?? "",
    movimiento: manual ? form.movimiento : null,
    remito: manual ? form.remito : null,
    observaciones: form.observaciones,
    bultos: bultosDe(form),
    etiquetas: form.etiquetas,
  });

  const errores: ErroresForm = {};
  if (num.modo === "nuevo" && num.proximo === null) errores.movimiento = `${FALTA_NUMERACION}.`;
  if (r.success) return errores.movimiento ? { ok: false, errores } : { ok: true, body: r.data };
  for (const issue of r.error.issues) {
    const campo = issue.path[0] as keyof GuardarInterlocalBody;
    errores[campo] ??= issue.message;
  }
  return { ok: false, errores };
}

/* ---------------- Filtro de la lista ---------------- */

export interface FiltrosInterlocales {
  /** Local, movimiento, remito, etiqueta u observaciones. */
  texto: string;
  /** "" = todas. */
  marca: string;
}

export const FILTROS_INTERLOCALES_VACIOS: FiltrosInterlocales = { texto: "", marca: "" };

/** Minúsculas y sin acentos. */
export const normalizar = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

type BuscableInterlocal = Pick<
  Interlocal,
  "origen" | "destino" | "movimiento" | "remito" | "observaciones" | "etiquetas"
>;

/** Compara con lo buscado (también una etiqueta escaneada). Sin texto, coinciden todos. */
export function buscadorInterlocal(texto: string): (i: BuscableInterlocal) => boolean {
  const q = normalizar(texto);
  if (q === "") return () => true;
  const numero = numeroDeEtiqueta(texto);
  return (i) =>
    [
      `${i.origen.codigo} ${i.origen.nombre}`,
      `${i.destino.codigo} ${i.destino.nombre}`,
      i.movimiento,
      i.remito ?? "",
      i.observaciones ?? "",
      ...i.etiquetas,
    ].some((v) => normalizar(v).includes(q)) ||
    (numero !== null && i.etiquetas.some((e) => numeroDeEtiqueta(e) === numero));
}

/** Conserva el orden recibido. */
export function filtrarInterlocales(
  interlocales: readonly Interlocal[],
  { texto, marca }: FiltrosInterlocales
): Interlocal[] {
  const coincide = buscadorInterlocal(texto);
  return interlocales.filter((i) => (marca === "" || i.marca === marca) && coincide(i));
}
