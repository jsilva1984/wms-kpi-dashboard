import { TONO } from "@/components/planificar/comunes";
import {
  DATOS_COURIER,
  ETIQUETA_TIPO_OLA,
  MAX_PEDIDOS_POR_OLA,
  PAUSA_SEG_POR_DEFECTO,
  UNIDADES_AWADA,
  UNIDADES_MULTI,
  UNIDADES_SU,
  type CorridaEcom,
  type CourierEcom,
  type EstadoCorridaEcom,
  type EstadoOlaEcom,
  type OlaPropuesta,
  type TipoOlaEcom,
} from "@/schemas/planificacion/olasEcom";

/** Ola tildada en la propuesta, con el nombre (quizás editado) que se manda al WMS. */
export type OlaElegida = Pick<OlaPropuesta, "nombre" | "paqueteIds" | "pedidos" | "unidades" | "pedidosSu" | "desde" | "hasta">;

/** Pill gris para lo cancelado (no se mandó). */
const GRIS = "border-border bg-muted/50 text-muted-foreground";

export const ESTILO_ESTADO_OLA: Record<EstadoOlaEcom, { texto: string; clase: string; borde: string }> = {
  pendiente: { texto: "Pendiente", clase: TONO.violet, borde: "border-l-violet-500" },
  ok: { texto: "OK", clase: TONO.emerald, borde: "border-l-emerald-500" },
  omitida: { texto: "Omitida", clase: TONO.amber, borde: "border-l-amber-500" },
  error: { texto: "Error", clase: TONO.rose, borde: "border-l-rose-500" },
  cancelada: { texto: "Cancelada", clase: GRIS, borde: "border-l-border" },
};

export const ESTILO_ESTADO_CORRIDA_ECOM: Record<EstadoCorridaEcom, { texto: string; clase: string }> = {
  en_curso: { texto: "En curso", clase: TONO.violet },
  completa: { texto: "Completa", clase: TONO.emerald },
  cortada: { texto: "Cortada", clase: TONO.rose },
  cancelada: { texto: "Cancelada", clase: TONO.amber },
  error: { texto: "Error", clase: TONO.rose },
};

/** Rango del tope de unidades de cada tipo. */
export const RANGO_UNIDADES: Record<TipoOlaEcom, { defecto: number; min: number; max: number }> = {
  multi: UNIDADES_MULTI,
  su: UNIDADES_SU,
  awada: UNIDADES_AWADA,
};

export const ETIQUETA_TOPE: Record<TipoOlaEcom, string> = {
  multi: "Tope de unidades por ola",
  su: "Pedidos por ola",
  awada: "Tope estricto de unidades",
};

/** "Same day" en Intralog (SD en el WMS), "Flex" en Meli. */
export const etiquetaSameday = (courier: CourierEcom): string => (courier === "meli" ? "Flex" : "Same day");

export const etiquetaEntrega = (courier: CourierEcom, sameday: boolean): string => (sameday ? etiquetaSameday(courier) : "Normal");

/** "Intralog · Same day · Multi (2+ u.)". */
export const textoFiltro = (f: { courier: CourierEcom; sameday: boolean; tipo: TipoOlaEcom }): string =>
  `${DATOS_COURIER[f.courier].etiqueta} · ${etiquetaEntrega(f.courier, f.sameday)} · ${ETIQUETA_TIPO_OLA[f.tipo]}`;

/** Motivo de cierre de la ola en texto corto. */
export function textoMotivo(motivo: string): string {
  switch (motivo) {
    case "pedidos":
      return `llegó a ${MAX_PEDIDOS_POR_OLA} pedidos`;
    case "unidades":
    case "tope-unidades":
      return "llegó al tope de unidades";
    case "pedido-grande":
      return "pedido grande, va solo";
    case "relleno-su":
      return "relleno con SU";
    case "incompleta":
      return "incompleta";
    default:
      return motivo.replace(/-/g, " ");
  }
}

/** Segundos estimados por ola en el WMS. */
const SEG_POR_OLA = 15;
const SEG_POR_OLA_SU = 10;

/** Minutos estimados de una corrida: olas × 15 s (SU × 10 s) + la pausa entre olas (por defecto 0 s). */
export function minutosEstimados(olas: number, tipo: TipoOlaEcom, pausaSeg = PAUSA_SEG_POR_DEFECTO): number {
  if (olas <= 0) return 0;
  const seg = olas * (tipo === "su" ? SEG_POR_OLA_SU : SEG_POR_OLA) + (olas - 1) * pausaSeg;
  return Math.max(1, Math.ceil(seg / 60));
}

/** Olas ya resueltas de una corrida (ok + error + omitidas + canceladas): el "x" de "x de N". */
export const olasHechas = (c: Pick<CorridaEcom, "olasOk" | "olasError" | "olasOmitidas" | "olasCanceladas">): number =>
  c.olasOk + c.olasError + c.olasOmitidas + c.olasCanceladas;

export const BOTON_VIOLETA =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-violet-600 px-3.5 text-sm font-semibold text-white shadow-sm shadow-violet-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-50";
