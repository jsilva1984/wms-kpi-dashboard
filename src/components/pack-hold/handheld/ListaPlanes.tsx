"use client";

import { ChevronRight } from "lucide-react";

import { Aviso } from "@/components/admin/primitivas";
import { NUM } from "@/components/expedicion/comunes";
import { TACTIL_TEAL_SUAVE } from "@/components/expedicion/control/estilos";
import type { usePlanesActivos } from "@/hooks/queries/usePackHold";
import { contarRecogidas } from "@/lib/pack-hold/handheld";
import { cn } from "@/lib/utils";
import type { Plan } from "@/schemas/pack-hold/packHold";

interface ListaPlanesProps {
  consulta: ReturnType<typeof usePlanesActivos>;
  onElegir: (plan: Plan) => void;
}

export function ListaPlanes({ consulta, onElegir }: ListaPlanesProps) {
  const { data, isPending, error, isFetching, refetch } = consulta;

  if (isPending) {
    return (
      <div role="status" aria-label="Cargando los planes" className="flex flex-col gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl bg-teal-500/10" />
        ))}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <Aviso tono="rose" role="alert" className="text-base">
          {data ? "No se pudo actualizar la lista. " : ""}
          {error.message}
        </Aviso>
      )}
      {data?.planes.length === 0 && (
        <p className="rounded-xl border border-dashed border-teal-500/40 bg-teal-500/5 p-4 text-base text-foreground">
          No hay planes para despachar.
        </p>
      )}
      {data && data.planes.length > 0 && (
        <ul className="flex flex-col gap-2">
          {data.planes.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => onElegir(p)}
                className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-l-4 border-border/70 border-l-teal-500 bg-card px-3 py-2 text-left transition-colors duration-150 ease-out hover:bg-teal-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
              >
                <span className="min-w-0 flex-1">
                  <span className={cn(NUM, "block text-lg font-bold break-all text-foreground")}>{p.codigo}</span>
                  <span className="block truncate text-base text-muted-foreground">{p.cliente}</span>
                </span>
                <span className={cn(NUM, "shrink-0 text-lg font-bold text-foreground")}>
                  {contarRecogidas(p)}/{p.posiciones.length}
                  <span className="sr-only"> posiciones recogidas</span>
                </span>
                <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-teal-600 dark:text-teal-400" strokeWidth={1.75} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" disabled={isFetching} onClick={() => void refetch()} className={TACTIL_TEAL_SUAVE}>
        {isFetching ? "Actualizando…" : "Actualizar lista"}
      </button>
    </div>
  );
}
