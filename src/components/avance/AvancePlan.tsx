"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CalendarCheck,
  CalendarRange,
  Factory,
  FilePenLine,
  Files,
  Gauge,
  Hourglass,
  PackageCheck,
  PackageSearch,
  Snowflake,
  Sun,
  Target,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { Aviso } from "@/components/admin/primitivas";
import { AvancePlanSkeleton } from "@/components/avance/AvanceSkeletons";
import { diaMes, diaSemanaCorto } from "@/components/avance/fechas";
import { entero, fechaCorta, NUM, porcentaje } from "@/components/carga-inicial/comunes";
import { KpiCard, type KpiStatus } from "@/components/kpis/KpiCard";
import { ErrorCarga } from "@/components/noecom/Estados";
import { TablaContenedor } from "@/components/noecom/TablaMetricas";
import { useAvanceCI, useAvanceRem } from "@/hooks/queries/useAvance";
import { fmtDecimal } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  ArchivosTemporada,
  DiaProduccion,
  TablaAvance,
  TarjetasAvance,
} from "@/schemas/avance/avance";

export type ModuloAvance = "carga_inicial" | "remanentes";

const RUTA_DATOS: Record<ModuloAvance, string> = {
  carga_inicial: "/carga-inicial/datos",
  remanentes: "/remanentes/datos",
};

/** Paleta Industrial Vibrant para el gráfico (Recharts necesita colores literales). */
const COLOR = {
  primario: "#3B82F6",
  optimo: "#10B981",
  atencion: "#F59E0B",
  critico: "#F43F5E",
  tendencia: "#8B5CF6",
} as const;

const MONO_FONT = "var(--font-mono), ui-monospace, SFMono-Regular, monospace";
const TICK_STYLE = { fill: "var(--muted-foreground)", fontSize: 11, fontFamily: MONO_FONT };

/** Unidades por día: 1 decimal es-AR. */
const decimal = (n: number): string => fmtDecimal.format(n);

/* ---------------- Componente ---------------- */

/** Avance Plan de Status Carga Inicial o de Status Remanentes. */
export function AvancePlan({ modulo }: { modulo: ModuloAvance }) {
  return modulo === "carga_inicial" ? <AvanceCI /> : <AvanceRem />;
}

function AvanceCI() {
  const { data, isPending, isError, error, refetch, isFetching } = useAvanceCI();

  if (isPending) return <AvancePlanSkeleton conArchivos />;
  if (!data) {
    return (
      <ErrorCarga
        error={error ?? new Error("No se recibieron datos.")}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudo cargar el Avance Plan de Carga Inicial"
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {isError && <ErrorCarga error={error} onReintentar={() => void refetch()} reintentando={isFetching} />}
      <Tablero
        modulo="carga_inicial"
        tabla={data.tabla}
        tarjetas={data.tarjetas}
        produccionPorDia={data.produccionPorDia}
        ultimoDiaProduccion={data.ultimoDiaProduccion}
        extra={data.archivos ? <ArchivosTemporadaCard archivos={data.archivos} /> : null}
      />
    </div>
  );
}

function AvanceRem() {
  const { data, isPending, isError, error, refetch, isFetching } = useAvanceRem();

  if (isPending) return <AvancePlanSkeleton />;
  if (!data) {
    return (
      <ErrorCarga
        error={error ?? new Error("No se recibieron datos.")}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudo cargar el Avance Plan de Remanentes"
      />
    );
  }

  const explicacionTotal =
    data.pedidasVisibles !== null && data.target !== null ? (
      <>
        <span className={NUM}>{entero(data.pedidasVisibles)}</span> pedidas ×{" "}
        <span className={NUM}>{decimal(data.target)}%</span>
      </>
    ) : null;

  const cantOcultos = data.archivosOcultos.length;

  return (
    <div className="flex flex-col gap-4">
      {isError && <ErrorCarga error={error} onReintentar={() => void refetch()} reintentando={isFetching} />}
      <Tablero
        modulo="remanentes"
        tabla={data.tabla}
        tarjetas={data.tarjetas}
        produccionPorDia={data.produccionPorDia}
        ultimoDiaProduccion={data.ultimoDiaProduccion}
        explicacionTotal={explicacionTotal}
        aviso={
          cantOcultos > 0 ? (
            <Aviso tono="violet" role="status">
              <span title={data.archivosOcultos.join("\n")}>
                <span className={cn(NUM, "font-semibold")}>{entero(cantOcultos)}</span>{" "}
                {cantOcultos === 1 ? "archivo oculto no cuenta" : "archivos ocultos no cuentan"} en el
                total a procesar.
              </span>
            </Aviso>
          ) : null
        }
      />
    </div>
  );
}

/* ---------------- Tablero común ---------------- */

function Tablero({
  modulo,
  tabla,
  tarjetas,
  produccionPorDia,
  ultimoDiaProduccion,
  explicacionTotal,
  aviso,
  extra,
}: {
  modulo: ModuloAvance;
  tabla: TablaAvance | null;
  tarjetas: TarjetasAvance | null;
  produccionPorDia: readonly DiaProduccion[];
  ultimoDiaProduccion: string | null;
  /** Remanentes: "N pedidas × T%" debajo del total a procesar. */
  explicacionTotal?: React.ReactNode;
  aviso?: React.ReactNode;
  /** Carga Inicial: archivos de la temporada. */
  extra?: React.ReactNode;
}) {
  if (tabla === null || tarjetas === null) {
    return <SinPlan modulo={modulo} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
        <Factory aria-hidden className="h-4 w-4 text-violet-500" strokeWidth={1.75} />
        {ultimoDiaProduccion ? (
          <>
            Producción cargada hasta{" "}
            <span className={cn(NUM, "font-semibold text-foreground")}>{fechaCorta(ultimoDiaProduccion)}</span>
            <span className="text-xs">(Productividad del CD llega hasta el día anterior)</span>
          </>
        ) : (
          "Todavía no hay producción cargada en Productividad del CD."
        )}
      </p>

      {aviso}

      <DetallePlan tabla={tabla} tarjetas={tarjetas} explicacionTotal={explicacionTotal} />

      <Tarjetas tabla={tabla} tarjetas={tarjetas} />

      <GraficoProduccion dias={produccionPorDia} necesidad={tabla.necesidadPorDia} />

      {extra}
    </div>
  );
}

function SinPlan({ modulo }: { modulo: ModuloAvance }) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-amber-500/50 bg-amber-500/5 px-6 py-14 text-center">
      <div className="rounded-xl bg-amber-500/10 p-3 text-amber-600 dark:text-amber-400">
        <CalendarRange aria-hidden className="h-6 w-6" strokeWidth={1.75} />
      </div>
      <p className="text-base font-semibold text-foreground">Todavía no se cargó el plan</p>
      <p className="max-w-md text-sm text-muted-foreground">
        Cargá las fechas y el volumen del plan para ver el avance.
      </p>
      <Link
        href={RUTA_DATOS[modulo]}
        className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-blue-500 px-3.5 text-sm font-semibold text-white shadow-sm shadow-blue-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
      >
        <FilePenLine aria-hidden className="h-4 w-4" strokeWidth={1.75} />
        Ir a Carga Datos
      </Link>
    </section>
  );
}

/* ---------------- Detalle del plan ---------------- */

const TD = "whitespace-nowrap px-3 py-3 text-right align-top text-base font-bold";

/** Encabezado numérico que admite dos líneas (los rótulos del plan son largos). */
function ThPlan({ children }: { children: React.ReactNode }) {
  return (
    <th
      scope="col"
      className="bg-muted/40 px-3 py-2.5 text-right align-bottom text-xs font-semibold tracking-wide text-muted-foreground uppercase"
    >
      {children}
    </th>
  );
}

function Sup({ children }: { children: React.ReactNode }) {
  return <sup className="ml-0.5 font-bold text-violet-600 dark:text-violet-400">{children}</sup>;
}

function DetallePlan({
  tabla,
  tarjetas,
  explicacionTotal,
}: {
  tabla: TablaAvance;
  tarjetas: TarjetasAvance;
  explicacionTotal?: React.ReactNode;
}) {
  const positiva = tabla.diferencia >= 0;
  return (
    <TablaContenedor
      titulo="Detalle del plan"
      descripcion={
        <>
          Del <span className={NUM}>{fechaCorta(tarjetas.fechaInicio)}</span> al{" "}
          <span className={NUM}>{fechaCorta(tarjetas.fechaFin)}</span>.
        </>
      }
      acento="blue"
    >
      <table className="w-full min-w-[1040px] border-collapse text-sm">
        <thead>
          <tr>
            <ThPlan>
              Total a procesar al <span className={NUM}>{fechaCorta(tarjetas.fechaFin)}</span>
            </ThPlan>
            <ThPlan>Proceso inicial</ThPlan>
            <ThPlan>
              Para procesar a partir del <span className={NUM}>{fechaCorta(tarjetas.fechaInicio)}</span>
            </ThPlan>
            <ThPlan>
              Días hábiles del plan<Sup>1</Sup>
            </ThPlan>
            <ThPlan>Necesidad por día</ThPlan>
            <ThPlan>
              Producción actual por día<Sup>2,3</Sup>
            </ThPlan>
            <ThPlan>
              Diferencia<Sup>4</Sup>
            </ThPlan>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-border/60">
            <td className={cn(TD, NUM, "text-blue-600 dark:text-blue-400")}>
              {entero(tabla.totalAProcesar)}
              {explicacionTotal && (
                <span className="mt-0.5 block text-xs font-medium text-muted-foreground">{explicacionTotal}</span>
              )}
            </td>
            <td className={cn(TD, NUM, "text-violet-600 dark:text-violet-400")}>
              {entero(tabla.procesoInicial)}
            </td>
            <td className={cn(TD, NUM, "text-blue-600 dark:text-blue-400")}>{entero(tabla.paraProcesar)}</td>
            <td className={cn(TD, NUM, "text-foreground")}>{entero(tabla.diasHabilesPlan)}</td>
            <td className={cn(TD, NUM, "text-amber-600 dark:text-amber-400")}>
              {decimal(tabla.necesidadPorDia)}
            </td>
            <td className={cn(TD, NUM, "text-violet-600 dark:text-violet-400")}>
              {decimal(tabla.produccionActual)}
            </td>
            <td className={TD}>
              <span
                className={cn(
                  NUM,
                  "inline-flex rounded-md px-2 py-0.5",
                  positiva
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                )}
              >
                {decimal(tabla.diferencia)}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
      <ol className="flex flex-col gap-1 border-t border-border/70 px-5 py-3 text-xs text-muted-foreground">
        <li>
          <Sup>1</Sup> Días hábiles: lunes a viernes, sin feriados (los carga un administrador en Administración › Maestros).
        </li>
        <li>
          <Sup>2</Sup> Producción actual: promedio por día hábil transcurrido del plan.
        </li>
        <li>
          <Sup>3</Sup> La producción sale de Productividad del CD (Ropa y Shoes) y llega hasta el día
          anterior.
        </li>
        <li>
          <Sup>4</Sup> Diferencia = necesidad por día − producción actual.
        </li>
      </ol>
    </TablaContenedor>
  );
}

/* ---------------- Tarjetas ---------------- */

/** Semáforo de avance real contra el ideal: ≥ 100% verde, ≥ 90% ámbar, menor rojo. */
function statusAvance(real: number, ideal: number): KpiStatus {
  if (ideal <= 0) return "neutral";
  const r = real / ideal;
  if (r >= 1) return "optimal";
  if (r >= 0.9) return "warning";
  return "critical";
}

function Tarjetas({ tabla, tarjetas: t }: { tabla: TablaAvance; tarjetas: TarjetasAvance }) {
  const status = statusAvance(t.avanceReal, t.avanceIdeal);
  const pctIdeal = tabla.totalAProcesar > 0 ? (t.avanceIdeal / tabla.totalAProcesar) * 100 : 0;
  const pend = t.unidadesPendientes;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
      <KpiCard
        title="Fechas del plan"
        value={`${diaMes(t.fechaInicio)} → ${diaMes(t.fechaFin)}`}
        icon={CalendarRange}
        detalle={`${fechaCorta(t.fechaInicio)} al ${fechaCorta(t.fechaFin)}`}
      />
      <KpiCard
        title="Días hábiles transcurridos"
        value={entero(t.diasHabilesTranscurridos)}
        icon={CalendarCheck}
        detalle={`de ${entero(tabla.diasHabilesPlan)} del plan`}
      />
      <KpiCard
        title="Avance ideal"
        value={entero(t.avanceIdeal)}
        icon={Target}
        detalle="Días transcurridos × necesidad"
      />
      <KpiCard
        title="Avance real"
        value={entero(t.avanceReal)}
        icon={TrendingUp}
        status={status}
        detalle="Producción desde el inicio"
      />
      <KpiCard
        title="% avance real"
        value={porcentaje(t.pctAvance)}
        icon={Gauge}
        status={status}
        detalle={`Ideal hoy: ${porcentaje(pctIdeal)}`}
      />
      <KpiCard
        title="Unidades pendientes"
        value={entero(pend < 0 ? -pend : pend)}
        icon={Hourglass}
        status={pend > 0 ? "critical" : "optimal"}
        detalle={
          pend < 0 ? `Adelantados ${entero(-pend)}` : pend > 0 ? "Atrasados vs. ideal" : "Al día con el ideal"
        }
      />
    </div>
  );
}

/* ---------------- Gráfico ---------------- */

type PuntoDia = DiaProduccion & { corto: string };

function colorBarra(p: DiaProduccion, necesidad: number): string {
  if (!p.habil) return COLOR.tendencia;
  return p.unidades >= necesidad ? COLOR.optimo : COLOR.primario;
}

function TooltipDia({
  active,
  label,
  puntos,
  necesidad,
}: {
  active?: boolean;
  label?: string | number;
  puntos: ReadonlyMap<string, PuntoDia>;
  necesidad: number;
}) {
  if (!active || label === undefined) return null;
  const p = puntos.get(String(label));
  if (!p) return null;
  return (
    <div className="min-w-[200px] rounded-lg border border-border bg-card px-3 py-2.5 shadow-lg">
      <p className="mb-1.5 text-xs font-semibold text-foreground">
        <span className="capitalize">{diaSemanaCorto(p.fecha)}</span>{" "}
        <span className={NUM}>{fechaCorta(p.fecha)}</span>
        {!p.habil && (
          <span className="ml-1.5 rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300">
            No hábil
          </span>
        )}
      </p>
      <div className="flex items-center justify-between gap-4 text-xs">
        <span className="text-muted-foreground">Producción</span>
        <span className={cn(NUM, "font-semibold text-foreground")}>{entero(p.unidades)}</span>
      </div>
      {p.habil && (
        <div className="flex items-center justify-between gap-4 text-xs">
          <span className="text-muted-foreground">Necesidad</span>
          <span className={cn(NUM, "font-semibold text-rose-600 dark:text-rose-400")}>{decimal(necesidad)}</span>
        </div>
      )}
    </div>
  );
}

function Leyenda({ color, texto, atenuado = false }: { color: string; texto: string; atenuado?: boolean }) {
  return (
    <li className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
      <span
        aria-hidden
        className="inline-block h-2.5 w-2.5 rounded-sm"
        style={{ backgroundColor: color, opacity: atenuado ? 0.35 : 1 }}
      />
      {texto}
    </li>
  );
}

function GraficoProduccion({ dias, necesidad }: { dias: readonly DiaProduccion[]; necesidad: number }) {
  const { puntos, porFecha } = useMemo(() => {
    const puntos: PuntoDia[] = dias.map((d) => ({ ...d, corto: diaMes(d.fecha) }));
    return { puntos, porFecha: new Map(puntos.map((p) => [p.fecha, p])) };
  }, [dias]);

  return (
    <section className="rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">Producción por día</h2>
          <p className="text-sm text-muted-foreground">
            Unidades producidas cada día del plan contra la necesidad por día.
          </p>
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5" aria-label="Referencias">
          <Leyenda color={COLOR.optimo} texto="Hábil ≥ necesidad" />
          <Leyenda color={COLOR.primario} texto="Hábil < necesidad" />
          <Leyenda color={COLOR.tendencia} texto="No hábil" atenuado />
          <li className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <span aria-hidden className="inline-block h-0 w-4 border-t-2 border-dashed border-rose-500" />
            Necesidad <span className={cn(NUM, "font-semibold text-foreground")}>{decimal(necesidad)}</span>
          </li>
        </ul>
      </div>

      {puntos.length === 0 ? (
        <p className="mt-5 rounded-lg border border-dashed border-violet-500/40 bg-violet-500/5 px-4 py-10 text-center text-sm text-muted-foreground">
          Todavía no hay producción en el rango del plan.
        </p>
      ) : (
        <div className="mt-5 h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={puntos} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="fecha"
                tick={TICK_STYLE}
                tickLine={false}
                axisLine={{ stroke: "var(--border)" }}
                tickFormatter={(v: string) => diaMes(v)}
                minTickGap={8}
              />
              <YAxis
                tick={TICK_STYLE}
                tickLine={false}
                axisLine={false}
                width={60}
                tickFormatter={(v: number) => entero(v)}
              />
              <Tooltip
                cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                content={<TooltipDia puntos={porFecha} necesidad={necesidad} />}
              />
              <Bar dataKey="unidades" name="Producción" maxBarSize={32} radius={[4, 4, 0, 0]} animationDuration={300}>
                {puntos.map((p) => (
                  <Cell key={p.fecha} fill={colorBarra(p, necesidad)} fillOpacity={p.habil ? 1 : 0.35} />
                ))}
              </Bar>
              <ReferenceLine
                y={necesidad}
                stroke={COLOR.critico}
                strokeWidth={2}
                strokeDasharray="6 4"
                ifOverflow="extendDomain"
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

/* ---------------- Archivos de la temporada (Carga Inicial) ---------------- */

const ETIQUETA_TEMPORADA: Record<ArchivosTemporada["temporada"], string> = {
  VERANO: "Verano",
  INVIERNO: "Invierno",
};

function Indicador({
  etiqueta,
  valor,
  icono: Icono,
  clase,
}: {
  etiqueta: string;
  valor: string;
  icono: LucideIcon;
  clase: string;
}) {
  return (
    <div className="rounded-lg border border-border/70 bg-muted/20 px-4 py-3">
      <dt className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        <Icono aria-hidden className={cn("h-3.5 w-3.5", clase)} strokeWidth={1.75} />
        {etiqueta}
      </dt>
      <dd className={cn(NUM, "mt-1 text-xl font-bold", clase)}>{valor}</dd>
    </div>
  );
}

function ArchivosTemporadaCard({ archivos: a }: { archivos: ArchivosTemporada }) {
  const IconoTemporada = a.temporada === "VERANO" ? Sun : Snowflake;
  const tonoPct =
    a.pctDistribuido >= 95
      ? "text-emerald-600 dark:text-emerald-400"
      : a.pctDistribuido >= 70
        ? "text-amber-600 dark:text-amber-400"
        : "text-rose-600 dark:text-rose-400";
  return (
    <section className="rounded-xl border border-border/70 border-t-2 border-t-amber-500 bg-card p-5 shadow-xs">
      <div className="flex items-start gap-3">
        <div className="rounded-lg bg-amber-500/10 p-2 text-amber-600 dark:text-amber-400">
          <IconoTemporada aria-hidden className="h-4 w-4" strokeWidth={1.75} />
        </div>
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            Archivos de la temporada: {ETIQUETA_TEMPORADA[a.temporada]}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Pedidos de Carga Inicial de la temporada elegida en Carga Datos.
          </p>
        </div>
      </div>
      <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Indicador
          etiqueta="Archivos"
          valor={entero(a.cantidadArchivos)}
          icono={Files}
          clase="text-violet-600 dark:text-violet-400"
        />
        <Indicador
          etiqueta="Pedidas"
          valor={entero(a.pedidas)}
          icono={PackageSearch}
          clase="text-blue-600 dark:text-blue-400"
        />
        <Indicador
          etiqueta="Distribuidas"
          valor={entero(a.distribuidas)}
          icono={PackageCheck}
          clase="text-emerald-600 dark:text-emerald-400"
        />
        <Indicador
          etiqueta="Pendientes"
          valor={entero(a.pendientes)}
          icono={Hourglass}
          clase={a.pendientes > 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}
        />
        <Indicador etiqueta="% distribuido" valor={porcentaje(a.pctDistribuido)} icono={Gauge} clase={tonoPct} />
      </dl>
    </section>
  );
}
