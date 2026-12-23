"use client";

import { Layers, Package, Shirt, type LucideIcon } from "lucide-react";
import { entero, NUM } from "@/components/noecom/util";
import { cn } from "@/lib/utils";
import { ETIQUETA_MERCADERIA, MERCADERIAS, type Mercaderia } from "@/schemas/noecom/noecom";

export type FiltroMercaderia = Mercaderia | "todos";

const OPCIONES: readonly FiltroMercaderia[] = [...MERCADERIAS, "todos"];

/** Tinte por opción (Industrial Vibrant): Producto azul, Insumos ámbar, Todos violeta. */
const ESTILO: Record<
  FiltroMercaderia,
  { etiqueta: string; icono: LucideIcon; activo: string; iconoInactivo: string; foco: string }
> = {
  producto: {
    etiqueta: ETIQUETA_MERCADERIA.producto,
    icono: Shirt,
    activo:
      "bg-blue-500/15 text-blue-700 ring-1 ring-inset ring-blue-500/50 dark:bg-blue-500/20 dark:text-blue-300",
    iconoInactivo: "text-blue-500",
    foco: "focus-visible:ring-blue-500",
  },
  insumos: {
    etiqueta: ETIQUETA_MERCADERIA.insumos,
    icono: Package,
    activo:
      "bg-amber-500/15 text-amber-700 ring-1 ring-inset ring-amber-500/50 dark:bg-amber-500/20 dark:text-amber-300",
    iconoInactivo: "text-amber-500",
    foco: "focus-visible:ring-amber-500",
  },
  todos: {
    etiqueta: "Todos",
    icono: Layers,
    activo:
      "bg-violet-500/15 text-violet-700 ring-1 ring-inset ring-violet-500/50 dark:bg-violet-500/20 dark:text-violet-300",
    iconoInactivo: "text-violet-500",
    foco: "focus-visible:ring-violet-500",
  },
};

/** Segmented control Producto | Insumos | Todos del Ciclo del pedido, con la cantidad de pedidos de cada uno. */
export function SelectorMercaderiaCiclo({
  valor,
  onCambiar,
  cantidades,
}: {
  valor: FiltroMercaderia;
  onCambiar: (m: FiltroMercaderia) => void;
  cantidades: Record<FiltroMercaderia, number>;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div
        role="group"
        aria-label="Tipo de mercadería"
        className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-xl border border-border/70 bg-card p-1"
      >
        {OPCIONES.map((m) => {
          const s = ESTILO[m];
          const Icono = s.icono;
          const activo = valor === m;
          return (
            <button
              key={m}
              type="button"
              aria-pressed={activo}
              onClick={() => onCambiar(m)}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-[background-color,color,opacity,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 sm:px-3.5",
                s.foco,
                activo ? s.activo : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Icono
                aria-hidden
                strokeWidth={1.75}
                className={cn("h-4 w-4", !activo && s.iconoInactivo)}
              />
              {s.etiqueta}
              <span className={cn(NUM, "text-xs")}>{entero(cantidades[m])}</span>
            </button>
          );
        })}
      </div>
      {valor === "insumos" && (
        <p className="text-xs text-muted-foreground">
          Vidriera, materiales de empaque, packaging y promoción
        </p>
      )}
    </div>
  );
}
