"use client";

import { memo, useCallback, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import {
  clavePeriodo,
  etiquetaPeriodo,
  fJ,
  fN,
  fP,
  ordenarPeriodos,
  procSort,
  tituloPeriodo,
  unidadProd,
  type Agrupar,
} from "@/lib/productividad/analisis";
import { group, prod, type Grupo, type Medida, type Observacion } from "@/lib/productividad/core";
import { cn } from "@/lib/utils";

import { useAnalisis } from "./AnalisisContext";
import { numCorto } from "./ayudas";
import { CopiarTabla, NUM, PocasJornadas, Segmentado, SinJornadas, Tarjeta } from "./comunes";
import { useNavegacion } from "./navegacion";

/**
 * Evolución (port de `vEvolucion` del reporte): un mini-gráfico por proceso con la productividad
 * por período (opcionalmente separada por marca o tipo de artículo) y la tabla de detalle del
 * proceso seleccionado.
 */

type Separar = "none" | "brand" | "tipo";

const AGRUPAR: readonly (readonly [Agrupar, string])[] = [
  ["mo", "Mes"],
  ["wk", "Semana"],
  ["d", "Día"],
  ["dow", "Día de la semana"],
];
const SEPARAR: readonly (readonly [Separar, string])[] = [
  ["none", "Total"],
  ["brand", "Por marca"],
  ["tipo", "Por tipo de artículo"],
];
const COL_PERIODO: Record<Agrupar, string> = { mo: "Mes", wk: "Semana", d: "Día", dow: "Día de la semana" };
/** Paleta para tipos de artículo (Industrial Vibrant). */
const PALETA_TIPOS = ["#8B5CF6", "#F59E0B", "#10B981", "#06B6D4", "#F43F5E", "#3B82F6"] as const;
const COLOR_TOTAL = "#3B82F6";

const MONO_FONT = "var(--font-mono), ui-monospace, SFMono-Regular, monospace";
const TICK_STYLE = { fill: "var(--muted-foreground)", fontSize: 10, fontFamily: MONO_FONT };

type Serie = { nombre: string; color: string };
type Punto = { etiqueta: string; titulo: string; v: (number | null)[]; sub: string[] };
type Mini = { p: string; w: number; total: number | null; puntos: Punto[] };

/* ---------------- Tooltip del mini-gráfico ---------------- */

function EvoTooltip({
  active,
  payload,
  series,
  per,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: unknown }>;
  series: readonly Serie[];
  per: "j" | "h";
}) {
  const punto = payload?.[0]?.payload as Punto | undefined;
  if (!active || !punto) return null;
  const u = unidadProd(per);
  return (
    <div className="min-w-[200px] rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-lg">
      <p className="mb-1.5 font-semibold text-foreground">{punto.titulo}</p>
      <ul className="flex flex-col gap-1">
        {series.map((s, i) => {
          const v = punto.v[i] ?? null;
          const sub = punto.sub[i];
          return (
            <li key={s.nombre}>
              <div className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
                  {s.nombre}
                </span>
                <span className={cn(NUM, "font-semibold text-foreground")}>
                  {v == null ? "–" : `${fP(v, per)} ${u}`}
                </span>
              </div>
              {sub && <p className={cn(NUM, "pl-3.5 text-[11px] text-muted-foreground")}>{sub}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------------- Mini-gráfico ---------------- */

const MiniGrafico = memo(function MiniGrafico({
  mini,
  series,
  per,
  seleccionado,
  onElegir,
}: {
  mini: Mini;
  series: readonly Serie[];
  per: "j" | "h";
  seleccionado: boolean;
  onElegir: (p: string) => void;
}) {
  const n = mini.puntos.length;
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={seleccionado}
      aria-label={`Ver el detalle de ${mini.p}`}
      onClick={() => onElegir(mini.p)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onElegir(mini.p);
        }
      }}
      className={cn(
        "cursor-pointer rounded-xl border bg-card p-3 transition-[border-color,box-shadow,transform] duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60",
        seleccionado ? "border-blue-500 shadow-md ring-1 ring-blue-500/40" : "border-border/70 hover:border-blue-500/50",
      )}
    >
      <div className="mb-1 flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground" title={mini.p}>
          {mini.p}
          <PocasJornadas w={mini.w} />
        </span>
        <span className={cn(NUM, "text-lg font-bold text-blue-600 dark:text-blue-400")}>{fP(mini.total, per)}</span>
        <span className="text-[11px] text-muted-foreground">{unidadProd(per)}</span>
      </div>
      <div className="h-[150px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={mini.puntos} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="etiqueta"
              tick={TICK_STYLE}
              tickLine={false}
              axisLine={{ stroke: "var(--border)" }}
              interval="preserveStartEnd"
              minTickGap={14}
            />
            <YAxis
              tick={TICK_STYLE}
              tickLine={false}
              axisLine={false}
              width={40}
              domain={[0, "auto"]}
              tickCount={4}
              tickFormatter={(v: number) => numCorto(v)}
            />
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
              isAnimationActive={false}
              content={<EvoTooltip series={series} per={per} />}
            />
            {series.map((s, i) => (
              <Line
                key={s.nombre}
                type="linear"
                dataKey={(pt: Punto) => pt.v[i] ?? null}
                name={s.nombre}
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                dot={n <= 14 ? { r: 2.5, fill: s.color, strokeWidth: 0 } : false}
                activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
});

/* ---------------- Vista ---------------- */

function filaDetalle(a: Grupo, per: "j" | "h") {
  const pm = (m: Medida) => fP(prod(a, m), per);
  return (
    <>
      <td className={cn(NUM, "px-3 py-2")}>{fJ(a.w)}</td>
      <td className={cn(NUM, "px-3 py-2")}>{fN(a.h)}</td>
      <td className={cn(NUM, "px-3 py-2")}>{fN(a.ops.size)}</td>
      <td className={cn(NUM, "px-3 py-2")}>{fN(a.r)}</td>
      <td className={cn(NUM, "px-3 py-2")}>{fN(a.s)}</td>
      <td className={cn(NUM, "px-3 py-2")}>{fN(a.x)}</td>
      <td className={cn(NUM, "px-3 py-2")}>{pm("r")}</td>
      <td className={cn(NUM, "px-3 py-2")}>{pm("s")}</td>
      <td className={cn(NUM, "px-3 py-2")}>{pm("x")}</td>
      <td className={cn(NUM, "py-2 pl-3 text-base font-bold text-blue-600 dark:text-blue-400")}>{pm("tot")}</td>
    </>
  );
}

export function VistaEvolucion() {
  const { sel, filtrosCalculados: F, dom } = useAnalisis();
  const { proceso: procesoUrl, ir } = useNavegacion();
  const [agrupar, setAgrupar] = useState<Agrupar>("mo");
  const [separar, setSeparar] = useState<Separar>("none");
  const [elegido, setElegido] = useState<string | null>(null);
  const m = F.measure;
  const per = F.per;
  const obs = sel.obs;

  /* Procesos y totales por proceso */
  const base = useMemo(() => {
    const gp = group(obs, (o) => o.b.p);
    const procs = [...gp.keys()].sort(procSort);
    let masJornadas: string | null = null;
    let maxW = -1;
    for (const [p, a] of gp) {
      if (a.w > maxW) {
        maxW = a.w;
        masJornadas = p;
      }
    }
    return { gp, procs, masJornadas };
  }, [obs]);

  /* Series de los mini-gráficos */
  const graf = useMemo(() => {
    const periods = ordenarPeriodos(
      agrupar,
      obs.map((o) => clavePeriodo(o.b, agrupar)),
    );
    let claves: string[];
    let splitFn: (o: Observacion) => string;
    if (separar === "brand") {
      const hay = new Set(obs.map((o) => o.b.m));
      claves = dom.brands.filter((b) => F.brands.has(b) && hay.has(b));
      splitFn = (o) => o.b.m;
    } else if (separar === "tipo") {
      const hay = new Set<string>(obs.map((o) => o.b.tipo));
      claves = dom.tipos.filter((t) => F.tipos.has(t) && hay.has(t));
      splitFn = (o) => o.b.tipo;
    } else {
      claves = ["Total"];
      splitFn = () => "Total";
    }
    const series: Serie[] = claves.map((k, i) => ({
      nombre: k,
      color:
        separar === "brand"
          ? (dom.brandColor[k] ?? COLOR_TOTAL)
          : separar === "tipo"
            ? (PALETA_TIPOS[i % PALETA_TIPOS.length] ?? COLOR_TOTAL)
            : COLOR_TOTAL,
    }));
    const g = group(obs, (o) => o.b.p + "|" + splitFn(o) + "|" + clavePeriodo(o.b, agrupar));
    const etiquetas = periods.map((k) => ({
      etiqueta: etiquetaPeriodo(agrupar, k, dom.weeks),
      titulo: tituloPeriodo(agrupar, k, dom.weeks),
    }));
    const minis: Mini[] = base.procs.map((p) => {
      const tot = base.gp.get(p);
      const puntos: Punto[] = periods.map((pp, j) => {
        const v: (number | null)[] = [];
        const sub: string[] = [];
        for (const k of claves) {
          const a = g.get(p + "|" + k + "|" + pp);
          v.push(prod(a, m));
          sub.push(a ? `${fJ(a.w)} jornadas · ${fN(a.ops.size)} operarios` : "");
        }
        const et = etiquetas[j] ?? { etiqueta: pp, titulo: pp };
        return { etiqueta: et.etiqueta, titulo: et.titulo, v, sub };
      });
      return { p, w: tot?.w ?? 0, total: prod(tot, m), puntos };
    });
    return { periods, series, minis };
  }, [obs, agrupar, separar, m, dom, F.brands, F.tipos, base]);

  const proceso =
    elegido && base.gp.has(elegido)
      ? elegido
      : procesoUrl && base.gp.has(procesoUrl)
        ? procesoUrl
        : base.masJornadas;

  /* Tabla de detalle */
  const detalle = useMemo(() => {
    if (!proceso) return null;
    const sub = obs.filter((o) => o.b.p === proceso);
    const gg = group(sub, (o) => clavePeriodo(o.b, agrupar));
    const tt = group(sub, () => 1).get(1);
    const filas = graf.periods
      .filter((k) => gg.has(k))
      .map((k) => ({ k, titulo: tituloPeriodo(agrupar, k, dom.weeks), a: gg.get(k) as Grupo }));
    return { filas, tt };
  }, [obs, proceso, agrupar, graf.periods, dom.weeks]);

  const elegir = useCallback(
    (p: string) => {
      setElegido(p);
      ir("evolucion", { proceso: p });
    },
    [ir],
  );

  if (!obs.length) return <SinJornadas />;
  const U = unidadProd(per);

  return (
    <div className="flex flex-col gap-6">
      <Tarjeta titulo="Evolución por proceso" hint={`productividad en ${U} · tocá un gráfico para ver su detalle`}>
        <div className="mb-4 flex flex-wrap items-end gap-x-6 gap-y-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Agrupar por</span>
            <Segmentado<Agrupar> ariaLabel="Agrupar por" opciones={AGRUPAR} valor={agrupar} onChange={setAgrupar} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Separar en líneas
            </span>
            <Segmentado<Separar> ariaLabel="Separar en líneas" opciones={SEPARAR} valor={separar} onChange={setSeparar} />
          </div>
          {graf.series.length > 1 && (
            <ul className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-1.5" aria-label="Leyenda">
              {graf.series.map((s) => (
                <li key={s.nombre} className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                  {s.nombre}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {graf.minis.map((mini) => (
            <MiniGrafico
              key={mini.p}
              mini={mini}
              series={graf.series}
              per={per}
              seleccionado={mini.p === proceso}
              onElegir={elegir}
            />
          ))}
        </div>
      </Tarjeta>

      {detalle && proceso && (
        <Tarjeta
          titulo={
            <>
              Detalle: <span className="text-blue-600 dark:text-blue-400">{proceso}</span>
            </>
          }
          hint={`la misma tabla dinámica del reporte, con los filtros de arriba · productividad en ${U}`}
          acciones={<CopiarTabla tablaId="tEvo" />}
        >
          <div className="overflow-x-auto">
            <table id="tEvo" className="w-full min-w-[980px] text-sm">
              <thead>
                <tr className="border-b border-border text-right text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-3 text-left">{COL_PERIODO[agrupar]}</th>
                  <th className="px-3 py-2">Jornadas</th>
                  <th className="px-3 py-2">Horas</th>
                  <th className="px-3 py-2">Operarios</th>
                  <th className="px-3 py-2">Unid. Ropa</th>
                  <th className="px-3 py-2">Unid. Shoes</th>
                  <th className="px-3 py-2">Unid. Materiales</th>
                  <th className="px-3 py-2">Prod. Ropa</th>
                  <th className="px-3 py-2">Prod. Shoes</th>
                  <th className="px-3 py-2">Prod. Materiales</th>
                  <th className="py-2 pl-3">Prod. total</th>
                </tr>
              </thead>
              <tbody>
                {detalle.filas.map((f) => (
                  <tr
                    key={f.k}
                    className="border-b border-border/60 text-right transition-colors duration-150 ease-out last:border-b-0 hover:bg-blue-500/5"
                  >
                    <td className="py-2 pr-3 text-left text-foreground">{f.titulo}</td>
                    {filaDetalle(f.a, per)}
                  </tr>
                ))}
              </tbody>
              {detalle.tt && (
                <tfoot>
                  <tr className="border-t-2 border-blue-500/40 bg-blue-500/5 text-right font-semibold">
                    <td className="py-2 pr-3 text-left text-foreground">Total general</td>
                    {filaDetalle(detalle.tt, per)}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </Tarjeta>
      )}
    </div>
  );
}
