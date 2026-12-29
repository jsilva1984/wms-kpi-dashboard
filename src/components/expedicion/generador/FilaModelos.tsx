"use client";

import { useId } from "react";
import { Plus } from "lucide-react";
import { ETIQUETA, NUM } from "@/components/expedicion/comunes";
import { ModelosSkeleton } from "@/components/expedicion/generador/GeneradorSkeleton";
import { ErrorCarga } from "@/components/noecom/Estados";
import { useModelos } from "@/hooks/queries/useGenerador";
import { cn } from "@/lib/utils";
import { TAMANOS_ETIQUETA } from "@/schemas/expedicion/generador";

const TARJETA_MODELO =
  "flex min-h-14 max-w-full flex-col items-start justify-center gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500";

/** Modelos guardados + "Nuevo modelo". */
export function FilaModelos({
  elegido,
  onElegir,
  onNuevo,
}: {
  /** null = modelo nuevo. */
  elegido: number | null;
  onElegir: (id: number) => void;
  onNuevo: () => void;
}) {
  const idTitulo = useId();
  const query = useModelos();
  const modelos = query.data?.modelos;

  return (
    <section aria-labelledby={idTitulo} className="flex flex-col gap-2">
      <h2 id={idTitulo} className={ETIQUETA}>
        Modelos guardados
      </h2>
      {!modelos && query.isError && (
        <ErrorCarga
          titulo="No se pudieron cargar los modelos"
          error={query.error}
          onReintentar={() => void query.refetch()}
          reintentando={query.isFetching}
        />
      )}
      <div className="flex flex-wrap items-stretch gap-2">
        <button
          type="button"
          onClick={onNuevo}
          aria-pressed={elegido === null}
          className={cn(
            TARJETA_MODELO,
            "flex-row items-center gap-2 border-dashed text-sm font-semibold text-teal-700 dark:text-teal-300",
            elegido === null ? "border-teal-500 bg-teal-500/15" : "border-teal-500/40 hover:bg-teal-500/10"
          )}
        >
          <Plus aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          Nuevo modelo
        </button>
        {!modelos && query.isPending && <ModelosSkeleton />}
        {modelos?.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => onElegir(m.id)}
            aria-pressed={m.id === elegido}
            className={cn(
              TARJETA_MODELO,
              m.id === elegido
                ? "border-teal-500 bg-teal-500/15"
                : "border-border/70 bg-card hover:border-teal-500/40 hover:bg-teal-500/5"
            )}
          >
            <span className="max-w-full truncate text-sm font-semibold text-foreground">{m.nombre}</span>
            <span className="text-xs text-muted-foreground">
              <span className={NUM}>{TAMANOS_ETIQUETA[m.tamano].nombre}</span> · {m.origen === "serie" ? "Serie" : "Lista"}
            </span>
          </button>
        ))}
        {modelos?.length === 0 && (
          <p className="self-center px-1 text-sm text-muted-foreground">Todavía no hay modelos guardados.</p>
        )}
      </div>
    </section>
  );
}
