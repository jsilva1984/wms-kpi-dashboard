import { CheckCircle2, CircleDashed } from "lucide-react";

import { NUM } from "@/components/expedicion/comunes";
import { cn } from "@/lib/utils";
import { ETIQUETA_TIPO_BULTO, type BultoControl } from "@/schemas/expedicion/controlBultos";

/** "bulto" / "bultos". */
export const bultosTexto = (n: number) => (n === 1 ? "bulto" : "bultos");

export function ListaBultos({
  bultos,
  conEstado = false,
  className,
}: {
  bultos: readonly BultoControl[];
  /** Muestra Listo / Pendiente. */
  conEstado?: boolean;
  className?: string;
}) {
  return (
    <ul className={cn("divide-y divide-border/60 rounded-xl border border-border/70 bg-card", className)}>
      {bultos.map((b, i) => (
        // El código puede venir repetido en la hoja.
        <li key={`${b.codigo}-${b.referencia}-${i}`} className="flex min-h-12 items-center gap-3 px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className={cn(NUM, "text-sm font-semibold break-all text-foreground")}>{b.codigo}</p>
            <p className="text-xs text-muted-foreground">
              {ETIQUETA_TIPO_BULTO[b.tipo]} <span className={NUM}>{b.referencia}</span>
            </p>
          </div>
          {conEstado &&
            (b.escaneado ? (
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                Listo
              </span>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                <CircleDashed aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                Pendiente
              </span>
            ))}
        </li>
      ))}
    </ul>
  );
}
