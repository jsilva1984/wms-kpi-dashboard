"use client";

import { cn } from "@/lib/utils";
import type { CanalEcom } from "@/schemas/ingesta/ingesta";
import type { OpcionFiltro } from "@/components/noecom/controles";
import { EstadoVacio } from "@/components/noecom/Estados";

/** Los dos canales de Ecom (spec §7.1): MELI y todo lo demás = INTRALOG. */
export const OPCIONES_CANAL_ECOM: readonly OpcionFiltro[] = [
  { valor: "MELI", etiqueta: "MELI" },
  { valor: "INTRALOG", etiqueta: "INTRALOG" },
];

export const MENSAJE_SIN_DATOS_ECOM =
  "Todavía no hay pedidos Ecom cargados. Usá 'Actualizar desde WMS' arriba.";

/** Estado vacío cuando la tabla de Ecom todavía no tiene datos (sin filtros aplicados). */
export function EstadoSinDatosEcom() {
  return <EstadoVacio mensaje={MENSAJE_SIN_DATOS_ECOM} />;
}

const CLASE_CANAL: Record<CanalEcom, string> = {
  MELI: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  INTRALOG: "bg-blue-500/10 text-blue-700 dark:text-blue-300",
};

/** Chip de canal (MELI = amber, INTRALOG = blue). */
export function CanalChip({ canal, className }: { canal: CanalEcom; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-md px-2 py-0.5 text-xs font-semibold tracking-wide",
        CLASE_CANAL[canal],
        className
      )}
    >
      {canal}
    </span>
  );
}
