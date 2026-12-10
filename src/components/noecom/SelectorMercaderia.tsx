"use client";

import { Package, Shirt, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMercaderia } from "@/components/noecom/MercaderiaContext";
import { ETIQUETA_MERCADERIA, MERCADERIAS, type Mercaderia } from "@/schemas/noecom/noecom";

const ICONO: Record<Mercaderia, LucideIcon> = {
  producto: Shirt,
  insumos: Package,
};

/** Tinte activo por opción (Industrial Vibrant): Producto azul, Insumos ámbar. */
const ACTIVO: Record<Mercaderia, string> = {
  producto:
    "bg-blue-500/15 text-blue-700 ring-1 ring-inset ring-blue-500/50 dark:bg-blue-500/20 dark:text-blue-300",
  insumos:
    "bg-amber-500/15 text-amber-700 ring-1 ring-inset ring-amber-500/50 dark:bg-amber-500/20 dark:text-amber-300",
};

const ICONO_INACTIVO: Record<Mercaderia, string> = {
  producto: "text-blue-500",
  insumos: "text-amber-500",
};

const FOCO: Record<Mercaderia, string> = {
  producto: "focus-visible:ring-blue-500",
  insumos: "focus-visible:ring-amber-500",
};

/** Segmented control Producto | Insumos para las 4 páginas de Status No Ecom. */
export function SelectorMercaderia({ className }: { className?: string }) {
  const { mercaderia, setMercaderia } = useMercaderia();

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div
        role="group"
        aria-label="Tipo de mercadería"
        className="inline-flex w-fit items-center gap-1 rounded-xl border border-border/70 bg-card p-1"
      >
        {MERCADERIAS.map((m) => {
          const Icono = ICONO[m];
          const activo = mercaderia === m;
          return (
            <button
              key={m}
              type="button"
              aria-pressed={activo}
              onClick={() => setMercaderia(m)}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-[background-color,color,opacity,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2",
                FOCO[m],
                activo
                  ? ACTIVO[m]
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Icono
                aria-hidden
                strokeWidth={1.75}
                className={cn("h-4 w-4", !activo && ICONO_INACTIVO[m])}
              />
              {ETIQUETA_MERCADERIA[m]}
            </button>
          );
        })}
      </div>
      {mercaderia === "insumos" && (
        <p className="text-xs text-muted-foreground">
          Vidriera, materiales de empaque, packaging y promoción
        </p>
      )}
    </div>
  );
}
