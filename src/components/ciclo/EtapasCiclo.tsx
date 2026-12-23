"use client";

import { ChevronRight } from "lucide-react";
import { ESTILO_ETAPA, ETAPAS_TARJETA, type ResumenEtapas } from "@/components/ciclo/etapas";
import { entero, NUM } from "@/components/noecom/util";
import { cn } from "@/lib/utils";
import type { EtapaCiclo } from "@/schemas/ciclo/ciclo";

/** Tarjetas de etapa conectadas: cada una filtra la tabla (volver a tocarla quita el filtro). */
export function EtapasCiclo({
  resumen,
  etapa,
  onEtapa,
}: {
  resumen: ResumenEtapas;
  etapa: EtapaCiclo | null;
  onEtapa: (e: EtapaCiclo | null) => void;
}) {
  const alternar = (e: EtapaCiclo) => onEtapa(etapa === e ? null : e);
  const sinGuia = resumen.cerrado_sin_guia.pedidos;
  const sinGuiaActiva = etapa === "cerrado_sin_guia";

  return (
    <section aria-label="Pedidos por etapa" className="flex flex-col gap-3">
      <ol className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
        {ETAPAS_TARJETA.map((e, i) => {
          const s = ESTILO_ETAPA[e];
          const Icono = s.icono;
          const activa = etapa === e;
          return (
            <li key={e} className="relative">
              <button
                type="button"
                aria-pressed={activa}
                title={s.ayuda}
                onClick={() => alternar(e)}
                className={cn(
                  "flex h-full w-full flex-col gap-2 rounded-xl border border-t-2 p-3 text-left shadow-xs transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 sm:p-4",
                  activa ? s.activa : "border-border/70 bg-card",
                  s.bordeSuperior
                )}
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="text-sm font-medium text-muted-foreground">
                    <span className={cn(NUM, "mr-1 text-xs")}>{i + 1}.</span>
                    {s.etiqueta}
                  </span>
                  <span className={cn("shrink-0 rounded-lg p-1.5", s.iconoFondo)}>
                    <Icono aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                  </span>
                </span>
                <span className={cn(NUM, "text-2xl font-bold text-foreground")}>
                  {entero(resumen[e].pedidos)}
                  <span className="sr-only"> pedidos</span>
                </span>
                <span className="text-xs text-muted-foreground">
                  <span className={cn(NUM, "font-semibold")}>{entero(resumen[e].unidades)}</span> u. pedidas
                </span>
              </button>
              {i < ETAPAS_TARJETA.length - 1 && (
                <span
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 -right-[18px] z-10 hidden h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-violet-500/40 bg-card text-violet-500 xl:flex"
                >
                  <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {(sinGuia > 0 || sinGuiaActiva) && (
        <button
          type="button"
          aria-pressed={sinGuiaActiva}
          title={ESTILO_ETAPA.cerrado_sin_guia.ayuda}
          onClick={() => alternar("cerrado_sin_guia")}
          className={cn(
            "self-start rounded-lg border px-3 py-1.5 text-sm font-medium text-rose-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 dark:text-rose-300",
            sinGuiaActiva ? ESTILO_ETAPA.cerrado_sin_guia.activa : "border-rose-500/30 bg-rose-500/5"
          )}
        >
          <span className={cn(NUM, "font-semibold")}>{entero(sinGuia)}</span>{" "}
          {sinGuia === 1 ? "terminado" : "terminados"} en el WMS sin guía
        </button>
      )}
    </section>
  );
}
