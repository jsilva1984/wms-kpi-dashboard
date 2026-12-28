"use client";

import { useId } from "react";
import { Shirt, ShoppingBag } from "lucide-react";
import { entero, ETIQUETA, NUM } from "@/components/planificar/comunes";
import { cn } from "@/lib/utils";

/** Qué se procesa en Pendientes: la mercadería (árbol) o las bolsas (una ola por local). */
export type VistaPlanificar = "mercaderia" | "bolsas";

export function SelectorVista({
  vista,
  onVista,
  localesConBolsas,
}: {
  vista: VistaPlanificar;
  onVista: (v: VistaPlanificar) => void;
  localesConBolsas: number;
}) {
  const id = useId();
  const opciones = [
    { valor: "mercaderia", texto: "Mercadería", Icono: Shirt, activo: "bg-blue-500 text-white shadow-sm shadow-blue-500/30", inactivo: "hover:bg-blue-500/10", anillo: "focus-visible:ring-blue-500" },
    { valor: "bolsas", texto: "Bolsas", Icono: ShoppingBag, activo: "bg-amber-500 text-white shadow-sm shadow-amber-500/30", inactivo: "hover:bg-amber-500/10", anillo: "focus-visible:ring-amber-500" },
  ] as const;
  return (
    <div className="flex flex-col gap-1">
      <span id={id} className={ETIQUETA}>
        Qué procesar
      </span>
      <div role="radiogroup" aria-labelledby={id} className="inline-flex w-fit max-w-full flex-wrap rounded-lg border border-border bg-muted/40 p-0.5">
        {opciones.map((o) => {
          const activo = vista === o.valor;
          return (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={activo}
              onClick={() => onVista(o.valor)}
              className={cn(
                "inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 disabled:opacity-60",
                o.anillo,
                activo ? o.activo : cn("text-muted-foreground hover:text-foreground", o.inactivo)
              )}
            >
              <o.Icono aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              {o.texto}
              {o.valor === "bolsas" && (
                <span
                  title="Locales con bolsas pendientes"
                  className={cn(NUM, "rounded px-1 text-xs", activo ? "bg-white/20" : "bg-amber-500/10 text-amber-800 dark:text-amber-300")}
                >
                  {entero(localesConBolsas)}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
