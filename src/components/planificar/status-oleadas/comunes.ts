import { TONO } from "@/components/planificar/comunes";
import type { EstadoOleada } from "@/schemas/planificacion/statusOleadas";

/** Badge (y chip activo) y punto de cada estado. */
export const ESTILO_ESTADO_OLEADA: Record<EstadoOleada, { clase: string; punto: string }> = {
  sin_empezar: {
    clase: "border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300",
    punto: "bg-slate-400",
  },
  en_picking: { clase: TONO.blue, punto: "bg-blue-500" },
  picking_y_separacion: { clase: TONO.amber, punto: "bg-amber-500" },
  falta_pickear: { clase: TONO.rose, punto: "bg-rose-500" },
  en_separacion: { clase: TONO.violet, punto: "bg-violet-500" },
  // Gris con borde ámbar: ya no está en curso, pero cerró incompleta.
  cerrada_con_faltante: {
    clase: "border-amber-500/60 bg-slate-500/10 text-slate-700 dark:text-slate-300",
    punto: "bg-slate-400 ring-2 ring-amber-500/60",
  },
  terminada: { clase: TONO.emerald, punto: "bg-emerald-500" },
};
