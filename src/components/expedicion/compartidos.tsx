import { NUM } from "@/components/expedicion/comunes";
import { cn } from "@/lib/utils";
import { codigoHoja } from "@/schemas/expedicion/hojasRuta";
import type { Local } from "@/schemas/expedicion/interlocales";

/** Piezas que repiten las tablas de Interlocales, Hoja de Ruta e Histórico Despachados. */

const ETIQUETAS_VISIBLES = 3;

export function NombreLocal({ local }: { local: Local }) {
  return (
    <span>
      <span className={cn(NUM, "font-semibold text-teal-700 dark:text-teal-300")}>{local.codigo}</span> {local.nombre}
    </span>
  );
}

/** "HDR-12". */
export function CodigoHoja({ id, className }: { id: number; className?: string }) {
  return <span className={cn(NUM, "font-semibold whitespace-nowrap", className)}>{codigoHoja(id)}</span>;
}

/** Un código por renglón: cortados por el guion no se leen. */
function Codigos({ codigos, className }: { codigos: readonly string[]; className?: string }) {
  return (
    <span className={cn("block", className)}>
      {codigos.map((c) => (
        <span key={c} className="block whitespace-nowrap">
          {c}
        </span>
      ))}
    </span>
  );
}

export function ListaEtiquetas({ etiquetas }: { etiquetas: readonly string[] }) {
  if (etiquetas.length === 0) return <span className="text-xs text-amber-700 dark:text-amber-300">Sin etiquetas</span>;
  const clase = cn(NUM, "text-xs text-muted-foreground");
  if (etiquetas.length <= ETIQUETAS_VISIBLES) return <Codigos codigos={etiquetas} className={clase} />;
  return (
    <details className={clase}>
      <summary className="cursor-pointer rounded-sm whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500">
        {etiquetas[0]} y {etiquetas.length - 1} más
      </summary>
      <Codigos codigos={etiquetas.slice(1)} />
    </details>
  );
}
