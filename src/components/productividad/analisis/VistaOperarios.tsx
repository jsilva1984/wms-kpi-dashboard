"use client";

import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowDown, ArrowUp, X } from "lucide-react";

import { useAnalisis } from "@/components/productividad/analisis/AnalisisContext";
import { CopiarTabla, NUM, SinJornadas, Tarjeta } from "@/components/productividad/analisis/comunes";
import { fD, fDs, fJ, fN, fP, fPct, procSort, unidadProd } from "@/lib/productividad/analisis";
import {
  DOW,
  dateParts,
  group,
  measureOf,
  nameKey,
  prod,
  stats,
  type Estadisticas,
  type Grupo,
  type Medida,
} from "@/lib/productividad/core";
import { cn } from "@/lib/utils";

/**
 * Vista "Operarios" (port de `vOperarios` + `opDetail` + `scatterChart` del reporte):
 * productividad de cada operario en un proceso contra el promedio del equipo, con detalle
 * día a día y en todos sus procesos.
 */

const CAMPO =
  "h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground outline-none transition-colors duration-150 ease-out focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/30";
const NF = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
const NF1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const MONO_FONT = "var(--font-mono), ui-monospace, SFMono-Regular, monospace";
const TICK_STYLE = { fill: "var(--muted-foreground)", fontSize: 11, fontFamily: MONO_FONT };

type ClaveOrden = "n" | "w" | "u" | "prod" | "idx" | "p50" | "cv" | "last";

type FilaOp = {
  k: string;
  n: string;
  a: Grupo;
  st: Estadisticas | null;
  pr: number | null;
  idx: number | null;
  last: string;
};

const unidadesDe = (a: Grupo, m: Medida): number => measureOf(a, m);

function valorOrden(r: FilaOp, s: ClaveOrden, m: Medida): string | number {
  switch (s) {
    case "n":
      return r.n;
    case "w":
      return r.a.w;
    case "u":
      return unidadesDe(r.a, m);
    case "idx":
      return r.idx ?? -Infinity;
    case "p50":
      return r.st?.p50 ?? -Infinity;
    case "cv":
      return r.st?.cv ?? -Infinity;
    case "last":
      return r.last;
    default:
      return r.pr ?? -Infinity;
  }
}

/** Máximo del eje que se divide en 4 pasos redondos (como el reporte). */
function niceMax(v: number): number {
  if (!(v > 0)) return 4;
  const raw = v / 4;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  return Math.max(4, step * 4);
}
const shortN = (v: number): string => (v >= 10000 ? NF.format(Math.round(v / 1000)) + " mil" : NF.format(v));

/** Barra divergente centrada en 100 (azul arriba del equipo, rosa abajo). */
function BarraIndice({ idx, maxDev }: { idx: number | null; maxDev: number }) {
  if (idx == null) return <>–</>;
  const W = 110;
  const mid = W / 2;
  const d = Math.max(-1, Math.min(1, (idx - 100) / maxDev)) * (mid - 2);
  return (
    <span className="inline-flex items-center gap-2">
      <svg width={W} height={14} viewBox={`0 0 ${W} 14`} aria-hidden="true">
        <rect
          x={d >= 0 ? mid : mid + d}
          y={2}
          width={Math.max(1.5, Math.abs(d))}
          height={10}
          rx={2}
          fill={d >= 0 ? "#3B82F6" : "#F43F5E"}
        />
        <line x1={mid} x2={mid} y1={0} y2={14} stroke="var(--muted-foreground)" />
      </svg>
      <span className={cn(NUM, "min-w-[30px] text-right")}>{NF.format(Math.round(idx))}</span>
    </span>
  );
}

function ThOrden({
  k,
  children,
  orden,
  onOrden,
  alinear = "right",
  title,
}: {
  k: ClaveOrden;
  children: ReactNode;
  orden: { sort: ClaveOrden; dir: 1 | -1 };
  onOrden: (k: ClaveOrden) => void;
  alinear?: "left" | "right";
  title?: string;
}) {
  const activo = orden.sort === k;
  return (
    <th
      scope="col"
      title={title}
      aria-sort={activo ? (orden.dir > 0 ? "ascending" : "descending") : "none"}
      className={cn("px-2 py-2 font-medium whitespace-nowrap", alinear === "left" ? "text-left" : "text-right")}
    >
      <button
        type="button"
        onClick={() => onOrden(k)}
        className={cn(
          "inline-flex items-center gap-1 transition-colors duration-150 ease-out hover:text-foreground",
          activo && "text-blue-600 dark:text-blue-400",
        )}
      >
        {children}
        {activo &&
          (orden.dir > 0 ? (
            <ArrowUp className="h-3 w-3" strokeWidth={1.75} />
          ) : (
            <ArrowDown className="h-3 w-3" strokeWidth={1.75} />
          ))}
      </button>
    </th>
  );
}

export function VistaOperarios() {
  const { sel, names, filtrosCalculados } = useAnalisis();
  const m = filtrosCalculados.measure;
  const per = filtrosCalculados.per;
  const U = unidadProd(per);

  const [proc, setProc] = useState<string | null>(null);
  const [minJ, setMinJ] = useState(5);
  const [q, setQ] = useState("");
  const qDiferida = useDeferredValue(q);
  const [orden, setOrden] = useState<{ sort: ClaveOrden; dir: 1 | -1 }>({ sort: "prod", dir: -1 });
  const [elegido, setElegido] = useState<string | null>(null);
  const detalleRef = useRef<HTMLElement | null>(null);

  const gp = useMemo(() => group(sel.obs, (o) => o.b.p), [sel.obs]);
  const procs = useMemo(() => [...gp.keys()].sort(procSort), [gp]);
  const masJornadas = useMemo(
    () => procs.slice().sort((a, b) => (gp.get(b)?.w ?? 0) - (gp.get(a)?.w ?? 0))[0] ?? null,
    [procs, gp],
  );
  const procEf = proc && procs.includes(proc) ? proc : masJornadas;

  const team = procEf ? gp.get(procEf) : undefined;
  const teamP = prod(team, m);

  const porOperario = useMemo(
    () => (procEf ? group(sel.obs.filter((o) => o.b.p === procEf), (o) => o.b.k) : new Map<string, Grupo>()),
    [sel.obs, procEf],
  );

  const lista = useMemo(() => {
    let l: FilaOp[] = [...porOperario.entries()]
      .map(([k, a]) => {
        const pr = prod(a, m);
        let last = "";
        a.days.forEach((d) => {
          if (d > last) last = d;
        });
        return {
          k,
          n: names.get(k) ?? k,
          a,
          st: stats(a),
          pr,
          idx: teamP && pr != null ? (pr / teamP) * 100 : null,
          last,
        };
      })
      .filter((r) => r.a.w >= minJ);
    if (qDiferida) {
      const qk = nameKey(qDiferida);
      l = l.filter((r) => r.k.includes(qk));
    }
    l.sort((a, b) => {
      const x = valorOrden(a, orden.sort, m);
      const y = valorOrden(b, orden.sort, m);
      return (x < y ? -1 : x > y ? 1 : 0) * orden.dir;
    });
    return l;
  }, [porOperario, m, names, teamP, minJ, qDiferida, orden]);

  const maxDev = Math.max(50, ...lista.map((r) => Math.abs((r.idx ?? 100) - 100)));

  useEffect(() => {
    if (elegido) detalleRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [elegido]);

  if (!sel.obs.length || !procEf) return <SinJornadas />;

  const onOrden = (k: ClaveOrden) =>
    setOrden((o) => (o.sort === k ? { sort: k, dir: o.dir > 0 ? -1 : 1 } : { sort: k, dir: k === "n" ? 1 : -1 }));

  return (
    <div className="flex flex-col gap-4">
      <Tarjeta titulo="Operarios" hint={`productividad de cada operario en ${procEf}`}>
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Proceso
            <select
              className={cn(CAMPO, "min-w-[180px]")}
              value={procEf}
              onChange={(e) => {
                setProc(e.target.value);
                setElegido(null);
              }}
            >
              {procs.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Mínimo de jornadas
            <input
              type="number"
              min={0}
              className={cn(CAMPO, NUM, "w-24")}
              value={minJ}
              onChange={(e) => setMinJ(Math.max(0, Number(e.target.value) || 0))}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Buscar
            <input
              type="search"
              className={cn(CAMPO, "w-48")}
              value={q}
              placeholder="Nombre"
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <p className="ml-auto self-center text-xs text-muted-foreground">
            Promedio del equipo:{" "}
            <b className={cn(NUM, "text-sm text-blue-600 dark:text-blue-400")}>{fP(teamP, per)}</b> {U} ·{" "}
            <span className={NUM}>{lista.length}</span> operarios
          </p>
        </div>

        <div className="overflow-x-auto">
          <table id="tOps" className="w-full border-collapse text-sm">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <ThOrden k="n" orden={orden} onOrden={onOrden} alinear="left">
                  Operario
                </ThOrden>
                <ThOrden k="w" orden={orden} onOrden={onOrden}>
                  Jornadas
                </ThOrden>
                <ThOrden k="u" orden={orden} onOrden={onOrden}>
                  Unidades
                </ThOrden>
                <ThOrden k="prod" orden={orden} onOrden={onOrden}>
                  Productividad
                </ThOrden>
                <ThOrden k="idx" orden={orden} onOrden={onOrden}>
                  Índice vs. equipo
                </ThOrden>
                <ThOrden k="p50" orden={orden} onOrden={onOrden}>
                  Mediana diaria
                </ThOrden>
                <th scope="col" className="px-2 py-2 text-right font-medium whitespace-nowrap">
                  P25–P75
                </th>
                <ThOrden k="cv" orden={orden} onOrden={onOrden}>
                  Variabilidad
                </ThOrden>
                <ThOrden k="last" orden={orden} onOrden={onOrden}>
                  Última jornada
                </ThOrden>
              </tr>
            </thead>
            <tbody>
              {lista.length ? (
                lista.map((r) => (
                  <tr
                    key={r.k}
                    onClick={() => setElegido((s) => (s === r.k ? null : r.k))}
                    aria-selected={elegido === r.k}
                    className={cn(
                      "cursor-pointer border-b border-border/60 transition-colors duration-150 ease-out",
                      elegido === r.k ? "bg-blue-500/12" : "hover:bg-blue-500/5",
                    )}
                  >
                    <td className="px-2 py-1.5 text-left font-medium text-foreground">{r.n}</td>
                    <td className={cn(NUM, "px-2 py-1.5 text-right")}>{fJ(r.a.w)}</td>
                    <td className={cn(NUM, "px-2 py-1.5 text-right")}>{fN(unidadesDe(r.a, m))}</td>
                    <td className={cn(NUM, "px-2 py-1.5 text-right text-base font-semibold text-foreground")}>
                      {fP(r.pr, per)}
                    </td>
                    <td className="px-2 py-1.5 text-right" data-raw={r.idx == null ? "" : String(Math.round(r.idx))}>
                      <BarraIndice idx={r.idx} maxDev={maxDev} />
                    </td>
                    <td className={cn(NUM, "px-2 py-1.5 text-right")}>{fP(r.st?.p50, per)}</td>
                    <td className={cn(NUM, "px-2 py-1.5 text-right text-muted-foreground")}>
                      {r.st ? fP(r.st.p25, per) + "–" + fP(r.st.p75, per) : "–"}
                    </td>
                    <td
                      className={cn(NUM, "px-2 py-1.5 text-right")}
                      title="Coeficiente de variación de la productividad diaria"
                    >
                      {r.st && r.st.cv != null ? fPct(r.st.cv) : "–"}
                    </td>
                    <td className={cn(NUM, "px-2 py-1.5 text-right text-muted-foreground")}>{fD(r.last)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="px-2 py-4 text-left text-sm text-muted-foreground">
                    Nadie llega al mínimo de jornadas con estos filtros.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="text-xs text-muted-foreground">
            Índice 100 = promedio del equipo en {procEf}. Variabilidad: cuánto cambia su productividad de un día a
            otro (más bajo = más parejo).
          </p>
          <div className="ml-auto">
            <CopiarTabla tablaId="tOps" />
          </div>
        </div>
      </Tarjeta>

      {elegido && (
        <section ref={detalleRef}>
          <DetalleOperario
            k={elegido}
            proc={procEf}
            teamP={teamP}
            gp={gp}
            onCerrar={() => setElegido(null)}
          />
        </section>
      )}
    </div>
  );
}

/* ---------------- Detalle del operario ---------------- */

type Punto = { d: string; t: number; v: number; w: number; m: string };

function DetalleOperario({
  k,
  proc,
  teamP,
  gp,
  onCerrar,
}: {
  k: string;
  proc: string;
  teamP: number | null;
  gp: Map<string, Grupo>;
  onCerrar: () => void;
}) {
  const { sel, names, filtrosCalculados } = useAnalisis();
  const m = filtrosCalculados.measure;
  const per = filtrosCalculados.per;

  const { byP, pts } = useMemo(() => {
    const mine = sel.obs.filter((o) => o.b.k === k);
    const byP = group(mine, (o) => o.b.p);
    // productividad diaria en el proceso (sumando marcas del mismo día)
    const dmap = new Map<string, { u: number; w: number; den: number; m: Set<string> }>();
    for (const o of mine) {
      if (o.b.p !== proc) continue;
      let a = dmap.get(o.b.d);
      if (!a) {
        a = { u: 0, w: 0, den: 0, m: new Set() };
        dmap.set(o.b.d, a);
      }
      a.u += measureOf(o.b, m);
      a.w += o.w;
      a.den += o.den;
      a.m.add(o.b.m);
    }
    const pts: Punto[] = [...dmap.entries()]
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .map(([d, a]) => ({ d, t: Date.parse(d), v: a.den ? a.u / a.den : 0, w: a.w, m: [...a.m].join(", ") }));
    return { byP, pts };
  }, [sel.obs, k, proc, m]);

  return (
    <Tarjeta
      titulo={names.get(k) ?? k}
      hint="tocá otra fila para cambiar · tocá la misma para cerrar"
      acciones={
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar detalle"
          className="rounded-md p-1 text-muted-foreground transition-colors duration-150 ease-out hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" strokeWidth={1.75} />
        </button>
      }
      className="border-t-2 border-t-blue-500"
    >
      <div className="grid gap-6 [grid-template-columns:repeat(auto-fit,minmax(380px,1fr))]">
        <div>
          <h3 className="mb-1.5 text-sm font-semibold text-foreground">
            {per === "h" ? "Unidades por hora, día a día" : "Día a día"} en{" "}
            <span className="text-blue-600 dark:text-blue-400">{proc}</span>
          </h3>
          <div className="mb-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <i className="inline-block h-2.5 w-2.5 rounded-full bg-[#3B82F6]" />
              Su productividad diaria
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="inline-block h-0 w-4 border-t-2 border-dashed border-violet-500" />
              Promedio del equipo (<span className={NUM}>{fP(teamP, per)}</span>)
            </span>
          </div>
          <Dispersion pts={pts} teamP={teamP} per={per} />
        </div>
        <div>
          <h3 className="mb-1.5 text-sm font-semibold text-foreground">En todos sus procesos</h3>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="border-b border-border text-xs text-muted-foreground">
                <tr>
                  <th className="px-2 py-2 text-left font-medium">Proceso</th>
                  <th className="px-2 py-2 text-right font-medium">Jornadas</th>
                  <th className="px-2 py-2 text-right font-medium">Su prod.</th>
                  <th className="px-2 py-2 text-right font-medium">Equipo</th>
                  <th className="px-2 py-2 text-right font-medium">Índice</th>
                </tr>
              </thead>
              <tbody>
                {[...byP.keys()].sort(procSort).map((p) => {
                  const a = byP.get(p);
                  const pr = prod(a, m);
                  const tp = prod(gp.get(p), m);
                  const idx = tp && pr != null ? (pr / tp) * 100 : null;
                  return (
                    <tr key={p} className="border-b border-border/60">
                      <td className="px-2 py-1.5 text-left font-medium text-foreground">{p}</td>
                      <td className={cn(NUM, "px-2 py-1.5 text-right")}>{fJ(a?.w)}</td>
                      <td className={cn(NUM, "px-2 py-1.5 text-right font-semibold text-foreground")}>
                        {fP(pr, per)}
                      </td>
                      <td className={cn(NUM, "px-2 py-1.5 text-right text-muted-foreground")}>{fP(tp, per)}</td>
                      <td
                        className={cn(
                          NUM,
                          "px-2 py-1.5 text-right font-semibold",
                          idx == null
                            ? "text-muted-foreground"
                            : idx >= 100
                              ? "text-blue-600 dark:text-blue-400"
                              : "text-rose-600 dark:text-rose-400",
                        )}
                      >
                        {idx == null ? "–" : NF.format(Math.round(idx))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Tarjeta>
  );
}

/* ---------------- Gráfico de dispersión ---------------- */

type EntradaTooltip = { payload?: unknown };

function esPunto(x: unknown): x is Punto {
  return typeof x === "object" && x !== null && "d" in x && "v" in x && "w" in x;
}

function TooltipDispersion({
  active,
  payload,
  per,
}: {
  active?: boolean;
  payload?: ReadonlyArray<EntradaTooltip>;
  per: "j" | "h";
}) {
  const p = payload?.[0]?.payload;
  if (!active || !esPunto(p)) return null;
  return (
    <div className="min-w-[200px] rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-lg">
      <p className="mb-1.5 font-semibold text-foreground">
        {DOW[dateParts(p.d).dow]} <span className={NUM}>{fD(p.d)}</span> · {p.m}
      </p>
      <div className="flex items-center justify-between gap-4">
        <span className="text-muted-foreground">Productividad</span>
        <b className={cn(NUM, "text-blue-600 dark:text-blue-400")}>
          {fP(p.v, per)} {unidadProd(per)}
        </b>
      </div>
      {p.w < 0.999 && (
        <div className="mt-0.5 flex items-center justify-between gap-4">
          <span className="text-muted-foreground">Jornada asignada</span>
          <b className={cn(NUM, "text-amber-600 dark:text-amber-400")}>{NF1.format(p.w)}</b>
        </div>
      )}
    </div>
  );
}

function Dispersion({ pts, teamP, per }: { pts: Punto[]; teamP: number | null; per: "j" | "h" }) {
  const primero = pts[0];
  const ultimo = pts[pts.length - 1];
  if (!primero || !ultimo) {
    return <p className="text-sm text-muted-foreground">Sin jornadas en este proceso con los filtros actuales.</p>;
  }
  const t0 = primero.t;
  const span = Math.max(864e5, ultimo.t - t0);
  const ymax = niceMax(Math.max(teamP ?? 0, ...pts.map((p) => p.v)) * 1.05);
  const ticksX = Array.from({ length: 7 }, (_, i) => t0 + (span * i) / 6);
  const ticksY = Array.from({ length: 5 }, (_, i) => (ymax * i) / 4);

  return (
    <div className="h-[220px] w-full" role="img" aria-label="Productividad diaria del operario">
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            type="number"
            dataKey="t"
            domain={[t0, t0 + span]}
            ticks={ticksX}
            tickFormatter={(t: number) => fDs(new Date(t).toISOString().slice(0, 10))}
            tick={TICK_STYLE}
            tickLine={false}
            axisLine={{ stroke: "var(--border)" }}
          />
          <YAxis
            type="number"
            dataKey="v"
            domain={[0, ymax]}
            ticks={ticksY}
            tickFormatter={(v: number) => shortN(v)}
            tick={TICK_STYLE}
            tickLine={false}
            axisLine={false}
            width={48}
          />
          {teamP != null && teamP > 0 && (
            <ReferenceLine y={teamP} stroke="#8B5CF6" strokeWidth={1.5} strokeDasharray="5 4" />
          )}
          <Tooltip cursor={false} content={<TooltipDispersion per={per} />} />
          <Scatter data={pts} fill="#3B82F6" stroke="var(--card)" strokeWidth={1.5} animationDuration={300} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}
