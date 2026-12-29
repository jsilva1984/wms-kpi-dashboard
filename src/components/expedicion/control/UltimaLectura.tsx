import { AlertTriangle, CheckCircle2, OctagonX, type LucideIcon } from "lucide-react";

import { NUM } from "@/components/expedicion/comunes";
import type { ResultadoLectura } from "@/lib/expedicion/control";
import { cn } from "@/lib/utils";

export interface Ultima {
  resultado: ResultadoLectura;
  codigo: string;
  /** Cambia en cada lectura, así el lector de pantalla repite un mensaje igual al anterior. */
  n: number;
}

const TONOS: Record<ResultadoLectura, { caja: string; icono: LucideIcon; antes: string; despues: string }> = {
  nuevo: { caja: "bg-emerald-700 text-white", icono: CheckCircle2, antes: "Bien: ", despues: "" },
  repetido: { caja: "bg-amber-400 text-amber-950", icono: AlertTriangle, antes: "Ya estaba escaneado: ", despues: "" },
  ajeno: { caja: "bg-rose-600 text-white", icono: OctagonX, antes: "No cargar: ", despues: " no es de esta hoja" },
};

export function UltimaLectura({ ultima }: { ultima: Ultima | null }) {
  const tono = ultima && TONOS[ultima.resultado];
  const Icono = tono?.icono;
  return (
    <div
      aria-live="assertive"
      aria-atomic="true"
      className={cn(
        "flex min-h-20 items-center rounded-xl px-4 py-3",
        tono?.caja ?? "border border-dashed border-teal-500/40 bg-teal-500/5 text-muted-foreground"
      )}
    >
      {ultima && tono && Icono ? (
        <div key={ultima.n} className="flex min-w-0 items-center gap-3">
          <Icono aria-hidden className="h-8 w-8 shrink-0" strokeWidth={1.75} />
          <p className="min-w-0 text-lg leading-snug font-bold">
            {tono.antes}
            <span className={cn(NUM, "block break-all")}>{ultima.codigo}</span>
            {tono.despues}
          </p>
        </div>
      ) : (
        <p className="text-base font-medium">Escaneá cada bulto antes de cargarlo.</p>
      )}
    </div>
  );
}
