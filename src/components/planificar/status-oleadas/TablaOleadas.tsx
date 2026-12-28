"use client";

import { Fragment } from "react";
import { ChevronRight } from "lucide-react";
import { diaMes } from "@/components/avance/fechas";
import { FILA_CLASS, TABLA_CLASS, Th } from "@/components/noecom/TablaMetricas";
import { entero, NUM, PILL } from "@/components/planificar/comunes";
import { ESTILO_ESTADO_OLEADA } from "@/components/planificar/status-oleadas/comunes";
import { porcentaje } from "@/lib/planificacion/statusOleadasReglas";
import { cn } from "@/lib/utils";
import {
  AYUDA_ESTADO_OLEADA,
  ETIQUETA_ESTADO_OLEADA,
  ETIQUETA_TIPO_OLEADA,
  PISOS_CD,
  type EstadoOleada,
  type Oleada,
  type PisoOleada,
} from "@/schemas/planificacion/statusOleadas";

function BadgeEstado({ estado }: { estado: EstadoOleada }) {
  return (
    <span title={AYUDA_ESTADO_OLEADA[estado]} className={cn(PILL, ESTILO_ESTADO_OLEADA[estado].clase)}>
      {ETIQUETA_ESTADO_OLEADA[estado]}
    </span>
  );
}

const BARRA = { picking: "bg-blue-500", separacion: "bg-violet-500" } as const;

/** %, X/Y y barra. Verde solo al 100 %. */
function CeldaAvance({
  parte,
  base,
  paso,
  sinBase,
}: {
  parte: number;
  base: number;
  paso: keyof typeof BARRA;
  /** Texto cuando no hay sobre qué calcular el %. */
  sinBase: string;
}) {
  const pct = porcentaje(parte, base);
  if (pct === null) return <td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground">{sinBase}</td>;
  return (
    <td className="px-3 py-2">
      <div className="w-40">
        <div className={cn(NUM, "flex items-baseline justify-between gap-2 whitespace-nowrap")}>
          <span className={cn("font-semibold", pct === 100 ? "text-emerald-700 dark:text-emerald-300" : "text-foreground")}>
            {pct} %
          </span>
          <span className="text-xs text-muted-foreground">
            {entero(parte)}/{entero(base)}
          </span>
        </div>
        <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted-foreground/20">
          <div className={cn("h-full rounded-full", pct === 100 ? "bg-emerald-500" : BARRA[paso])} style={{ width: `${pct}%` }} />
        </div>
      </div>
    </td>
  );
}

function CeldasUnidades({ u }: { u: Pick<PisoOleada, "requeridas" | "pickeadas" | "separadas"> }) {
  return (
    <>
      <td className={cn(NUM, "px-3 py-2 text-right font-semibold whitespace-nowrap text-foreground")}>{entero(u.requeridas)}</td>
      <CeldaAvance parte={u.pickeadas} base={u.requeridas} paso="picking" sinBase="Sin unidades" />
      <CeldaAvance parte={u.separadas} base={u.pickeadas} paso="separacion" sinBase="Sin pickear" />
    </>
  );
}

function FilaOleada({
  oleada: o,
  abierta,
  conFecha,
  onAlternar,
}: {
  oleada: Oleada;
  abierta: boolean;
  conFecha: boolean;
  onAlternar: () => void;
}) {
  return (
    <tr onClick={onAlternar} className={cn(FILA_CLASS, "cursor-pointer")}>
      <th scope="row" className="max-w-72 px-3 py-2 text-left font-normal">
        <button
          type="button"
          aria-expanded={abierta}
          aria-label={`Ver los pisos de la oleada ${o.nombre}`}
          onClick={(e) => {
            e.stopPropagation();
            onAlternar();
          }}
          className="flex max-w-full items-center gap-1.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
        >
          <ChevronRight
            aria-hidden
            strokeWidth={1.75}
            className={cn("h-4 w-4 shrink-0 text-blue-500 transition-transform duration-150 ease-out", abierta && "rotate-90")}
          />
          <span className={cn(NUM, "truncate font-bold text-foreground")} title={o.nombre}>
            {o.nombre}
          </span>
        </button>
        <span className="block pl-[22px] text-xs whitespace-nowrap text-muted-foreground">
          {ETIQUETA_TIPO_OLEADA[o.tipo]}
          {o.pedidos !== null && (
            <>
              {" · "}
              <span className={NUM}>{entero(o.pedidos)}</span> {o.pedidos === 1 ? "pedido" : "pedidos"}
            </>
          )}
          {conFecha && (
            <>
              {" · "}
              <span className={NUM}>{diaMes(o.fecha)}</span>
            </>
          )}
        </span>
      </th>
      <td className="px-3 py-2">
        <BadgeEstado estado={o.estado} />
      </td>
      <CeldasUnidades u={o} />
    </tr>
  );
}

function FilaPiso({ numero, piso }: { numero: number; piso: PisoOleada | undefined }) {
  const titulo = (
    <th scope="row" className="py-2 pr-3 pl-[34px] text-left text-sm font-semibold whitespace-nowrap text-foreground">
      Piso <span className={NUM}>{numero}</span>
    </th>
  );
  if (!piso || piso.requeridas === 0) {
    return (
      <tr className={cn(FILA_CLASS, "bg-muted/40")}>
        {titulo}
        <td colSpan={4} className="px-3 py-2 text-xs text-muted-foreground">
          Sin unidades en este piso
        </td>
      </tr>
    );
  }
  const faltan = piso.requeridas - piso.pickeadas;
  return (
    <tr className={cn(FILA_CLASS, "bg-muted/40")}>
      {titulo}
      <td className="px-3 py-2 text-xs font-medium whitespace-nowrap">
        {faltan > 0 ? (
          <span className="text-rose-700 dark:text-rose-300">
            Faltan <span className={NUM}>{entero(faltan)}</span> u.
          </span>
        ) : (
          <span className="text-emerald-700 dark:text-emerald-300">Picking completo</span>
        )}
      </td>
      <CeldasUnidades u={piso} />
    </tr>
  );
}

/** Los pisos del CD más cualquier otro que venga en los datos. */
function FilasPisos({ pisos }: { pisos: readonly PisoOleada[] }) {
  const numeros = [...new Set<number>([...PISOS_CD, ...pisos.map((p) => p.piso)])].sort((a, b) => a - b);
  return numeros.map((n) => <FilaPiso key={n} numero={n} piso={pisos.find((p) => p.piso === n)} />);
}

/** Oleadas ya filtradas y paginadas. */
export function TablaOleadas({
  oleadas,
  abiertas,
  onAlternar,
  conFecha,
  atenuada,
}: {
  oleadas: readonly Oleada[];
  /** `pickingId` de las oleadas desplegadas. */
  abiertas: ReadonlySet<number>;
  onAlternar: (pickingId: number) => void;
  /** Muestra el día de cada oleada (rango de más de un día). */
  conFecha: boolean;
  /** Mientras se recalcula la búsqueda o llega otro rango. */
  atenuada: boolean;
}) {
  return (
    <table
      aria-busy={atenuada}
      className={cn(TABLA_CLASS, "min-w-[820px] transition-opacity duration-150 ease-out", atenuada && "opacity-70")}
    >
      <thead>
        <tr>
          <Th>Oleada</Th>
          <Th>Estado</Th>
          <Th numerico>Unidades</Th>
          <Th>Picking</Th>
          <Th>Separación</Th>
        </tr>
      </thead>
      <tbody>
        {oleadas.map((o) => {
          const abierta = abiertas.has(o.pickingId);
          return (
            <Fragment key={o.pickingId}>
              <FilaOleada oleada={o} abierta={abierta} conFecha={conFecha} onAlternar={() => onAlternar(o.pickingId)} />
              {abierta && <FilasPisos pisos={o.pisos} />}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}
