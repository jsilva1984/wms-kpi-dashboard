"use client";

import { useId, useState } from "react";
import { ArrowRight, ChevronDown, History, Loader2 } from "lucide-react";
import { ErrorCarga } from "@/components/noecom/Estados";
import { NUM, PILL, TARJETA, fmtDiaHora } from "@/components/precios/comunes";
import { useHistorialPrecios } from "@/hooks/queries/usePrecios";
import { fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";

/** "Últimas transferencias": plegada por defecto; la consulta corre recién al desplegar. */
export function HistorialPrecios() {
  const [abierto, setAbierto] = useState(false);
  const idCuerpo = useId();

  return (
    <section className={cn(TARJETA, "border-t-violet-500")}>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
        aria-controls={idCuerpo}
        className="-m-1 flex items-center justify-between gap-3 rounded-lg p-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-400">
            <History aria-hidden className="h-4.5 w-4.5" strokeWidth={1.75} />
          </span>
          <span className="text-base font-semibold tracking-tight text-foreground">Últimas transferencias</span>
        </span>
        <ChevronDown
          aria-hidden
          className={cn("h-5 w-5 text-muted-foreground transition-transform duration-150 ease-out", abierto && "rotate-180")}
          strokeWidth={1.75}
        />
      </button>
      {abierto && (
        <div id={idCuerpo}>
          <TablaHistorial />
        </div>
      )}
    </section>
  );
}

function TablaHistorial() {
  const query = useHistorialPrecios();

  if (query.isPending) {
    return (
      <div role="status" className="inline-flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 aria-hidden className="h-4 w-4 animate-spin text-violet-600 dark:text-violet-400" strokeWidth={1.75} />
        Cargando historial…
      </div>
    );
  }
  if (query.isError) {
    return <ErrorCarga error={query.error} onReintentar={() => void query.refetch()} reintentando={query.isFetching} />;
  }

  const { transferencias } = query.data;
  if (transferencias.length === 0) {
    return <p className="text-sm text-muted-foreground">Todavía no hay transferencias.</p>;
  }

  return (
    <div className="max-h-[28rem] overflow-auto rounded-lg border border-border/70">
      <table className="w-full min-w-[48rem] border-collapse text-sm">
        <thead className="sticky top-0 z-10 bg-card">
          <tr className="border-b border-border/70 text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            <th scope="col" className="px-3 py-2.5">Fecha</th>
            <th scope="col" className="px-3 py-2.5">SKU</th>
            <th scope="col" className="px-3 py-2.5">PT → PA</th>
            <th scope="col" className="px-3 py-2.5 text-right">Cantidad</th>
            <th scope="col" className="px-3 py-2.5">Resultado</th>
            <th scope="col" className="px-3 py-2.5">Usuario</th>
            <th scope="col" className="px-3 py-2.5">Mensaje</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {transferencias.map((t) => (
            <tr key={t.id} className="transition-colors duration-150 ease-out hover:bg-muted/40">
              <td className={cn(NUM, "px-3 py-2 whitespace-nowrap text-muted-foreground")}>
                {fmtDiaHora.format(new Date(t.creadoEn))}
              </td>
              <td className={cn(NUM, "px-3 py-2 font-semibold whitespace-nowrap text-foreground")}>{t.sku}</td>
              <td className={cn(NUM, "px-3 py-2 whitespace-nowrap")}>
                <span className="text-blue-700 dark:text-blue-300">{t.pt}</span>
                <ArrowRight aria-label="a" className="mx-1 inline h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.75} />
                <span className="text-amber-700 dark:text-amber-300">{t.pa}</span>
              </td>
              <td className={cn(NUM, "px-3 py-2 text-right text-foreground")}>{fmtEntero.format(t.cantidad)}</td>
              <td className="px-3 py-2">
                <span
                  className={cn(
                    PILL,
                    t.ok
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                  )}
                >
                  {t.ok ? "OK" : "Falló"}
                </span>
              </td>
              <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{t.creadoPor ?? "—"}</td>
              <td
                className={cn(
                  "max-w-[20rem] px-3 py-2 text-xs break-words",
                  t.ok ? "text-muted-foreground" : "text-rose-700 dark:text-rose-300"
                )}
              >
                {t.mensaje ?? "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
