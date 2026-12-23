"use client";

import { Fragment } from "react";
import { ChevronRight } from "lucide-react";
import { diaMes } from "@/components/avance/fechas";
import { ESTILO_ETAPA } from "@/components/ciclo/etapas";
import { FILA_CLASS, TABLA_CLASS, Th } from "@/components/noecom/TablaMetricas";
import { entero, etiquetaGrupoCliente, NUM } from "@/components/noecom/util";
import type { LocalCiclo } from "@/lib/ciclo/agrupar";
import { textoHoras } from "@/lib/ciclo/reglas";
import { cn } from "@/lib/utils";
import type { EtapaCiclo, PedidoCiclo } from "@/schemas/ciclo/ciclo";
import { ETIQUETA_MERCADERIA } from "@/schemas/noecom/noecom";

/** HH:mm de 24 horas (`fmtHora` no fija el ciclo y puede salir "p. m."). */
const fmtHora24 = new Intl.DateTimeFormat("es-AR", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Argentina/Buenos_Aires",
});

/** Unidades por paso: las tienen el pedido y el local (sumadas). */
type Unidades = Pick<
  PedidoCiclo,
  "unidades" | "planificadas" | "pickeadas" | "separadas" | "enPreDespacho" | "enGuia"
>;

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
function tramosDe(p: Unidades): { nombre: string; valor: number; base: number; nivel: Nivel }[] {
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

function Avance({ unidades }: { unidades: Unidades }) {
  const tramos = tramosDe(unidades);
  const texto = tramos
    .map((t) => `${t.nombre}: ${TEXTO_NIVEL[t.nivel]} (${entero(t.valor)} de ${entero(t.base)})`)
    .join(" · ");
  return (
    <span role="img" aria-label={texto} title={texto} className="flex w-24 gap-1">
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

function CeldaEnGuia({ unidades: u }: { unidades: Unidades }) {
  return (
    <td
      className={cn(NUM, "px-3 py-2 text-right whitespace-nowrap")}
      title={`${entero(u.enGuia)} en guía de ${entero(u.separadas)} separadas · ${entero(u.unidades)} pedidas`}
    >
      <span className="font-semibold text-foreground">{entero(u.enGuia)}</span>
      <span className="text-muted-foreground"> / {entero(u.separadas)}</span>
    </td>
  );
}

/** Cabecera: un local y un día de ingreso. Un clic en cualquier parte la despliega. */
function FilaLocal({ local: l, abierto, onAlternar }: { local: LocalCiclo; abierto: boolean; onAlternar: () => void }) {
  const total = l.pedidos.length;
  const grupos = l.grupos.map(etiquetaGrupoCliente).join(" · ");
  return (
    <tr onClick={onAlternar} className={cn(FILA_CLASS, "cursor-pointer")}>
      <th scope="row" className="max-w-64 px-3 py-2 text-left font-normal">
        <span className="flex items-center gap-2">
          <button
            type="button"
            aria-expanded={abierto}
            aria-label={`Ver los pedidos de ${l.tienda} del ${diaMes(l.fecha)}`}
            onClick={(e) => {
              e.stopPropagation();
              onAlternar();
            }}
            className="inline-flex min-w-0 items-center gap-1.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
          >
            <ChevronRight
              aria-hidden
              strokeWidth={1.75}
              className={cn(
                "h-4 w-4 shrink-0 text-blue-500 transition-transform duration-150 ease-out",
                abierto && "rotate-90"
              )}
            />
            <span className={cn(NUM, "truncate font-bold text-foreground")} title={l.tienda}>
              {l.tienda}
            </span>
          </button>
          <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
            {l.marca}
          </span>
        </span>
        <span className="block truncate pl-[22px] text-xs text-muted-foreground" title={l.cliente}>
          {l.cliente}
        </span>
        <span className="block truncate pl-[22px] text-xs text-muted-foreground" title={grupos}>
          {grupos}
        </span>
      </th>
      <td className={cn(NUM, "px-3 py-2 whitespace-nowrap text-foreground")}>{diaMes(l.fecha)}</td>
      <td className={cn(NUM, "px-3 py-2 whitespace-nowrap text-muted-foreground")}>{diaMes(l.previsto)}</td>
      <td className="px-3 py-2 text-right whitespace-nowrap">
        <Demora pedido={l} />
      </td>
      <td className={cn(NUM, "px-3 py-2 text-right font-semibold text-foreground")}>{entero(total)}</td>
      <td className="px-3 py-2">
        <BadgeEtapa etapa={l.etapa} parcial={l.parcial} />
        <span className="mt-0.5 block text-xs whitespace-nowrap text-muted-foreground">
          <span className={NUM}>{entero(l.enEtapa)}</span> de <span className={NUM}>{entero(total)}</span>{" "}
          {total === 1 ? "pedido" : "pedidos"}
        </span>
      </td>
      <td className="px-3 py-2">
        <Avance unidades={l} />
      </td>
      <CeldaEnGuia unidades={l} />
      <td className="px-3 py-2" />
    </tr>
  );
}

/** Un pedido del local desplegado. Un clic abre su línea de tiempo. */
function FilaPedido({ pedido: p, onAbrir }: { pedido: PedidoCiclo; onAbrir: (tracking: string) => void }) {
  return (
    <tr onClick={() => onAbrir(p.tracking)} className={cn(FILA_CLASS, "cursor-pointer bg-muted/40")}>
      <th scope="row" className="max-w-64 py-2 pr-3 pl-[34px] text-left font-normal">
        <span className="flex flex-wrap items-center gap-1.5">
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
          {p.mercaderia !== null && (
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
        </span>
        {p.nombre !== null && (
          <span className="block truncate text-xs text-muted-foreground" title={p.nombre}>
            {p.nombre}
          </span>
        )}
      </th>
      <td className={cn(NUM, "px-3 py-2 whitespace-nowrap text-muted-foreground")}>
        {fmtHora24.format(new Date(p.ingresoEn))}
      </td>
      <td className={cn(NUM, "px-3 py-2 whitespace-nowrap text-muted-foreground")}>{diaMes(p.previsto)}</td>
      <td className="px-3 py-2 text-right whitespace-nowrap">
        <Demora pedido={p} />
      </td>
      <td className="px-3 py-2" />
      <td className="px-3 py-2">
        <BadgeEtapa etapa={p.etapa} parcial={p.parcial} />
      </td>
      <td className="px-3 py-2">
        <Avance unidades={p} />
      </td>
      <CeldaEnGuia unidades={p} />
      <td className={cn(NUM, "px-3 py-2 text-right whitespace-nowrap text-foreground")} title="En días hábiles">
        {p.horas === null ? null : textoHoras(p.horas)}
      </td>
    </tr>
  );
}

/** Locales ya filtrados, ordenados y paginados. */
export function TablaCiclo({
  locales,
  abiertos,
  onAlternar,
  atenuada,
  onAbrir,
}: {
  locales: readonly LocalCiclo[];
  /** Claves de los locales desplegados. */
  abiertos: ReadonlySet<string>;
  onAlternar: (clave: string) => void;
  /** Mientras se recalcula la búsqueda o llega otro período. */
  atenuada: boolean;
  onAbrir: (tracking: string) => void;
}) {
  return (
    <table
      aria-busy={atenuada}
      className={cn(
        TABLA_CLASS,
        "min-w-[1000px] transition-opacity duration-150 ease-out",
        atenuada && "opacity-70"
      )}
    >
      <thead>
        <tr>
          <Th>Local</Th>
          <Th>Ingreso</Th>
          <Th>Previsto</Th>
          <Th numerico>Demora</Th>
          <Th numerico>Pedidos</Th>
          <Th>Etapa</Th>
          <Th>Avance</Th>
          <Th numerico>En guía</Th>
          <Th numerico>Tiempo</Th>
        </tr>
      </thead>
      <tbody>
        {locales.map((l) => {
          const abierto = abiertos.has(l.clave);
          return (
            <Fragment key={l.clave}>
              <FilaLocal local={l} abierto={abierto} onAlternar={() => onAlternar(l.clave)} />
              {abierto && l.pedidos.map((p) => <FilaPedido key={p.tracking} pedido={p} onAbrir={onAbrir} />)}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
