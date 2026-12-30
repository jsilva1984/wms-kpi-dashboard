"use client";

import { useMemo, useState } from "react";
import { Boxes, FileCheck, Gauge, PackageX, Timer } from "lucide-react";
import { BotonExportar } from "@/components/expedicion/compartidosHistorico";
import { NUM, TARJETA } from "@/components/expedicion/comunes";
import { KpiControlGuiasSkeleton } from "@/components/expedicion/KpiControlGuiasSkeleton";
import { TablaKpiControl } from "@/components/expedicion/TablaKpiControl";
import { KpiCard } from "@/components/kpis/KpiCard";
import { EtiquetaFiltro, PanelFiltros } from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { pedirDetalleKpi, useKpiControlGuias } from "@/hooks/queries/useKpiControlGuias";
import {
  excelKpi,
  mesAnterior,
  mesesDe,
  nombreMes,
  nombrePeriodo,
  resumirKpi,
  TODOS,
  type MetricasKpi,
  type Periodo,
} from "@/lib/expedicion/kpiControlGuias";
import { fmtDecimal, fmtEntero } from "@/lib/format";
import { cn } from "@/lib/utils";
import { MINUTOS_LARGO, type FilaKpi } from "@/schemas/expedicion/kpiControlGuias";

type Decimales = 0 | 1;

const formato = (d: Decimales) => (d === 0 ? fmtEntero : fmtDecimal);
const redondear = (n: number, d: Decimales) => Number(n.toFixed(d));
const mostrar = (n: number | null, d: Decimales) => (n === null ? "–" : formato(d).format(redondear(n, d)));

/** "+54 vs noviembre": resta lo que se ve en pantalla, ya redondeado. */
function comparar(actual: number | null, previo: number | null, d: Decimales, mes: string): string | undefined {
  if (actual === null || previo === null) return undefined;
  const diferencia = redondear(redondear(actual, d) - redondear(previo, d), d);
  const nombre = nombreMes(mes).toLowerCase();
  if (diferencia === 0) return `Igual que ${nombre}`;
  return `${diferencia > 0 ? "+" : "−"}${formato(d).format(Math.abs(diferencia))} vs ${nombre}`;
}

function BotonMes({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 cursor-pointer items-center rounded-lg border px-3 text-sm font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500",
        activo
          ? "border-teal-600 bg-teal-600 text-white"
          : "border-teal-500/30 bg-teal-500/5 text-teal-700 hover:bg-teal-500/15 dark:text-teal-300",
      )}
    >
      {children}
    </button>
  );
}

function FiltroMes({ meses, periodo, onElegir }: { meses: readonly string[]; periodo: Periodo; onElegir: (p: Periodo) => void }) {
  const anios = [...new Set(meses.map((m) => m.slice(0, 4)))];
  return (
    <div role="group" aria-label="Mes" className="flex flex-col gap-2">
      <EtiquetaFiltro>Mes</EtiquetaFiltro>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        {anios.map((anio) => (
          <div key={anio} role="group" aria-label={anio} className="flex flex-wrap items-center gap-2">
            <span className={cn(NUM, "text-sm font-semibold text-muted-foreground")}>{anio}</span>
            {meses
              .filter((m) => m.startsWith(anio))
              .map((m) => (
                <BotonMes key={m} activo={periodo === m} onClick={() => onElegir(m)}>
                  {nombreMes(m)}
                </BotonMes>
              ))}
          </div>
        ))}
        <BotonMes activo={periodo === TODOS} onClick={() => onElegir(TODOS)}>
          Todos
        </BotonMes>
      </div>
    </div>
  );
}

function Tarjetas({ total, previo, mesPrevio }: { total: MetricasKpi; previo: MetricasKpi | null; mesPrevio: string }) {
  const detalle = (campo: "guias" | "bultos" | "minutosPorGuia" | "segundosPorBulto" | "incompletas", d: Decimales) =>
    previo ? comparar(total[campo], previo[campo], d, mesPrevio) : undefined;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      <KpiCard title="Guías controladas" value={mostrar(total.guias, 0)} icon={FileCheck} detalle={detalle("guias", 0)} />
      <KpiCard title="Bultos escaneados" value={mostrar(total.bultos, 0)} icon={Boxes} status="optimal" detalle={detalle("bultos", 0)} />
      <KpiCard
        title="Minutos por guía"
        value={mostrar(total.minutosPorGuia, 1)}
        icon={Timer}
        status="trend"
        detalle={detalle("minutosPorGuia", 1)}
      />
      <KpiCard
        title="Segundos por bulto"
        value={mostrar(total.segundosPorBulto, 1)}
        icon={Gauge}
        status="trend"
        detalle={detalle("segundosPorBulto", 1)}
      />
      <KpiCard
        title="Guías incompletas"
        value={mostrar(total.incompletas, 0)}
        icon={PackageX}
        status="warning"
        detalle={detalle("incompletas", 0)}
      />
    </div>
  );
}

function Contenido({ filas }: { filas: readonly FilaKpi[] }) {
  /** null = el mes más reciente. */
  const [eleccion, setEleccion] = useState<Periodo | null>(null);
  const [excluirLargos, setExcluirLargos] = useState(true);

  const meses = useMemo(() => mesesDe(filas), [filas]);
  const periodo = eleccion ?? meses.at(-1) ?? TODOS;
  const mesPrevio = periodo === TODOS ? "" : mesAnterior(periodo);

  const resumen = useMemo(() => resumirKpi(filas, periodo, excluirLargos), [filas, periodo, excluirLargos]);
  const previo = useMemo(
    () => (meses.includes(mesPrevio) ? resumirKpi(filas, mesPrevio, excluirLargos).total : null),
    [filas, meses, mesPrevio, excluirLargos],
  );
  const { largos } = resumen.total;

  return (
    <div className="flex flex-col gap-6">
      <PanelFiltros>
        <FiltroMes meses={meses} periodo={periodo} onElegir={setEleccion} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <label className="inline-flex cursor-pointer items-center gap-2 text-foreground">
            <input
              type="checkbox"
              checked={excluirLargos}
              onChange={(e) => setExcluirLargos(e.target.checked)}
              className="h-4 w-4 shrink-0 cursor-pointer accent-teal-600"
            />
            <span>
              Dejar fuera del tiempo los controles de más de <span className={NUM}>{MINUTOS_LARGO}</span> min
            </span>
          </label>
          {largos > 0 && (
            <span className="font-semibold text-amber-700 dark:text-amber-300">
              <span className={NUM}>{fmtEntero.format(largos)}</span> {largos === 1 ? "control" : "controles"} en este período
            </span>
          )}
        </div>
      </PanelFiltros>

      <Tarjetas total={resumen.total} previo={previo} mesPrevio={mesPrevio} />

      <section
        aria-label="Control de guías por usuario"
        className="overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-teal-500 bg-card shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3">
          <p role="status" className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">{nombrePeriodo(periodo)}</span>
            {" · "}
            <span className={NUM}>{fmtEntero.format(resumen.usuarios.length)}</span>{" "}
            {resumen.usuarios.length === 1 ? "usuario" : "usuarios"}
          </p>
          <BotonExportar
            armar={async () => excelKpi(resumen, (await pedirDetalleKpi(periodo)).guias, periodo, excluirLargos)}
            archivo={`control_guias_${periodo}.xlsx`}
            deshabilitado={resumen.usuarios.length === 0}
          />
        </div>
        <TablaKpiControl resumen={resumen} filas={filas} excluirLargos={excluirLargos} />
      </section>
    </div>
  );
}

export function KpiControlGuias() {
  const query = useKpiControlGuias();
  const { data } = query;

  return (
    <div className="flex flex-col gap-6">
      {query.isError && (
        <ErrorCarga
          error={query.error}
          onReintentar={() => void query.refetch()}
          reintentando={query.isFetching}
          titulo="No se pudo cargar el KPI de control de guías"
        />
      )}
      {query.isPending && <KpiControlGuiasSkeleton />}
      {data &&
        (data.filas.length === 0 ? (
          <div className={cn(TARJETA, "border-t-teal-500")}>
            <EstadoVacio mensaje="Todavía no hay controles de guías." />
          </div>
        ) : (
          <Contenido filas={data.filas} />
        ))}
    </div>
  );
}
