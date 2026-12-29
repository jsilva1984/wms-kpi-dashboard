import { z } from "zod";

/**
 * Traspaso del Panel a Expedición. Lo hace una sola vez un administrador, con el archivo que arma
 * scripts/traspaso-expedicion/armar.mjs. Se puede repetir hasta cerrarlo.
 * Las filas se validan en la base (tipos, claves y restricciones de cada tabla).
 */

/** En el orden en que hay que importarlos. */
export const TIPOS_TRASPASO = ["hojas", "interlocales", "guias", "items", "controles"] as const;
export type TipoTraspaso = (typeof TIPOS_TRASPASO)[number];

/** Filas por envío: cada control lleva adentro todos sus bultos. */
export const FILAS_POR_TANDA: Record<TipoTraspaso, number> = {
  hojas: 500,
  interlocales: 400,
  guias: 400,
  items: 1000,
  controles: 100,
};

const entero = z.number().int().nonnegative();
const FilasSchema = z.array(z.record(z.string(), z.unknown()));

export const CantidadesTraspasoSchema = z.object({
  interlocales: entero,
  pendientes: entero,
  etiquetas: entero,
  hojas: entero,
  /** Renglones de las hojas. */
  envios: entero,
  guiasEnHoja: entero,
  controles: entero,
  bultos: entero,
  lecturas: entero,
});
export type CantidadesTraspaso = z.infer<typeof CantidadesTraspasoSchema>;

export const ArchivoTraspasoSchema = z.object({
  version: z.literal(1),
  leidoEn: z.iso.datetime({ offset: true }),
  ultimoMovimiento: z.number().int().positive(),
  cantidades: CantidadesTraspasoSchema,
  filas: z.object({
    hojas: FilasSchema,
    interlocales: FilasSchema,
    guias: FilasSchema,
    items: FilasSchema,
    controles: FilasSchema,
  }),
});
export type ArchivoTraspaso = z.infer<typeof ArchivoTraspasoSchema>;

/* GET /api/admin/traspaso-expedicion */
export const EstadoTraspasoSchema = z.object({
  iniciadoEn: z.iso.datetime({ offset: true }).nullable(),
  cerradoEn: z.iso.datetime({ offset: true }).nullable(),
  cerradoPor: z.string().nullable(),
  cantidades: CantidadesTraspasoSchema,
});
export type EstadoTraspaso = z.infer<typeof EstadoTraspasoSchema>;

/* POST /api/admin/traspaso-expedicion → responde EstadoTraspaso ("importar" responde { filas }) */
export const PasoTraspasoBodySchema = z.discriminatedUnion("paso", [
  z.object({ paso: z.literal("iniciar") }),
  z.object({
    paso: z.literal("importar"),
    tipo: z.enum(TIPOS_TRASPASO),
    filas: FilasSchema.min(1).max(1000),
  }),
  z.object({ paso: z.literal("cerrar"), ultimoMovimiento: z.number().int().positive() }),
]);
export type PasoTraspasoBody = z.infer<typeof PasoTraspasoBodySchema>;
export const ImportarTraspasoResponseSchema = z.object({ filas: entero });

export const ErrorTraspasoSchema = z.object({
  error: z.enum(["NO_AUTENTICADO", "SIN_PERMISO", "INVALIDO", "CONFLICTO", "ERROR"]),
  mensaje: z.string(),
});
export const TRASPASO_API = "/api/admin/traspaso-expedicion";
export const traspasoKey = ["admin", "traspaso-expedicion"] as const;
