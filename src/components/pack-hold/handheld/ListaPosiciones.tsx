import { ArrowRight, CheckCircle2, Circle } from "lucide-react";

import { NUM } from "@/components/expedicion/comunes";
import { siguientePosicion } from "@/lib/pack-hold/handheld";
import { cn } from "@/lib/utils";
import type { Plan } from "@/schemas/pack-hold/packHold";

export function ListaPosiciones({ plan }: { plan: Plan }) {
  const siguiente = siguientePosicion(plan);
  return (
    <ol aria-label="Posiciones del plan" className="flex flex-col gap-2">
      {plan.posiciones.map((p) => {
        const sigue = p === siguiente;
        const Icono = p.ok ? CheckCircle2 : sigue ? ArrowRight : Circle;
        return (
          <li
            key={p.posicion}
            aria-current={sigue ? "step" : undefined}
            className={cn(
              "flex min-h-12 items-center gap-3 rounded-lg border px-3 py-2",
              p.ok
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : sigue
                  ? "border-2 border-blue-500 bg-blue-500/10 text-foreground"
                  : "border-border/70 bg-card text-foreground"
            )}
          >
            <Icono
              aria-hidden
              className={cn("h-5 w-5 shrink-0", !p.ok && (sigue ? "text-blue-600 dark:text-blue-400" : "text-muted-foreground"))}
              strokeWidth={1.75}
            />
            <span className="min-w-0 flex-1">
              <span className={cn(NUM, "block text-lg leading-tight font-bold break-all")}>{p.posicion}</span>
              <span className="block text-sm">
                Guía <span className={NUM}>{p.guia}</span>
              </span>
            </span>
            {(p.ok || sigue) && (
              <span className="shrink-0 text-sm font-semibold">{p.ok ? "Recogida" : "Sigue"}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
