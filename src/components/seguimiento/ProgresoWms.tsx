"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { NUM } from "@/components/seguimiento/comunes";
import { cn } from "@/lib/utils";

/**
 * Progreso indeterminado para las consultas al WMS (~10–20 s): barra pulsante + segundos transcurridos.
 * Montarlo solo mientras la operación está en curso.
 */
export function ProgresoWms({ texto, className }: { texto: string; className?: string }) {
  const [segundos, setSegundos] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <div role="status" aria-live="polite" className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-blue-700 dark:text-blue-300">
        <span className="inline-flex items-center gap-1.5">
          <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
          {texto}
        </span>
        <span className={cn(NUM, "text-muted-foreground")}>
          {segundos} s <span className="font-sans">(suele tardar 10–20 s)</span>
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-blue-500/10">
        <div className="h-full w-full animate-pulse rounded-full bg-linear-to-r from-blue-500 via-violet-500 to-blue-500" />
      </div>
    </div>
  );
}
