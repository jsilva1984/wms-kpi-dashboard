import { z } from "zod";

/**
 * CONTRATO — Planeamiento › Asignar pickers. Paso posterior a Planificar pedidos (No Ecom): a cada ola PI_PENDIENTE
 * del WMS sin agrupación se le guarda la agrupación (nombre = nombre de la ola sin el "NNNNNN-") y la cantidad de
 * pickers, por endpoint y sin Agente. Cada asignación queda registrada (fecha, ola, pickers por piso).
 *
 * Endpoints del WMS (verificados el 18/12/2026 con 128265 RETIRA C/P CQ y 128266 RETIRA CQ):
 *  - GET  picking/find_by?fecha_dd=YYYY-MM-DD&fecha_hh=YYYY-MM-DD(día siguiente)&finishing=false&estadoId=&pedido=&page=1&start=0&limit=N
 *         → [{pickingId, nombre, estado, tipo, tipo_orden, fecha, pedidos, unidades_requeridas, agrupacion_nombre, …}]
 *  - POST picking/agrupacion/resumen  {pickingIds:[id]}  → [{piso, unidades, posiciones, contenedores}]   (lectura)
 *  - POST picking/agrupacion/asignar  {pickingIds:[id], nombre, cantidadPickers, estaciones:null, posiciones:null}
 *         → {resultado:"EXITO", mensajes:[], asignaciones:[{piso, pasillo, unidades, pickerNumero}]}       (solo arma el reparto)
 *  - POST picking/agrupacion/guardar  (mismo cuerpo que asignar) → {resultado:"EXITO", mensajes:[]}        (ESCRIBE)
 *  Después de guardar, find_by trae agrupacion_nombre = "<n> - <nombre>" (ej. "1606 - RETIRA CQ").
 *
 * Reglas del usuario (18/12/2026), siempre redondeando hacia arriba:
 *  - CAL/PERF (el nombre de la ola tiene "C/P" como palabra; así lo genera Planificar pedidos): piso 1 → 1 picker si
 *    tiene unidades; piso 3 → 1 cada 250 u.; otro piso (no debería pasar) → 1 cada 200 u.
 *  - Resto: cada piso con unidades → 1 picker cada 200 u.
 *  - Tope de 12 pickers por ola en TODAS. Ninguna ola mezcla calzado con ropa (se saca "Una sola ola").
 *
 * Ajuste del usuario (21/12/2026):
 *  - Solo se asignan las olas PLANIFICADAS EN EL TABLERO (Planificar pedidos GR&T y Olas Ecom) y que NO sean AWADA.
 *    El WMS no guarda quién planificó: una ola es del tablero si su nombre (sin "NNNNNN-") es el de un plan / ola
 *    del tablero (o el mismo con su letra A, B…) y se creó dentro de la ventana de ese envío
 *    (RPC planificar_pickers_olas_tablero; ventana: VENTANA_ANTES_MIN antes del fin del envío … VENTANA_DESPUES_MIN después).
 *  - Ecom: solo modalidad SU y MU (las SM no). Regla "ecom": cada piso con unidades → 1 picker cada 120 u.
 */

export const UNIDADES_POR_PICKER = 200;
export const UNIDADES_POR_PICKER_CAL_PERF_PISO_3 = 250;
export const UNIDADES_POR_PICKER_ECOM = 120;
/** Modalidades Ecom (mod_ecom del WMS) a las que se les asignan pickers. */
export const MODALIDADES_ECOM_PICKERS = ["SU", "MU"] as const;
/** Ventana para reconocer una ola del tablero: minutos antes del fin del envío del plan / ola y después. */
export const VENTANA_ANTES_MIN = 15;
export const VENTANA_DESPUES_MIN = 3;
export const MAX_PICKERS_POR_OLA = 12;
export const MAX_OLAS_POR_ASIGNACION = 30;
/** Días hacia atrás en los que se buscan olas PI_PENDIENTE sin agrupación. */
export const DIAS_OLAS_PENDIENTES = 3;
export const ESTADO_OLA_PENDIENTE = "PI_PENDIENTE";
export const TIPOS_ORDEN_NO_ECOM = ["REP", "B2B"] as const;
export const MAX_DIAS_HISTORIAL = 92;

export const ReglaPickersSchema = z.enum(["cal_perf", "resto", "ecom"]);
export type ReglaPickers = z.infer<typeof ReglaPickersSchema>;
export const ETIQUETA_REGLA: Record<ReglaPickers, string> = { cal_perf: "CAL/PERF", resto: "Resto", ecom: "Ecom" };

/** Fila de la RPC planificar_pickers_olas_tablero: lo que el tablero mandó al WMS (sin AWADA; Ecom solo SU/MU). */
export const EnvioTableroSchema = z.object({
  origen: z.enum(["grt", "ecom"]),
  nombres: z.array(z.string()),
  desde: z.string(),
  hasta: z.string(),
});
export type EnvioTablero = z.infer<typeof EnvioTableroSchema>;

const entero = z.number().int().min(0);
const iso = z.iso.datetime({ offset: true });
const fecha = z.iso.date();

/** Una fila de picking/agrupacion/resumen. */
export const PisoResumenSchema = z.object({
  piso: z.number().int(),
  unidades: entero,
  posiciones: entero,
  contenedores: entero,
});
export type PisoResumen = z.infer<typeof PisoResumenSchema>;

export const PickersPisoSchema = z.object({ piso: z.number().int(), pickers: entero });
export type PickersPiso = z.infer<typeof PickersPisoSchema>;

/** Ola del WMS lista para asignar, con el cálculo de la regla. */
export const OlaPickersSchema = z.object({
  pickingId: z.number().int().positive(),
  /** Nombre en el WMS, ej. "128266-RETIRA CQ". */
  nombre: z.string(),
  /** Nombre a cargar en la agrupación, ej. "RETIRA CQ". */
  nombreAgrupacion: z.string().min(1),
  tipoOrden: z.string(),
  fecha: iso,
  pedidos: entero,
  unidades: entero,
  regla: ReglaPickersSchema,
  pisos: z.array(PisoResumenSchema),
  /** Pickers por piso según la regla (antes del tope). */
  pickersPorPiso: z.array(PickersPisoSchema),
  /** Suma de pickersPorPiso (sin tope). */
  pickersSinTope: entero,
  /** min(pickersSinTope, 12), al menos 1. */
  pickers: z.number().int().min(1).max(MAX_PICKERS_POR_OLA),
});
export type OlaPickers = z.infer<typeof OlaPickersSchema>;

/** GET /api/planificar/pickers */
export const OlasPickersResponseSchema = z.object({
  olas: z.array(OlaPickersSchema),
  leidoEn: iso,
  puedeAsignar: z.boolean(),
});
export type OlasPickersResponse = z.infer<typeof OlasPickersResponseSchema>;

/** POST /api/planificar/pickers — asigna y guarda en el WMS, ola por ola (una falla no corta el resto). */
export const AsignarPickersBodySchema = z.object({
  olas: z
    .array(
      z.object({
        pickingId: z.number().int().positive(),
        nombreAgrupacion: z.string().trim().min(1, "Falta el nombre de la agrupación.").max(80),
        pickers: z
          .number()
          .int()
          .min(1, "Al menos 1 picker.")
          .max(MAX_PICKERS_POR_OLA, `Como máximo ${MAX_PICKERS_POR_OLA} pickers.`),
      })
    )
    .min(1, "Elegí al menos una ola.")
    .max(MAX_OLAS_POR_ASIGNACION, `Hasta ${MAX_OLAS_POR_ASIGNACION} olas por vez.`)
    .refine((xs) => new Set(xs.map((x) => x.pickingId)).size === xs.length, "Hay olas repetidas."),
});
export type AsignarPickersBody = z.infer<typeof AsignarPickersBodySchema>;

export const EstadoAsignacionSchema = z.enum(["ok", "error", "omitida"]);
export const ResultadoAsignacionSchema = z.object({
  pickingId: z.number().int().positive(),
  nombre: z.string(),
  /** ok = guardada y verificada; omitida = ya no estaba PI_PENDIENTE sin agrupación; error = el WMS no la guardó. */
  estado: EstadoAsignacionSchema,
  pickers: entero,
  agrupacionNombre: z.string().nullable(),
  mensaje: z.string().nullable(),
  /** false si el WMS guardó pero no se pudo escribir el registro en Supabase (se avisa, no se reintenta en el WMS). */
  registrada: z.boolean(),
});
export type ResultadoAsignacion = z.infer<typeof ResultadoAsignacionSchema>;
export const AsignarPickersResponseSchema = z.object({ resultados: z.array(ResultadoAsignacionSchema) });
export type AsignarPickersResponse = z.infer<typeof AsignarPickersResponseSchema>;

/* ---------------- Registro ---------------- */

export const RepartoWmsSchema = z.object({
  piso: z.number().int(),
  pasillo: z.number().int().nullable(),
  unidades: entero,
  pickerNumero: z.number().int(),
});
export type RepartoWms = z.infer<typeof RepartoWmsSchema>;

export const PisoRegistroSchema = z.object({
  piso: z.number().int(),
  unidades: entero,
  posiciones: entero,
  contenedores: entero,
  /** Pickers del piso según la regla. */
  pickersRegla: entero,
  /** Pickers distintos que el WMS puso en ese piso (del reparto de asignar); null si no hay reparto. */
  pickersWms: entero.nullable(),
});
export type PisoRegistro = z.infer<typeof PisoRegistroSchema>;

export const RegistroAsignacionSchema = z.object({
  id: z.number().int().positive(),
  /** Día (America/Argentina/Buenos_Aires) de la asignación. */
  fecha: fecha,
  asignadoEn: iso,
  asignadoPor: z.string().nullable(),
  pickingId: z.number().int().positive(),
  olaNombre: z.string(),
  agrupacionNombre: z.string().nullable(),
  regla: ReglaPickersSchema,
  tipoOrden: z.string().nullable(),
  unidades: entero,
  pickersRegla: entero,
  pickers: entero,
  /** true si pickers ≠ el de la regla (corregido a mano). */
  corregido: z.boolean(),
  pisos: z.array(PisoRegistroSchema),
  repartoWms: z.array(RepartoWmsSchema),
});
export type RegistroAsignacion = z.infer<typeof RegistroAsignacionSchema>;

export const HistorialPickersQuerySchema = z.object({ desde: fecha, hasta: fecha });
/** GET /api/planificar/pickers/historial?desde=&hasta= (inclusive, hasta MAX_DIAS_HISTORIAL días). */
export const HistorialPickersResponseSchema = z.object({ registros: z.array(RegistroAsignacionSchema) });
export type HistorialPickersResponse = z.infer<typeof HistorialPickersResponseSchema>;

export const PICKERS_API = {
  olas: "/api/planificar/pickers",
  historial: "/api/planificar/pickers/historial",
};
export const pickersKeys = {
  olas: ["planificar", "pickers", "olas"] as const,
  historial: (desde: string, hasta: string) => ["planificar", "pickers", "historial", desde, hasta] as const,
};
