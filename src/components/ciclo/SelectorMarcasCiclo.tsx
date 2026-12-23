"use client";

import { EtiquetaFiltro } from "@/components/noecom/controles";
import { cn } from "@/lib/utils";

const ORDEN_MARCAS: readonly string[] = ["CHEEKY", "CQQTQ", "AWADA", "FLY"];

const prioridad = (marca: string): number => {
  const i = ORDEN_MARCAS.indexOf(marca.trim().toUpperCase());
  return i === -1 ? ORDEN_MARCAS.length : i;
};

/** Marcas sin repetir: primero las principales y después el resto alfabético. */
export function ordenarMarcas(marcas: Iterable<string>): string[] {
  return [...new Set(marcas)].sort((a, b) => prioridad(a) - prioridad(b) || a.localeCompare(b, "es-AR"));
}

function BotonMarca({ texto, activo, onClick }: { texto: string; activo: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={cn(
        "inline-flex h-9 items-center rounded-lg px-3 text-sm font-semibold transition-[background-color,color,opacity,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:px-3.5",
        activo
          ? "bg-blue-500/15 text-blue-700 ring-1 ring-inset ring-blue-500/50 dark:bg-blue-500/20 dark:text-blue-300"
          : "text-muted-foreground hover:bg-muted hover:text-foreground"
      )}
    >
      {texto}
    </button>
  );
}

/** Filtro de marca con selección múltiple. Selección vacía = todas. */
export function SelectorMarcasCiclo({
  opciones,
  seleccion,
  onCambiar,
}: {
  opciones: readonly string[];
  seleccion: readonly string[];
  onCambiar: (marcas: string[]) => void;
}) {
  const alternar = (marca: string) =>
    onCambiar(seleccion.includes(marca) ? seleccion.filter((m) => m !== marca) : [...seleccion, marca]);

  return (
    <div className="flex flex-col gap-1">
      <EtiquetaFiltro>Marca</EtiquetaFiltro>
      <div
        role="group"
        aria-label="Marca"
        className="flex w-fit max-w-full flex-wrap items-center gap-1 rounded-xl border border-border/70 bg-card p-1"
      >
        <BotonMarca texto="Todas" activo={seleccion.length === 0} onClick={() => onCambiar([])} />
        {opciones.map((m) => (
          <BotonMarca key={m} texto={m} activo={seleccion.includes(m)} onClick={() => alternar(m)} />
        ))}
      </div>
    </div>
  );
}
