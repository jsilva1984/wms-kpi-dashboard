import { z } from "zod";

import { DIGITOS_ETIQUETA, textoEtiqueta } from "@/schemas/expedicion/etiquetas";

/**
 * CONTRATO — Expedición › Interlocales (doc §4.3). Envíos entre locales cargados a mano desde el rótulo, con una
 * etiqueta `interlocal-NNNNN` por bulto. No toca el WMS: todo vive en Supabase.
 *
 * Reglas (mockup aprobado el 28/12/2026):
 *  - Si sale de Casa Central (33000) y es productos/varios, el número lo asigna la base al guardar y es el mismo para
 *    movimiento y remito. En el resto se carga a mano (el remito es opcional). Al editar uno automático se conserva.
 *  - El contador arranca sin número (null): hasta cargar el último del Panel no se puede guardar uno automático.
 *  - Exactamente una etiqueta por bulto, ya impresa (<= última) y en un solo interlocal vivo.
 *  - Solo se modifica o elimina si está `pendiente`. Eliminar = queda `anulado` (con quién y cuándo) y libera etiquetas.
 *  - El historial del Panel se migra a estas tablas antes de usarlas: los datos viejos pueden traer códigos de etiqueta
 *    con otro formato, locales que ya no existen o ninguna etiqueta. Por eso las etiquetas viajan como texto.
 *  - Origen y destino: locales de `clientes` que no son canal CLIENTE ni están borrados, y distintos entre sí.
 */

export const ORIGEN_NUMERACION_AUTOMATICA = "33000";
export const MAX_BULTOS = 200;

export const TIPOS_ENVIO = ["productos", "varios", "control_calidad"] as const;
export const TipoEnvioSchema = z.enum(TIPOS_ENVIO);
export type TipoEnvio = z.infer<typeof TipoEnvioSchema>;
export const ETIQUETA_TIPO_ENVIO: Record<TipoEnvio, string> = {
  productos: "Productos",
  varios: "Varios",
  control_calidad: "Control de calidad",
};

export const MARCAS_INTERLOCAL = ["CHEEKY", "COMO QUIERES", "AWADA", "ESTUDIO 5"] as const;
export const MarcaInterlocalSchema = z.enum(MARCAS_INTERLOCAL);
export type MarcaInterlocal = z.infer<typeof MarcaInterlocalSchema>;
export const ETIQUETA_MARCA: Record<MarcaInterlocal, string> = {
  CHEEKY: "Cheeky",
  "COMO QUIERES": "Como Quieres",
  AWADA: "Awada",
  "ESTUDIO 5": "Estudio 5",
};

export const esNumeroAutomatico = (tipo: TipoEnvio, origen: string): boolean =>
  origen === ORIGEN_NUMERACION_AUTOMATICA && tipo !== "control_calidad";

const FORMATO_ESCANEO = new RegExp(`^(?:interlocal.?)?(\\d{1,${DIGITOS_ETIQUETA}})$`, "i");

/**
 * Lo escaneado o tipeado → número de etiqueta. Acepta "interlocal-04214", el guion cambiado por otro símbolo (lectores
 * con otro idioma de teclado) o solo el número. null = no es una etiqueta de interlocal.
 */
export function numeroDeEtiqueta(crudo: string): number | null {
  const n = Number(FORMATO_ESCANEO.exec(crudo.trim())?.[1] ?? 0);
  return n > 0 ? n : null;
}

const entero = z.number().int().min(0);
/** Código completo, ej. "interlocal-04214" (armarlo con `textoEtiqueta`). */
const etiqueta = z.string().trim().min(1).max(60);

export const LocalSchema = z.object({ codigo: z.string().min(1), nombre: z.string() });
export type Local = z.infer<typeof LocalSchema>;

export const InterlocalSchema = z.object({
  id: z.number().int().positive(),
  /** Sube en cada cambio: se manda al editar o eliminar para no pisar a otro usuario. */
  version: z.number().int().positive(),
  movimiento: z.string(),
  remito: z.string().nullable(),
  automatico: z.boolean(),
  tipo: TipoEnvioSchema,
  fecha: z.iso.date(),
  marca: MarcaInterlocalSchema.nullable(),
  origen: LocalSchema,
  destino: LocalSchema,
  observaciones: z.string().nullable(),
  bultos: z.number().int().positive(),
  /** En el orden de carga; una por bulto (los migrados del Panel pueden traer menos). */
  etiquetas: z.array(etiqueta),
  creadoPor: z.string().nullable(),
  creadoEn: z.iso.datetime({ offset: true }),
});
export type Interlocal = z.infer<typeof InterlocalSchema>;

/** GET /api/expedicion/interlocales — los pendientes (más nuevos primero) y lo que necesita el formulario. */
export const InterlocalesResponseSchema = z.object({
  interlocales: z.array(InterlocalSchema),
  locales: z.array(LocalSchema),
  /** Solo orientativo: el número real se asigna al guardar. null = falta cargar el último del Panel. */
  proximoNumero: z.number().int().positive().nullable(),
  ultimaEtiqueta: entero,
  puedeEliminar: z.boolean(),
});
export type InterlocalesResponse = z.infer<typeof InterlocalesResponseSchema>;

const textoOpcional = (max: number, nombre: string) =>
  z
    .string()
    .trim()
    .max(max, `${nombre}: hasta ${max} caracteres.`)
    .nullable()
    .transform((v) => v || null);

/** POST /api/expedicion/interlocales (alta) y PUT /api/expedicion/interlocales/[id] (edición, con `version`). */
export const GuardarInterlocalBodySchema = z
  .object({
    tipo: TipoEnvioSchema,
    fecha: z.iso.date("Falta la fecha."),
    marca: MarcaInterlocalSchema.nullable(),
    origen: z.string().trim().min(1, "Elegí el origen."),
    destino: z.string().trim().min(1, "Elegí el destino."),
    /** Se ignoran si el número es automático. */
    movimiento: textoOpcional(40, "N° de movimiento"),
    remito: textoOpcional(40, "N° de remito"),
    observaciones: textoOpcional(300, "Observaciones"),
    bultos: z
      .number({ error: "Ingresá cuántos bultos son." })
      .int("Los bultos tienen que ser un número entero.")
      .min(1, "Tiene que haber al menos un bulto.")
      .max(MAX_BULTOS, `Hasta ${MAX_BULTOS} bultos por interlocal.`),
    etiquetas: z.array(etiqueta).max(MAX_BULTOS),
  })
  .superRefine((v, ctx) => {
    const error = (campo: string, message: string) => ctx.addIssue({ code: "custom", path: [campo], message });
    if (v.origen === v.destino) error("destino", "El origen y el destino son el mismo local.");
    if (!esNumeroAutomatico(v.tipo, v.origen) && !v.movimiento) error("movimiento", "Falta el número de movimiento.");
    if (new Set(v.etiquetas).size !== v.etiquetas.length) error("etiquetas", "Hay una etiqueta repetida.");
    else if (v.etiquetas.length !== v.bultos) {
      error("etiquetas", `Falta una etiqueta por bulto: van ${v.etiquetas.length} de ${v.bultos}.`);
    }
  });
export type GuardarInterlocalBody = z.infer<typeof GuardarInterlocalBodySchema>;

const version = z.number().int().positive();
export const EditarInterlocalBodySchema = z.object({ version, datos: GuardarInterlocalBodySchema });
export type EditarInterlocalBody = z.infer<typeof EditarInterlocalBodySchema>;

/** Respuesta de alta y edición: el número que quedó. */
export const GuardarInterlocalResponseSchema = z.object({ id: z.number().int().positive(), movimiento: z.string() });
export type GuardarInterlocalResponse = z.infer<typeof GuardarInterlocalResponseSchema>;

/** DELETE /api/expedicion/interlocales/[id] */
export const EliminarInterlocalBodySchema = z.object({ version });
export const EliminarInterlocalResponseSchema = z.object({ ok: z.literal(true) });

/** CONFLICTO: otro usuario lo cambió, ya no está pendiente, la etiqueta está en uso o falta iniciar la numeración. */
export const ErrorInterlocalesSchema = z.object({
  error: z.enum(["NO_AUTENTICADO", "SIN_PERMISO", "INVALIDO", "NO_ENCONTRADO", "CONFLICTO", "ERROR"]),
  mensaje: z.string(),
});

export const INTERLOCALES_API = {
  base: "/api/expedicion/interlocales",
  uno: (id: number) => `/api/expedicion/interlocales/${id}`,
};
export const interlocalesKeys = { todo: ["expedicion", "interlocales"] as const };

export { textoEtiqueta };
