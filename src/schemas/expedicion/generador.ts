import { z } from "zod";

/**
 * CONTRATO — Expedición › Generador de etiquetas. Modelos guardados (diseño + datos) que se imprimen en la Zebra desde
 * el navegador. Los datos son una serie numerada o una lista importada de Excel. Los modelos son compartidos: los usa y
 * edita cualquiera con el permiso `expedicion.generador_etiquetas`.
 */

export const PERMISO_GENERADOR = "expedicion.generador_etiquetas" as const;

/** Medidas en cm: ancho × alto. */
export const TAMANOS_ETIQUETA = {
  "10x15": { anchoCm: 10, altoCm: 15, nombre: "10 × 15 cm" },
  "10x6": { anchoCm: 10, altoCm: 6, nombre: "10 × 6 cm" },
} as const;
export const TamanoEtiquetaSchema = z.enum(["10x15", "10x6"]);
export type TamanoEtiqueta = z.infer<typeof TamanoEtiquetaSchema>;

export const TIPOS_CODIGO = ["barras", "qr", "ninguno"] as const;
export const TipoCodigoSchema = z.enum(TIPOS_CODIGO);
export type TipoCodigo = z.infer<typeof TipoCodigoSchema>;

export const TamanoTextoSchema = z.enum(["chico", "mediano", "grande"]);
export type TamanoTexto = z.infer<typeof TamanoTextoSchema>;

export const AlineacionSchema = z.enum(["izquierda", "centro", "derecha"]);
export type Alineacion = z.infer<typeof AlineacionSchema>;

/** Etiquetas físicas por impresión, contando copias. */
export const MAX_FISICAS_POR_TANDA = 500;
export const MAX_COPIAS = 10;
export const MAX_TEXTO = 60;
/** Tope de la serie y de las filas de una lista. Se imprimen por partes. */
export const MAX_FILAS = 10_000;
export const MAX_COLUMNAS = 15;
export const MAX_CELDA = 90;
/** El servidor recibe hasta 4,5 MB por pedido. */
export const MAX_CARACTERES_LISTA = 3_000_000;

const indice = z.number().int().min(0).max(MAX_COLUMNAS - 1);

export const DatosSerieSchema = z
  .object({
    origen: z.literal("serie"),
    /** Va delante del número, o solo si no hay números. */
    prefijo: z.string().max(MAX_TEXTO, `El texto admite hasta ${MAX_TEXTO} caracteres.`),
    /** Los ceros de adelante marcan el largo: "001" → 001, 002, 003… Desde y Hasta vacíos: solo el texto. */
    desde: z.string().regex(/^\d{0,9}$/, "Desde tiene que ser un número de hasta 9 cifras."),
    hasta: z.string().regex(/^\d{0,9}$/, "Hasta tiene que ser un número de hasta 9 cifras."),
  })
  .refine((d) => (d.desde === "") === (d.hasta === ""), { error: "Completá Desde y Hasta, o dejá los dos vacíos." })
  .refine((d) => d.desde !== "" || d.prefijo.trim() !== "", { error: "Escribí un texto o completá los números." })
  .refine((d) => Number(d.hasta) >= Number(d.desde), { error: "Hasta tiene que ser igual o mayor que Desde." })
  .refine((d) => Number(d.hasta) - Number(d.desde) < MAX_FILAS, { error: "La serie admite hasta 10.000 etiquetas." });

export const DatosListaSchema = z
  .object({
    origen: z.literal("lista"),
    archivo: z.string().max(200),
    columnas: z.array(z.string().max(MAX_CELDA)).min(1, "La lista no tiene columnas.").max(MAX_COLUMNAS),
    filas: z.array(z.array(z.string().max(MAX_CELDA))).min(1, "La lista no tiene filas.").max(MAX_FILAS),
    /** Índices en `columnas`. */
    columnaCodigo: indice,
    columnaSegunda: indice.nullable(),
    /** Columna por la que se elige qué imprimir (p. ej. Pasillo). El valor se elige en cada impresión y no se guarda. */
    columnaFiltro: indice.nullable(),
  })
  .refine(
    (d) => [d.columnaCodigo, d.columnaSegunda ?? 0, d.columnaFiltro ?? 0].every((c) => c < d.columnas.length),
    { error: "Elegí las columnas de la lista." },
  );

export const DatosModeloSchema = z.discriminatedUnion("origen", [DatosSerieSchema, DatosListaSchema]);
export type DatosModelo = z.infer<typeof DatosModeloSchema>;
export type DatosLista = z.infer<typeof DatosListaSchema>;

export const DisenoEtiquetaSchema = z.object({
  tamano: TamanoEtiquetaSchema,
  codigo: TipoCodigoSchema,
  titulo: z.string().trim().max(40, "El título admite hasta 40 caracteres."),
  texto: TamanoTextoSchema,
  /** A lo ancho. A lo alto siempre va en el medio. Los modelos anteriores no la traen. */
  alineacion: AlineacionSchema.default("centro"),
  /** Dos códigos por etiqueta, para cortar al medio. Solo en 10 × 15. */
  dosPorEtiqueta: z.boolean(),
});
export type DisenoEtiqueta = z.infer<typeof DisenoEtiquetaSchema>;

/** POST (alta) y PUT (reemplaza todo). */
export const GuardarModeloBodySchema = z.object({
  nombre: z.string().trim().min(1, "Ponele un nombre al modelo.").max(60, "El nombre admite hasta 60 caracteres."),
  diseno: DisenoEtiquetaSchema,
  datos: DatosModeloSchema,
});
export type GuardarModeloBody = z.infer<typeof GuardarModeloBodySchema>;

const version = z.number().int().positive();
export const EditarModeloBodySchema = z.object({ version, modelo: GuardarModeloBodySchema });
export const EliminarModeloBodySchema = z.object({ version });
export const EliminarModeloResponseSchema = z.object({ ok: z.literal(true) });

export const ModeloResumenSchema = z.object({
  id: z.number().int().positive(),
  nombre: z.string(),
  version,
  tamano: TamanoEtiquetaSchema,
  origen: z.enum(["serie", "lista"]),
  actualizadoPor: z.string().nullable(),
  actualizadoEn: z.iso.datetime({ offset: true }),
});
export type ModeloResumen = z.infer<typeof ModeloResumenSchema>;

/** GET lista: por nombre, sin los datos. */
export const ModelosResponseSchema = z.object({ modelos: z.array(ModeloResumenSchema) });

/** GET, POST y PUT de uno. */
export const ModeloDetalleSchema = ModeloResumenSchema.extend({ modelo: GuardarModeloBodySchema });
export type ModeloDetalle = z.infer<typeof ModeloDetalleSchema>;

export const ErrorGeneradorSchema = z.object({
  error: z.enum(["NO_AUTENTICADO", "SIN_PERMISO", "INVALIDO", "NO_ENCONTRADO", "CONFLICTO", "ERROR"]),
  mensaje: z.string(),
});

export const GENERADOR_API = {
  base: "/api/expedicion/generador",
  uno: (id: number) => `/api/expedicion/generador/${id}`,
};
export const generadorKeys = {
  todo: ["expedicion", "generador"] as const,
  lista: ["expedicion", "generador", "lista"] as const,
  uno: (id: number) => ["expedicion", "generador", "uno", id] as const,
};
