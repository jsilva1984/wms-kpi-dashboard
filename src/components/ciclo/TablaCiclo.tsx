"use client";

import { diaMes } from "@/components/avance/fechas";
import { ESTILO_ETAPA } from "@/components/ciclo/etapas";
import { FILA_CLASS, TABLA_CLASS, Th } from "@/components/noecom/TablaMetricas";
import { entero, etiquetaGrupoCliente, NUM } from "@/components/noecom/util";
import { textoHoras } from "@/lib/ciclo/reglas";
import { fmtFechaHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { EtapaCiclo, PedidoCiclo } from "@/schemas/ciclo/ciclo";
import { ETIQUETA_MERCADERIA } from "@/schemas/noecom/noecom";

export function BadgeEtapa({ etapa, parcial }: { etapa: EtapaCiclo; parcial: boolean }) {
  const s = ESTILO_ETAPA[etapa];
  const Icono = s.icono;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span
        title={s.ayuda}
        className={cn(
          "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
          s.badge
        )}
      >
        <Icono aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
        {s.etiqueta}
      </span>
      {parcial && (
        <span
          title="Una parte ya salió en una guía"
          className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
        >
          Parcial
        </span>
      )}
    </span>
  );
}

/* ---------------- Avance ---------------- */

type Nivel = "vacio" | "parcial" | "completo";

const TEXTO_NIVEL: Record<Nivel, string> = {
  vacio: "sin empezar",
  parcial: "parcial",
  completo: "completo",
};

/** El relleno a la mitad distingue "parcial" sin depender solo del color. */
const RELLENO: Record<Nivel, string> = {
  vacio: "w-0",
  parcial: "w-1/2 bg-amber-500",
  completo: "w-full bg-emerald-500",
};

/** Cada tramo se compara con la cantidad del paso anterior. */
function tramosDe(p: PedidoCiclo): { nombre: string; valor: number; base: number; nivel: Nivel }[] {
  const conRemito = p.enPreDespacho + p.enGuia;
  const tramo = (nombre: string, valor: number, base: number) => {
    const nivel: Nivel = valor <= 0 ? "vacio" : valor >= base ? "completo" : "parcial";
    return { nombre, valor, base, nivel };
  };
  return [
    tramo("Planificado", p.planificadas, p.unidades),
    tramo("Pickeado", p.pickeadas, p.planificadas),
    tramo("Separado", p.separadas, p.pickeadas),
    tramo("Pre despacho o guía", conRemito, p.separadas),
    tramo("En guía", p.enGuia, conRemito),
  ];
}

function Avance({ pedido }: { pedido: PedidoCiclo }) {
  const tramos = tramosDe(pedido);
  const texto = tramos
    .map((t) => `${t.nombre}: ${TEXTO_NIVEL[t.nivel]} (${entero(t.valor)} de ${entero(t.base)})`)
    .join(" · ");
  return (
    <span role="img" aria-label={texto} title={texto} className="flex w-32 gap-1">
      {tramos.map((t) => (
        <span key={t.nombre} className="h-2 flex-1 overflow-hidden rounded-full bg-muted-foreground/20">
          <span className={cn("block h-full rounded-full", RELLENO[t.nivel])} />
        </span>
      ))}
    </span>
  );
}

/* ---------------- Demora ---------------- */

/** Días hábiles después del previsto: rosa si sigue sin despachar, ámbar si ya salió tarde. */
export function Demora({ pedido: p }: { pedido: Pick<PedidoCiclo, "etapa" | "diasDemora" | "demorado"> }) {
  const dias = p.diasDemora;
  if (dias === null || (dias === 0 && p.etapa !== "despachado")) {
    return <span className="text-muted-foreground">—</span>;
  }
  if (dias === 0) return <span className="text-emerald-700 dark:text-emerald-300">A tiempo</span>;
  return (
    <span
      title={p.demorado ? undefined : `Salió ${entero(dias)} ${dias === 1 ? "día hábil" : "días hábiles"} tarde`}
      className={cn(
        NUM,
        // relative: contiene al texto sr-only (absolute), que si no ensancha la página en celular.
        "relative whitespace-nowrap",
        p.demorado ? "font-semibold text-rose-600 dark:text-rose-400" : "text-amber-700 dark:text-amber-300"
      )}
    >
      {entero(dias)} {dias === 1 ? "día" : "días"}
      {p.demorado && <span className="sr-only"> (demorado)</span>}
    </span>
  );
}

/* ---------------- Tabla ---------------- */

/** Filas ya filtradas, ordenadas y paginadas. */
export function TablaCiclo({
  filas,
  atenuada,
  onAbrir,
}: {
  filas: readonly PedidoCiclo[];
  /** Mientras se recalcula la búsqueda o llega otro período. */
  atenuada: boolean;
  onAbrir: (tracking: string) => void;
}) {
  return (
    <table
      aria-busy={atenuada}
      className={cn(
        TABLA_CLASS,
        "min-w-[1360px] transition-opacity duration-150 ease-out",
        atenuada && "opacity-70"
      )}
    >
      <thead>
        <tr>
          <Th>Pedido · tienda</Th>
          <Th>Grupo</Th>
          <Th>Tipo</Th>
          <Th>Mercadería</Th>
          <Th>Etapa</Th>
          <Th>Avance</Th>
          <Th numerico>Unidades</Th>
          <Th>Ingreso</Th>
          <Th>Previsto</Th>
          <Th numerico>Tiempo</Th>
          <Th numerico>Demora</Th>
        </tr>
      </thead>
      <tbody>
        {filas.map((p) => (
          <tr key={p.tracking} onClick={() => onAbrir(p.tracking)} className={cn(FILA_CLASS, "cursor-pointer")}>
            <th scope="row" className="max-w-72 px-3 py-2 text-left font-normal">
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`Ver el ciclo del pedido ${p.pedido}, ${p.tienda}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onAbrir(p.tracking);
                }}
                className={cn(
                  NUM,
                  "rounded-md font-semibold text-blue-600 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-blue-400"
                )}
              >
                {p.pedido}
              </button>
              <span className="block truncate text-foreground" title={p.tienda}>
                {p.tienda}
              </span>
              <span className="block truncate text-xs text-muted-foreground" title={p.cliente}>
                {p.cliente}
              </span>
            </th>
            <td className="px-3 py-2 text-muted-foreground">{etiquetaGrupoCliente(p.grupoCliente)}</td>
            <td className="px-3 py-2">
              <span
                className={cn(
                  "rounded-md px-2 py-0.5 text-xs font-semibold",
                  p.tipo === "REP"
                    ? "bg-blue-500/10 text-blue-700 dark:text-blue-300"
                    : "bg-violet-500/10 text-violet-700 dark:text-violet-300"
                )}
              >
                {p.tipo}
              </span>
            </td>
            <td className="px-3 py-2">
              {p.mercaderia === null ? (
                <span className="text-muted-foreground" title="Todavía no se leyó del WMS">
                  —
                </span>
              ) : (
                <span
                  className={cn(
                    "rounded-md px-2 py-0.5 text-xs font-semibold",
                    p.mercaderia === "producto"
                      ? "bg-blue-500/10 text-blue-700 dark:text-blue-300"
                      : "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  )}
                >
                  {ETIQUETA_MERCADERIA[p.mercaderia]}
                </span>
              )}
            </td>
            <td className="px-3 py-2">
              <BadgeEtapa etapa={p.etapa} parcial={p.parcial} />
            </td>
            <td className="px-3 py-2">
              <Avance pedido={p} />
            </td>
            <td
              className={cn(NUM, "px-3 py-2 text-right whitespace-nowrap")}
              title={`${entero(p.separadas)} separadas de ${entero(p.unidades)} pedidas`}
            >
              <span className="font-semibold text-foreground">{entero(p.separadas)}</span>
              <span className="text-muted-foreground"> / {entero(p.unidades)}</span>
            </td>
            <td className={cn(NUM, "px-3 py-2 whitespace-nowrap text-muted-foreground")}>
              {fmtFechaHora.format(new Date(p.ingresoEn))}
            </td>
            <td className={cn(NUM, "px-3 py-2 whitespace-nowrap text-muted-foreground")}>{diaMes(p.previsto)}</td>
            <td
              className={cn(NUM, "px-3 py-2 text-right whitespace-nowrap text-foreground")}
              title="En días hábiles"
            >
              {textoHoras(p.horas)}
            </td>
            <td className="px-3 py-2 text-right whitespace-nowrap">
              <Demora pedido={p} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
