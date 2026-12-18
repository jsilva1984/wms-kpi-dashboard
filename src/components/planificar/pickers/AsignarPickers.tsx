"use client";

import { useId, useRef, useState } from "react";
import { History, Waves, type LucideIcon } from "lucide-react";
import { HistorialPickers } from "@/components/planificar/pickers/HistorialPickers";
import { OlasPickers } from "@/components/planificar/pickers/OlasPickers";
import { cn } from "@/lib/utils";

type Pestana = "olas" | "historial";

const PESTANAS: readonly { id: Pestana; texto: string; Icono: LucideIcon; activa: string }[] = [
  { id: "olas", texto: "Olas", Icono: Waves, activa: "border-blue-500 text-blue-600 dark:text-blue-400" },
  { id: "historial", texto: "Historial", Icono: History, activa: "border-violet-500 text-violet-600 dark:text-violet-400" },
];

/** Planeamiento › Asignar pickers: pestañas Olas (asignar en el WMS) e Historial (registro). */
export function AsignarPickers() {
  const idBase = useId();
  const [activa, setActiva] = useState<Pestana>("olas");
  const refs = useRef<Partial<Record<Pestana, HTMLButtonElement | null>>>({});

  const onTeclas = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const i = PESTANAS.findIndex((p) => p.id === activa);
    const sig = PESTANAS[(i + (e.key === "ArrowRight" ? 1 : PESTANAS.length - 1)) % PESTANAS.length];
    if (!sig) return;
    setActiva(sig.id);
    refs.current[sig.id]?.focus();
  };

  return (
    <div className="flex flex-col gap-6">
      <div role="tablist" aria-label="Asignar pickers" onKeyDown={onTeclas} className="flex gap-1 border-b border-border/70">
        {PESTANAS.map(({ id, texto, Icono, activa: claseActiva }) => {
          const sel = id === activa;
          return (
            <button
              key={id}
              ref={(el) => {
                refs.current[id] = el;
              }}
              id={`${idBase}-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={sel}
              aria-controls={`${idBase}-panel-${id}`}
              tabIndex={sel ? 0 : -1}
              onClick={() => setActiva(id)}
              className={cn(
                "-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60",
                sel ? claseActiva : "border-transparent text-muted-foreground hover:border-blue-500/40 hover:text-foreground"
              )}
            >
              <Icono aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              {texto}
            </button>
          );
        })}
      </div>

      {/* Se montan solo al abrirse; el caché de TanStack Query hace que volver sea instantáneo. */}
      <div role="tabpanel" id={`${idBase}-panel-${activa}`} aria-labelledby={`${idBase}-tab-${activa}`}>
        {activa === "olas" ? <OlasPickers /> : <HistorialPickers />}
      </div>
    </div>
  );
}
