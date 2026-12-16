"use client";

import { useId, useState } from "react";
import { ChevronDown, FileDown, History, PackageCheck } from "lucide-react";
import { Aviso } from "@/components/admin/primitivas";
import {
  CHIP_BLUE,
  entero,
  ESTILO_ESTADO_PLAN,
  fechaHora,
  localDelPlan,
  NUM,
  PILL,
} from "@/components/predespacho/comunes";
import { cn } from "@/lib/utils";
import { PREDESPACHO_API, type Plan } from "@/schemas/predespacho/predespacho";

function FilaEjecutado({ plan }: { plan: Plan }) {
  const [abierto, setAbierto] = useState(false);
  const idDetalle = useId();
  const estilo = ESTILO_ESTADO_PLAN[plan.estado];
  const conRemito = plan.resultados.filter((r) => r.remito !== null).length;
  const total = plan.resultados.length || plan.contenedores.length;
  const completo = total > 0 && conRemito === total;
  const despacho = plan.origen === "despacho";
  const local = localDelPlan(plan);
  // despacho: el local de cada contenedor sale de la validación guardada en el plan.
  const localDe = new Map(plan.contenedores.map((c) => [c.contenedor, c.clienteActual]));

  return (
    <li className={cn("rounded-xl border border-border/70 border-l-4 bg-card", estilo.borde)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
        <button
          type="button"
          onClick={() => setAbierto((v) => !v)}
          aria-expanded={abierto}
          aria-controls={idDetalle}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronDown
            aria-hidden
            strokeWidth={1.75}
            className={cn(
              "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out",
              abierto && "rotate-180"
            )}
          />
          <span className={cn(PILL, estilo.clase)}>{estilo.texto}</span>
          <span className="font-semibold text-foreground">{plan.nombre}</span>
          <span className="inline-flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
            <span className={cn(PILL, CHIP_BLUE, NUM)}>{local.codigo}</span>
            <span className="truncate">{local.nombre}</span>
          </span>
          <span className="text-sm text-muted-foreground">
            {plan.ejecutadoEn && <span className={cn(NUM, "text-foreground")}>{fechaHora(plan.ejecutadoEn)}</span>}
            {plan.ejecutadoPor && <> · {plan.ejecutadoPor}</>}
          </span>
          <span
            className={cn(
              "text-sm font-medium",
              completo ? "text-emerald-700 dark:text-emerald-300" : "text-amber-700 dark:text-amber-300"
            )}
          >
            <span className={NUM}>{entero(conRemito)}</span> de <span className={NUM}>{entero(total)}</span> con
            remito
          </span>
        </button>
        {plan.tienePdf && (
          <a
            href={`${PREDESPACHO_API.pdf}?${new URLSearchParams({ plan: plan.id }).toString()}`}
            download
            aria-label={`Descargar el PDF de remitos del plan ${plan.nombre}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/5 px-2.5 text-xs font-semibold text-rose-700 transition-colors duration-150 ease-out hover:border-rose-500 hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:text-rose-300"
          >
            <FileDown aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            PDF
          </a>
        )}
      </div>

      <div id={idDetalle} hidden={!abierto} className="border-t border-border/60 px-3 py-3">
        {abierto && (
          <div className="flex flex-col gap-3">
            {plan.mensaje && (
              <Aviso tono={plan.estado === "ERROR" ? "rose" : "amber"} role="status">
                {plan.mensaje}
              </Aviso>
            )}
            {plan.resultados.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin resultados por contenedor.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-sm">
                  <caption className="sr-only">Resultado por contenedor del plan {plan.nombre}</caption>
                  <thead className="bg-muted text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    <tr>
                      <th scope="col" className="px-3 py-2">
                        Contenedor
                      </th>
                      <th scope="col" className="px-3 py-2">
                        {despacho ? "Local en el WMS" : "Reasignación"}
                      </th>
                      <th scope="col" className="px-3 py-2">
                        Remito
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.resultados.map((r) => (
                      <tr key={r.contenedor} className="border-t border-border/60">
                        <td className={cn(NUM, "px-3 py-2 font-semibold text-foreground")}>{r.contenedor}</td>
                        <td className="px-3 py-2 text-muted-foreground">
                          {despacho ? (
                            (localDe.get(r.contenedor) ?? "—")
                          ) : r.reasignadoDesde ? (
                            <span className="text-violet-700 dark:text-violet-300">
                              reasignado desde {r.reasignadoDesde}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {r.remito ? (
                            <span className={cn(NUM, "font-semibold text-emerald-700 dark:text-emerald-300")}>
                              {r.remito}
                            </span>
                          ) : (
                            <span className="font-medium text-rose-600 dark:text-rose-400">
                              {r.error ?? "Sin remito"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

/** Planes ejecutados de los últimos 30 días con su detalle por contenedor y el PDF de remitos. */
export function PlanesEjecutados({ ejecutados }: { ejecutados: readonly Plan[] }) {
  const idTitulo = useId();
  return (
    <section
      aria-labelledby={idTitulo}
      className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5 shadow-xs"
    >
      <div className="flex items-center gap-3">
        <div className="rounded-lg bg-violet-500/10 p-2 text-violet-600 dark:text-violet-400">
          <History aria-hidden className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <h2 id={idTitulo} className="text-base font-semibold tracking-tight text-foreground">
          Ejecutados <span className="font-normal text-muted-foreground">(últimos 30 días)</span>
        </h2>
      </div>
      {ejecutados.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center">
          <div className="rounded-xl bg-violet-500/10 p-3 text-violet-600 dark:text-violet-400">
            <PackageCheck aria-hidden className="h-6 w-6" strokeWidth={1.75} />
          </div>
          <p className="text-sm text-muted-foreground">No se ejecutaron planes en los últimos 30 días.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {ejecutados.map((p) => (
            <FilaEjecutado key={p.id} plan={p} />
          ))}
        </ul>
      )}
    </section>
  );
}
