import { z } from "zod";

/**
 * CONTRATO — Planeamiento › Status de oleadas. Solo lectura, en vivo del WMS (pantalla Pedidos › Avance finishing).
 *
 * Endpoints del WMS (verificados el 28/12/2026):
 *  - GET picking/find_avance_by?nombre=&fecha_dd=YYYY-MM-DD&fecha_hh=YYYY-MM-DD(exclusiva: día siguiente)&finishing=true
 *      → array plano, una fila por ola × piso: {pickingId, nombre, tipo, tipo_orden, fecha:"YYYY-MM-DD", piso, requeridas,
 *        pickeadas, separadas, avance_finishing ("NaN" si no hay pickeadas), …}. Sin `finishing=true` faltan las olas en
 *        separación y las finalizadas. No pagina.
 *  - GET picking/find_by (el de Asignar pickers), mismas fechas → estado del WMS y cantidad de pedidos por pickingId.
 *
 * Reglas del usuario (28/12/2026): el estado sale de las UNIDADES, no del estado del WMS (PI_FINISHING puede tener un
 * piso entero sin pickear, ej. 128840). "Terminada" = todos los pisos pickeados y separados al 100 %.
 * Las bolsas y muchas olas Ecom no registran separación en el WMS: quedan "En separación" (se muestra lo que dice el WMS).
 */

export const PISOS_CD = [1, 2, 3, 4] as const;
export const MAX_DIAS_STATUS_OLEADAS = 31;
/** Cada cuánto se relee con la pantalla abierta. */
export const REFRESCO_STATUS_OLEADAS_MS = 60_000;

const entero = z.number().int().min(0);
const fecha = z.iso.date();

export const TipoOleadaSchema = z.enum(["noecom", "ecom"]);
export type TipoOleada = z.infer<typeof TipoOleadaSchema>;
export const ETIQUETA_TIPO_OLEADA: Record<TipoOleada, string> = { noecom: "No Ecom", ecom: "Ecom" };

export const EstadoOleadaSchema = z.enum([
  "sin_empezar",
  "en_picking",
  "picking_y_separacion",
  "falta_pickear",
  "en_separacion",
  "cerrada_con_faltante",
  "terminada",
]);
export type EstadoOleada = z.infer<typeof EstadoOleadaSchema>;
/** En orden del proceso (el de los filtros). */
export const ESTADOS_OLEADA = EstadoOleadaSchema.options;
export const ETIQUETA_ESTADO_OLEADA: Record<EstadoOleada, string> = {
  sin_empezar: "Sin empezar",
  en_picking: "En picking",
  picking_y_separacion: "Picking y separación",
  falta_pickear: "Falta pickear",
  en_separacion: "En separación",
  cerrada_con_faltante: "Cerrada con faltante",
  terminada: "Terminada",
};
export const AYUDA_ESTADO_OLEADA: Record<EstadoOleada, string> = {
  sin_empezar: "No hay nada pickeado",
  en_picking: "Falta pickear y todavía no se separó nada",
  picking_y_separacion: "Falta pickear y se está separando",
  falta_pickear: "Lo pickeado ya está separado, pero quedan unidades sin pickear",
  en_separacion: "Todo pickeado, falta separar",
  cerrada_con_faltante: "El WMS la finalizó con unidades sin pickear",
  terminada: "Todos los pisos pickeados y separados al 100 %",
};

export const PisoOleadaSchema = z.object({
  piso: z.number().int(),
  requeridas: entero,
  pickeadas: entero,
  separadas: entero,
});
export type PisoOleada = z.infer<typeof PisoOleadaSchema>;

export const OleadaSchema = z.object({
  pickingId: z.number().int().positive(),
  /** Nombre en el WMS, ej. "128840-LUN C/P CHK 2". */
  nombre: z.string(),
  tipo: TipoOleadaSchema,
  fecha,
  /** null si la ola no vino en picking/find_by (se creó entre las dos lecturas). */
  pedidos: entero.nullable(),
  estado: EstadoOleadaSchema,
  /** Suma de los pisos. */
  requeridas: entero,
  pickeadas: entero,
  separadas: entero,
  /** Solo los pisos con unidades, de menor a mayor. */
  pisos: z.array(PisoOleadaSchema),
});
export type Oleada = z.infer<typeof OleadaSchema>;

/** GET /api/planificar/status-oleadas?desde=&hasta= (inclusive). */
export const StatusOleadasQuerySchema = z.object({ desde: fecha, hasta: fecha });
export const StatusOleadasResponseSchema = z.object({
  /** Más nuevas primero. Solo los tipos que el usuario puede ver. */
  oleadas: z.array(OleadaSchema),
  tipos: z.array(TipoOleadaSchema),
  leidoEn: z.iso.datetime({ offset: true }),
});
export type StatusOleadasResponse = z.infer<typeof StatusOleadasResponseSchema>;

export const STATUS_OLEADAS_API = "/api/planificar/status-oleadas";
export const statusOleadasKey = (desde: string, hasta: string) => ["planificar", "status-oleadas", desde, hasta] as const;
