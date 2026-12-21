"use client";

import { CalendarClock } from "lucide-react";
import { useTemporalActivo } from "@/hooks/queries/useTemporales";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";

const NUM_CLASS = "font-mono tabular-nums tracking-tight";

/** "2026-12-24" → "24/12". */
function diaMes(fecha: string): string {
  const [, m, d] = fecha.split("-");
  return `${d}/${m}`;
}

/**
 * Aviso de cronograma temporal vigente (No Ecom y Planificar pedidos). Si no hay ninguno, o si la consulta
 * falla / todavía carga, no muestra nada.
 */
export function BannerTemporal({ className }: { className?: string }) {
  const { data } = useTemporalActivo();
  const activo = data?.activo ?? null;
  if (!activo) return null;

  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-sm font-medium text-amber-800 dark:text-amber-300",
        className
      )}
    >
      <CalendarClock aria-hidden className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
      <p className="min-w-0">
        Cronograma temporal activo: <strong className="font-semibold">«{activo.nombre}»</strong>
        {activo.hasta && (
          <>
            {" "}(hasta <span className={NUM_CLASS}>{diaMes(activo.hasta)}</span>)
          </>
        )}
        .{" "}
        <span className={cn(NUM_CLASS, "font-semibold")}>{fmtEntero.format(activo.cambios)}</span>{" "}
        {activo.cambios === 1 ? "cliente con grupo cambiado." : "clientes con grupo cambiado."}
      </p>
    </div>
  );
}
