"use client";

import { useId, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronsUpDown } from "lucide-react";
import { ETIQUETA, NUM } from "@/components/expedicion/comunes";
import { FILA_CLASS, TABLA_CLASS } from "@/components/noecom/TablaMetricas";
import { evolucionDe, nombrePeriodo, ordenarKpi, type ColumnaKpi, type MetricasKpi, type ResumenKpi } from "@/lib/expedicion/kpiControlGuias";
import { fmtDecimal, fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { FilaKpi } from "@/schemas/expedicion/kpiControlGuias";

const TD = "px-3 py-2.5 align-middle whitespace-nowrap";
const TD_NUM = cn(TD, NUM, "text-right");
const AMBAR = "font-semibold text-amber-700 dark:text-amber-300";

const COLUMNAS: readonly { id: ColumnaKpi; titulo: string }[] = [
  { id: "usuario", titulo: "Usuario" },
  { id: "guias", titulo: "Guías" },
  { id: "incompletas", titulo: "Incompletas" },
  { id: "enCurso", titulo: "En curso" },
  { id: "bultos", titulo: "Bultos" },
  { id: "minutos", titulo: "Tiempo (min)" },
  { id: "minutosPorGuia", titulo: "Min/guía" },
  { id: "bultosPorGuia", titulo: "Bultos/guía" },
  { id: "segundosPorBulto", titulo: "Seg/bulto" },
];

const decimal = (n: number | null) => (n === null ? "–" : fmtDecimal.format(n));

interface Orden {
  columna: ColumnaKpi;
  ascendente: boolean;
}

function ThOrden({ id, titulo, orden, onOrdenar }: { id: ColumnaKpi; titulo: string; orden: Orden; onOrdenar: (c: ColumnaKpi) => void }) {
  const activa = orden.columna === id;
  const Icono = !activa ? ChevronsUpDown : orden.ascendente ? ArrowUp : ArrowDown;
  return (
    <th
      scope="col"
      aria-sort={activa ? (orden.ascendente ? "ascending" : "descending") : undefined}
      className={cn("bg-muted/40 px-3 py-1.5 whitespace-nowrap", id === "usuario" ? "text-left" : "text-right")}
    >
      <button
        type="button"
        onClick={() => onOrdenar(id)}
        className={cn(
          ETIQUETA,
          "inline-flex h-7 cursor-pointer items-center gap-1 rounded-sm transition-colors duration-150 ease-out hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500",
          activa && "text-teal-700 dark:text-teal-300",
        )}
      >
        {titulo}
        <Icono aria-hidden strokeWidth={1.75} className={cn("h-3.5 w-3.5", !activa && "opacity-50")} />
      </button>
    </th>
  );
}

function CeldasNumericas({ m }: { m: MetricasKpi }) {
  return (
    <>
      <td className={cn(TD_NUM, "font-semibold text-foreground")}>{fmtEntero.format(m.guias)}</td>
      <td className={cn(TD_NUM, m.incompletas > 0 ? AMBAR : "text-muted-foreground")}>{fmtEntero.format(m.incompletas)}</td>
      <td className={cn(TD_NUM, m.enCurso > 0 ? "text-blue-700 dark:text-blue-300" : "text-muted-foreground")}>
        {fmtEntero.format(m.enCurso)}
      </td>
      <td className={TD_NUM}>{fmtEntero.format(m.bultos)}</td>
      <td className={TD_NUM}>{fmtEntero.format(m.minutos)}</td>
      <td className={TD_NUM}>{decimal(m.minutosPorGuia)}</td>
      <td className={TD_NUM}>{decimal(m.bultosPorGuia)}</td>
      <td className={cn(TD_NUM, "font-semibold text-violet-700 dark:text-violet-300")}>{decimal(m.segundosPorBulto)}</td>
    </>
  );
}

function Evolucion({ filas, usuario, excluirLargos }: { filas: readonly FilaKpi[]; usuario: string; excluirLargos: boolean }) {
  const meses = evolucionDe(filas, usuario, excluirLargos);
  const maximo = Math.max(0, ...meses.map((m) => m.metricas?.segundosPorBulto ?? 0));
  return (
    // Fijo a la izquierda: en celular la tabla es más ancha que la pantalla.
    <div className="sticky left-5 w-[min(44rem,calc(100vw-5.5rem))]">
      <h3 className={ETIQUETA}>Segundos por bulto, mes a mes</h3>
      <ul className="mt-3 flex flex-col gap-2.5">
        {meses.map(({ mes, metricas }) => {
          const segundos = metricas?.segundosPorBulto ?? null;
          return (
            <li key={mes} className="grid grid-cols-2 items-center gap-x-3 gap-y-1 text-xs sm:grid-cols-[8rem_minmax(0,1fr)_9rem]">
              <span className="text-foreground">{nombrePeriodo(mes)}</span>
              <span
                aria-hidden
                className="order-last col-span-2 h-2 overflow-hidden rounded-full bg-violet-500/10 sm:order-none sm:col-span-1"
              >
                {segundos !== null && maximo > 0 && (
                  <span className="block h-full rounded-full bg-violet-500" style={{ width: `${(segundos / maximo) * 100}%` }} />
                )}
              </span>
              <span className={cn("text-right text-muted-foreground", metricas && NUM)}>
                {metricas === null ? (
                  "sin controles"
                ) : (
                  <>
                    <span className="font-semibold text-foreground">{segundos === null ? "–" : `${fmtDecimal.format(segundos)} s`}</span>
                    {` · ${fmtEntero.format(metricas.guias)} ${metricas.guias === 1 ? "guía" : "guías"}`}
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Fila({ m, filas, excluirLargos }: { m: MetricasKpi; filas: readonly FilaKpi[]; excluirLargos: boolean }) {
  const idDetalle = useId();
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <tr className={FILA_CLASS}>
        <th scope="row" className={cn(TD, "text-left font-medium text-foreground")}>
          <button
            type="button"
            onClick={() => setAbierto((v) => !v)}
            aria-expanded={abierto}
            aria-controls={idDetalle}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-sm text-left transition-colors duration-150 ease-out hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:hover:text-teal-300"
          >
            <ChevronDown
              aria-hidden
              strokeWidth={1.75}
              className={cn(
                "h-4 w-4 shrink-0 text-teal-600 transition-transform duration-150 ease-out dark:text-teal-400",
                !abierto && "-rotate-90",
              )}
            />
            {m.usuario}
          </button>
        </th>
        <CeldasNumericas m={m} />
      </tr>
      <tr id={idDetalle} hidden={!abierto} className="border-b border-border/60 bg-teal-500/5">
        {abierto && (
          <td colSpan={COLUMNAS.length} className="px-5 py-4">
            <Evolucion filas={filas} usuario={m.usuario} excluirLargos={excluirLargos} />
          </td>
        )}
      </tr>
    </>
  );
}

export function TablaKpiControl({
  resumen,
  filas,
  excluirLargos,
}: {
  resumen: ResumenKpi;
  /** De todos los meses, para la evolución. */
  filas: readonly FilaKpi[];
  excluirLargos: boolean;
}) {
  const [orden, setOrden] = useState<Orden>({ columna: "guias", ascendente: false });
  const usuarios = useMemo(() => ordenarKpi(resumen.usuarios, orden.columna, orden.ascendente), [resumen, orden]);

  const ordenar = (columna: ColumnaKpi) =>
    setOrden((o) => ({ columna, ascendente: o.columna === columna ? !o.ascendente : columna === "usuario" }));

  return (
    <div className="overflow-x-auto">
      <table className={cn(TABLA_CLASS, "min-w-[920px]")}>
        <caption className="sr-only">Control de guías por usuario</caption>
        <thead>
          <tr>
            {COLUMNAS.map((c) => (
              <ThOrden key={c.id} id={c.id} titulo={c.titulo} orden={orden} onOrdenar={ordenar} />
            ))}
          </tr>
        </thead>
        <tbody>
          {usuarios.map((m) => (
            <Fila key={m.usuario} m={m} filas={filas} excluirLargos={excluirLargos} />
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-teal-500/40 bg-teal-500/[0.06] font-semibold">
            <th scope="row" className={cn(TD, "text-left font-bold text-teal-700 dark:text-teal-300")}>
              Total
            </th>
            <CeldasNumericas m={resumen.total} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
