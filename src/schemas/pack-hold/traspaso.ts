import { z } from "zod";

/**
 * Traspaso del Panel a Pack and Hold. Lo hace un administrador con el archivo que arma
 * scripts/traspaso-pack-hold/armar.mjs. Entra todo junto o nada, y se puede repetir hasta que alguien cargue algo.
 * Las filas se validan en la base (tipos, claves y restricciones de cada tabla).
 */

const entero = z.number().int().nonnegative();
const FilasSchema = z.array(z.record(z.string(), z.unknown()));

export const CantidadesPackHoldSchema = z.object({
  layout: entero,
  guias: entero,
  contenedores: entero,
  posiciones: entero,
  planes: entero,
  posicionesDePlanes: entero,
  eventos: entero,
});
export type CantidadesPackHold = z.infer<typeof CantidadesPackHoldSchema>;

export const DatosPackHoldSchema = z.object({
  /** [posición, zona, nave] */
  layout: z.array(z.tuple([z.string(), z.string(), z.string().nullable()])).min(1),
  guias: FilasSchema,
  posiciones: FilasSchema,
  planes: FilasSchema,
  eventos: FilasSchema,
});

export const ArchivoPackHoldSchema = z.object({
  origen: z.literal("pack-hold"),
  version: z.literal(1),
  leidoEn: z.iso.datetime({ offset: true }),
  cantidades: CantidadesPackHoldSchema,
  datos: DatosPackHoldSchema,
});
export type ArchivoPackHold = z.infer<typeof ArchivoPackHoldSchema>;

/** POST `datos` → `CantidadesPackHold`: lo que quedó en el tablero. */
export const TRASPASO_PACK_HOLD_API = "/api/admin/traspaso-pack-hold";
