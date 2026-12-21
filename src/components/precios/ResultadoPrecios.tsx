"use client";

import { CircleCheck, CircleX, ClipboardCheck, Loader2, Package, Plus, RotateCw } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO } from "@/components/admin/primitivas";
import { KpiCard } from "@/components/kpis/KpiCard";
import { Encabezado, NUM, PILL, TARJETA } from "@/components/precios/comunes";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { TransferirPreciosResponse } from "@/schemas/precios/precios";

export function ResultadoPrecios({
  resultado,
  reintentando,
  onNuevaCarga,
  onReintentarFallidas,
}: {
  resultado: TransferirPreciosResponse;
  reintentando: boolean;
  onNuevaCarga: () => void;
  onReintentarFallidas: () => void;
}) {
  const { pa, resultados, transferidas, fallidas, unidades, registrado } = resultado;

  return (
    <section className={cn(TARJETA, "border-t-amber-500")} aria-labelledby="precios-resultado">
      <Encabezado
        id="precios-resultado"
        icono={ClipboardCheck}
        paso={4}
        titulo="Resultado"
        descripcion={
          <>
            Transferencias a <span className={cn(NUM, "font-semibold text-amber-700 dark:text-amber-300")}>{pa}</span>.
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          title="Transferidas"
          value={fmtEntero.format(transferidas)}
          unit="SKU"
          status="optimal"
          icon={CircleCheck}
        />
        <KpiCard
          title="Fallidas"
          value={fmtEntero.format(fallidas)}
          unit="SKU"
          status={fallidas > 0 ? "critical" : "neutral"}
          icon={CircleX}
        />
        <KpiCard title="Unidades movidas" value={fmtEntero.format(unidades)} unit="u." status="neutral" icon={Package} />
      </div>

      {!registrado && (
        <Aviso tono="amber" role="status">
          Las transferencias se hicieron en el WMS pero no se pudieron registrar en el tablero.
        </Aviso>
      )}

      <div className="max-h-[28rem] overflow-auto rounded-lg border border-border/70">
        <table className="w-full min-w-[40rem] border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-card">
            <tr className="border-b border-border/70 text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              <th scope="col" className="px-3 py-2.5">SKU</th>
              <th scope="col" className="px-3 py-2.5">PT</th>
              <th scope="col" className="px-3 py-2.5 text-right">Cantidad</th>
              <th scope="col" className="px-3 py-2.5">Resultado</th>
              <th scope="col" className="px-3 py-2.5">Mensaje</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {resultados.map((r) => (
              <tr key={r.sku} className={cn("transition-colors duration-150 ease-out hover:bg-muted/40", !r.ok && "bg-rose-500/[0.03]")}>
                <td className={cn(NUM, "px-3 py-2 font-semibold whitespace-nowrap text-foreground")}>{r.sku}</td>
                <td className={cn(NUM, "px-3 py-2 whitespace-nowrap text-blue-700 dark:text-blue-300")}>{r.pt}</td>
                <td className={cn(NUM, "px-3 py-2 text-right text-foreground")}>{fmtEntero.format(r.cantidad)}</td>
                <td className="px-3 py-2">
                  {r.ok ? (
                    <span className={cn(PILL, "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300")}>
                      <CircleCheck aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Transferido
                    </span>
                  ) : (
                    <span className={cn(PILL, "bg-rose-500/15 text-rose-700 dark:text-rose-300")}>
                      <CircleX aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Falló
                    </span>
                  )}
                </td>
                <td
                  className={cn(
                    "max-w-[22rem] px-3 py-2 text-xs break-words",
                    r.ok ? "text-muted-foreground" : "text-rose-700 dark:text-rose-300"
                  )}
                >
                  {r.mensaje ?? "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-4">
        {fallidas > 0 && (
          <button
            type="button"
            onClick={onReintentarFallidas}
            disabled={reintentando}
            aria-busy={reintentando}
            className={BOTON_SECUNDARIO}
          >
            {reintentando ? (
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <RotateCw aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            Reintentar fallidas
          </button>
        )}
        <button type="button" onClick={onNuevaCarga} disabled={reintentando} className={BOTON_PRIMARIO}>
          <Plus aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          Nueva carga
        </button>
      </div>
    </section>
  );
}
