import {
  CircleSlash,
  ClipboardList,
  Container,
  Inbox,
  PackageCheck,
  PackageSearch,
  Truck,
  type LucideIcon,
} from "lucide-react";
import type { EtapaCiclo, PedidoCiclo } from "@/schemas/ciclo/ciclo";

export type EstiloEtapa = {
  etiqueta: string;
  /** Aclaración para el `title`. */
  ayuda: string;
  icono: LucideIcon;
  badge: string;
  bordeSuperior: string;
  iconoFondo: string;
  /** Tarjeta elegida como filtro. */
  activa: string;
};

const AZUL = {
  badge: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  bordeSuperior: "border-t-blue-500",
  iconoFondo: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  activa: "border-blue-500 bg-blue-500/10 ring-2 ring-blue-500/40",
};
const VIOLETA = {
  badge: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  bordeSuperior: "border-t-violet-500",
  iconoFondo: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  activa: "border-violet-500 bg-violet-500/10 ring-2 ring-violet-500/40",
};
const AMBAR = {
  badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  bordeSuperior: "border-t-amber-500",
  iconoFondo: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  activa: "border-amber-500 bg-amber-500/10 ring-2 ring-amber-500/40",
};
const ESMERALDA = {
  badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  bordeSuperior: "border-t-emerald-500",
  iconoFondo: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  activa: "border-emerald-500 bg-emerald-500/10 ring-2 ring-emerald-500/40",
};
const ROSA = {
  badge: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  bordeSuperior: "border-t-rose-500",
  iconoFondo: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  activa: "border-rose-500 bg-rose-500/10 ring-2 ring-rose-500/40",
};

export const ESTILO_ETAPA: Record<EtapaCiclo, EstiloEtapa> = {
  ingresado: { etiqueta: "Ingresado", ayuda: "Ingresado, todavía sin planificar", icono: Inbox, ...AZUL },
  planificado: { etiqueta: "Planificado", ayuda: "En una ola, todavía sin pickear", icono: ClipboardList, ...VIOLETA },
  en_picking: { etiqueta: "En picking", ayuda: "Queda algo por pickear o por separar", icono: PackageSearch, ...AMBAR },
  separado: { etiqueta: "Separado", ayuda: "Separado, todavía sin remito", icono: PackageCheck, ...AZUL },
  pre_despacho: { etiqueta: "Pre despacho", ayuda: "Con remito, sin guía", icono: Container, ...VIOLETA },
  despachado: { etiqueta: "Despachado", ayuda: "Todo lo separado está en una guía", icono: Truck, ...ESMERALDA },
  cerrado_sin_guia: {
    etiqueta: "Terminado sin guía",
    ayuda: "Terminado a mano en el WMS, sin cajas en guía ni en Pre despacho",
    icono: CircleSlash,
    ...ROSA,
  },
};

/** Las seis etapas con tarjeta, en orden ("cerrado_sin_guia" va aparte). */
export const ETAPAS_TARJETA = [
  "ingresado",
  "planificado",
  "en_picking",
  "separado",
  "pre_despacho",
  "despachado",
] as const satisfies readonly EtapaCiclo[];

export type ResumenEtapa = { pedidos: number; unidades: number };
export type ResumenEtapas = Record<EtapaCiclo, ResumenEtapa>;

/** Pedidos y unidades pedidas por etapa. */
export function resumirEtapas(pedidos: readonly PedidoCiclo[]): ResumenEtapas {
  const r: ResumenEtapas = {
    ingresado: { pedidos: 0, unidades: 0 },
    planificado: { pedidos: 0, unidades: 0 },
    en_picking: { pedidos: 0, unidades: 0 },
    separado: { pedidos: 0, unidades: 0 },
    pre_despacho: { pedidos: 0, unidades: 0 },
    despachado: { pedidos: 0, unidades: 0 },
    cerrado_sin_guia: { pedidos: 0, unidades: 0 },
  };
  for (const p of pedidos) {
    r[p.etapa].pedidos += 1;
    r[p.etapa].unidades += p.unidades;
  }
  return r;
}
