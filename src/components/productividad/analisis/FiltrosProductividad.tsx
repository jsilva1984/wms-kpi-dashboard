"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Clock, Lock, RotateCcw, Search, SlidersHorizontal } from "lucide-react";

import {
  MEDIDAS,
  METODOS,
  PROCESOS_REPORTE,
  desdeMesesAtras,
  fD,
  fDs,
  fHs,
  fJ,
  fN,
  type EstadoFiltros,
} from "@/lib/productividad/analisis";
import { cleanName, dayHours, horasPorDia, nameKey, type Medida, type Metodo } from "@/lib/productividad/core";
import { cn } from "@/lib/utils";
import { HORARIO_DEFAULT, type DiaHorario, type Horario } from "@/schemas/productividad/productividad";

import { useAnalisis } from "./AnalisisContext";
import { resumenHorario } from "./ayudas";
import { NUM, Segmentado } from "./comunes";
import { useNavegacion } from "./navegacion";

/**
 * Barra de filtros del tablero (port de `buildFilters` del reporte): período, marcas, procesos,
 * tipo de artículo, jornadas que cuentan, unidades, productividad por jornada/hora + horario,
 * ajustes (limpieza, semanas y operarios excluidos) y Restablecer.
 */

type Preset = "all" | "lm" | "l3" | "l6" | "custom";
type Panel = "procs" | "horario" | "ajustes";

const PRESETS: readonly (readonly [Preset, string])[] = [
  ["all", "Todo"],
  ["lm", "Último mes"],
  ["l3", "Últimos 3 meses"],
  ["l6", "Últimos 6 meses"],
  ["custom", "Personalizado"],
];
const MESES_PRESET: Record<Exclude<Preset, "all" | "custom">, number> = { lm: 1, l3: 3, l6: 6 };
const MAX_PROCS: readonly (readonly [number, string])[] = [
  [1, "1 proceso en el día"],
  [2, "hasta 2 procesos"],
  [3, "hasta 3 procesos"],
  [99, "cualquier cantidad"],
];
const DIAS_LARGOS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"] as const;
/** Orden de edición del horario: lunes a domingo. */
const DIAS_EDICION = [1, 2, 3, 4, 5, 6, 0] as const;

const CONTROL =
  "h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 disabled:cursor-not-allowed disabled:opacity-50";
const BOTON =
  "inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors duration-150 ease-out hover:border-blue-500/50 hover:bg-blue-500/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60";
const BOTON_CHICO =
  "inline-flex items-center rounded-md border border-border px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors duration-150 ease-out hover:border-blue-500/50 hover:text-foreground disabled:opacity-50";

function toggle<T>(s: ReadonlySet<T>, v: T): Set<T> {
  const n = new Set(s);
  if (n.has(v)) n.delete(v);
  else n.add(v);
  return n;
}

/* ---------------- Grupo con etiqueta ---------------- */

function Grupo({ etiqueta, htmlFor, children }: { etiqueta: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {etiqueta}
        </label>
      ) : (
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{etiqueta}</span>
      )}
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

/* ---------------- Desplegable ---------------- */

function Desplegable({
  abierto,
  onToggle,
  onCerrar,
  boton,
  children,
  alinear = "izquierda",
  className,
}: {
  abierto: boolean;
  onToggle: () => void;
  onCerrar: () => void;
  boton: ReactNode;
  children: ReactNode;
  alinear?: "izquierda" | "derecha";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const panelId = useId();
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) onCerrar();
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCerrar();
    };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [abierto, onCerrar]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        className={cn(BOTON, abierto && "border-blue-500/60 bg-blue-500/10")}
        aria-haspopup="true"
        aria-expanded={abierto}
        aria-controls={panelId}
        onClick={onToggle}
      >
        {boton}
        <ChevronDown
          className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform duration-150 ease-out", abierto && "rotate-180")}
          strokeWidth={1.75}
        />
      </button>
      {abierto && (
        <div
          id={panelId}
          className={cn(
            "absolute top-full z-40 mt-1.5 max-h-[70vh] overflow-auto rounded-xl border border-border bg-card p-3 shadow-xl",
            alinear === "derecha" ? "right-0" : "left-0",
            className,
          )}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/* ---------------- Barra ---------------- */

export function FiltrosProductividad() {
  const { dom, filtros: F, setFiltros, resetFiltros, sel, config, horas } = useAnalisis();
  const { ir } = useNavegacion();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [forzarCustom, setForzarCustom] = useState(false);
  const idPreset = useId();
  const idMetodo = useId();

  const set = <K extends keyof EstadoFiltros>(k: K, v: EstadoFiltros[K]) => setFiltros((f) => ({ ...f, [k]: v }));
  const cerrar = useCallback(() => setPanel(null), []);
  const alternar = (p: Panel) => setPanel((a) => (a === p ? null : p));

  /* Período */
  const dmin = dom.dmin ?? "";
  const dmax = dom.dmax ?? "";
  const presetDerivado: Preset = useMemo(() => {
    if (F.to !== dmax) return "custom";
    if (F.from === dmin) return "all";
    for (const [k, n] of Object.entries(MESES_PRESET) as [keyof typeof MESES_PRESET, number][]) {
      if (F.from === desdeMesesAtras(dmax, n, dmin)) return k;
    }
    return "custom";
  }, [F.from, F.to, dmin, dmax]);
  const preset: Preset = forzarCustom ? "custom" : presetDerivado;
  const elegirPreset = (v: Preset) => {
    if (v === "custom") {
      setForzarCustom(true);
      return;
    }
    setForzarCustom(false);
    setFiltros((f) => ({ ...f, from: v === "all" ? dmin : desdeMesesAtras(dmax, MESES_PRESET[v], dmin), to: dmax }));
  };

  /* Procesos */
  const agrupacionDe = (p: string) =>
    config.agrupaciones.find((g) => g.on && cleanName(g.name).toUpperCase() === p && g.procs.length > 1);
  const etiquetaProcs =
    F.procs.size === dom.procs.length ? `Todos (${dom.procs.length})` : `${F.procs.size} de ${dom.procs.length}`;

  /* Ajustes */
  const extras = (F.minUnits > 0 ? 1 : 0) + (F.outliers ? 1 : 0) + F.exWeeks.size + F.exOps.size;

  /* Estado */
  const analizadas = useMemo(() => sel.obs.reduce((a, o) => a + o.w, 0), [sel.obs]);

  return (
    <section
      aria-label="Filtros"
      className="rounded-xl border border-border/70 border-l-4 border-l-blue-500 bg-card p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-end gap-x-5 gap-y-4">
        {/* Período */}
        <Grupo etiqueta="Período" htmlFor={idPreset}>
          <select id={idPreset} className={CONTROL} value={preset} onChange={(e) => elegirPreset(e.target.value as Preset)}>
            {PRESETS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <input
            type="date"
            aria-label="Desde"
            className={cn(CONTROL, NUM)}
            min={dmin}
            max={dmax}
            value={F.from}
            onChange={(e) => {
              setForzarCustom(true);
              set("from", e.target.value || dmin);
            }}
          />
          <input
            type="date"
            aria-label="Hasta"
            className={cn(CONTROL, NUM)}
            min={dmin}
            max={dmax}
            value={F.to}
            onChange={(e) => {
              setForzarCustom(true);
              set("to", e.target.value || dmax);
            }}
          />
        </Grupo>

        {/* Marcas */}
        <Grupo etiqueta="Marcas">
          {dom.brands.map((b) => {
            const on = F.brands.has(b);
            const c = dom.brandColor[b] ?? "#3B82F6";
            return (
              <button
                key={b}
                type="button"
                aria-pressed={on}
                onClick={() => set("brands", toggle(F.brands, b))}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors duration-150 ease-out",
                  on ? "text-foreground" : "border-border text-muted-foreground opacity-70 hover:opacity-100",
                )}
                style={on ? { borderColor: c, backgroundColor: `color-mix(in srgb, ${c} 16%, transparent)` } : undefined}
              >
                <span
                  aria-hidden
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: on ? c : "transparent", boxShadow: `inset 0 0 0 1.5px ${c}` }}
                />
                {b}
              </button>
            );
          })}
        </Grupo>

        {/* Procesos */}
        <Grupo etiqueta="Procesos">
          <Desplegable
            abierto={panel === "procs"}
            onToggle={() => alternar("procs")}
            onCerrar={cerrar}
            boton={<span className={NUM}>{etiquetaProcs}</span>}
            className="w-[340px]"
          >
            <div className="mb-2 flex flex-wrap gap-1.5">
              <button type="button" className={BOTON_CHICO} onClick={() => set("procs", new Set(dom.procs))}>
                Todos
              </button>
              <button type="button" className={BOTON_CHICO} onClick={() => set("procs", new Set())}>
                Ninguno
              </button>
              <button
                type="button"
                className={BOTON_CHICO}
                title="Picking y finishing de ECOM y REPO, y carga inicial"
                onClick={() => set("procs", new Set(PROCESOS_REPORTE.filter((p) => dom.procs.includes(p))))}
              >
                Los 5 del reporte
              </button>
            </div>
            <ul className="flex flex-col">
              {dom.procs.map((p) => {
                const g = agrupacionDe(p);
                return (
                  <li key={p}>
                    <label className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-muted/60">
                      <input
                        type="checkbox"
                        className="accent-blue-600"
                        checked={F.procs.has(p)}
                        onChange={() => set("procs", toggle(F.procs, p))}
                      />
                      <span className="text-foreground">
                        {p}
                        {g && (
                          <span className="ml-1 text-[11px] text-muted-foreground">
                            ({g.procs.join(" + ").toLowerCase()})
                          </span>
                        )}
                      </span>
                      <small className={cn(NUM, "ml-auto text-[11px] text-muted-foreground")}>{fN(dom.pc.get(p) ?? 0)}</small>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="mt-2 border-t border-border pt-2">
              <button
                type="button"
                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                onClick={() => {
                  cerrar();
                  ir("datos");
                }}
              >
                Agrupar procesos…
              </button>
            </div>
          </Desplegable>
        </Grupo>

        {/* Tipo de artículo */}
        <Grupo etiqueta="Tipo de artículo">
          {dom.tipos.map((t) => {
            const on = F.tipos.has(t);
            return (
              <button
                key={t}
                type="button"
                aria-pressed={on}
                onClick={() => set("tipos", toggle(F.tipos, t))}
                className={cn(
                  "inline-flex h-8 items-center rounded-full border px-2.5 text-xs font-medium transition-colors duration-150 ease-out",
                  on
                    ? "border-violet-500/70 bg-violet-500/15 text-violet-700 dark:text-violet-300"
                    : "border-border text-muted-foreground opacity-70 hover:opacity-100",
                )}
              >
                {t}
              </button>
            );
          })}
        </Grupo>

        {/* Jornadas que cuentan */}
        <Grupo etiqueta="Jornadas que cuentan" htmlFor={idMetodo}>
          <select
            id={idMetodo}
            className={CONTROL}
            value={F.method}
            onChange={(e) => set("method", e.target.value as Metodo)}
          >
            {(Object.entries(METODOS) as [Metodo, { label: string }][]).map(([k, m]) => (
              <option key={k} value={k}>
                {m.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Procesos por día"
            className={CONTROL}
            value={F.maxProcs}
            disabled={F.method === "prorrateo"}
            onChange={(e) => set("maxProcs", Number(e.target.value))}
          >
            {MAX_PROCS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Grupo>

        {/* Unidades */}
        <Grupo etiqueta="Unidades">
          <Segmentado<Medida>
            ariaLabel="Unidades"
            opciones={Object.entries(MEDIDAS) as [Medida, string][]}
            valor={F.measure}
            onChange={(v) => set("measure", v)}
          />
        </Grupo>

        {/* Productividad por */}
        <Grupo etiqueta="Productividad por">
          <Segmentado<"j" | "h">
            ariaLabel="Productividad por"
            opciones={[
              ["j", "Jornada"],
              ["h", "Hora"],
            ]}
            valor={F.per}
            onChange={(v) => set("per", v)}
          />
          <Desplegable
            abierto={panel === "horario"}
            onToggle={() => alternar("horario")}
            onCerrar={cerrar}
            boton={
              <>
                <Clock className="h-3.5 w-3.5 text-amber-500" strokeWidth={1.75} />
                <span>
                  Horario · <span className={NUM}>{resumenHorario(horas)}</span>
                </span>
              </>
            }
            className="w-[min(620px,92vw)]"
          >
            <PanelHorario />
          </Desplegable>
        </Grupo>

        {/* Ajustes */}
        <Grupo etiqueta="Más">
          <Desplegable
            abierto={panel === "ajustes"}
            onToggle={() => alternar("ajustes")}
            onCerrar={cerrar}
            alinear="derecha"
            boton={
              <>
                <SlidersHorizontal className="h-3.5 w-3.5 text-violet-500" strokeWidth={1.75} />
                <span>
                  Ajustes{extras > 0 && <span className={cn(NUM, "ml-1 text-violet-600 dark:text-violet-400")}>({extras})</span>}
                </span>
              </>
            }
            className="w-[340px]"
          >
            <PanelAjustes />
          </Desplegable>
        </Grupo>

        <button
          type="button"
          className={cn(BOTON, "text-muted-foreground hover:text-foreground")}
          onClick={() => {
            setForzarCustom(false);
            cerrar();
            resetFiltros();
          }}
        >
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
          Restablecer
        </button>
      </div>

      <p className="mt-3 border-t border-border/70 pt-2.5 text-xs text-muted-foreground" aria-live="polite">
        <b className={cn(NUM, "text-sm text-blue-600 dark:text-blue-400")}>{fJ(analizadas)}</b> jornadas analizadas de{" "}
        <span className={cn(NUM, "text-foreground")}>{fN(sel.regDays)}</span> registradas
        {F.from && F.to && (
          <span className="ml-2 hidden sm:inline">
            · <span className={NUM}>{fD(F.from)}</span> – <span className={NUM}>{fD(F.to)}</span>
          </span>
        )}
      </p>
    </section>
  );
}

/* ---------------- Panel: horario ---------------- */

function PanelHorario() {
  const { config, puedeConfigurar, guardarConfig, guardandoConfig } = useAnalisis();
  const [borrador, setBorrador] = useState<Horario | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const h = borrador ?? config.horario;
  const ref = useMemo(() => horasPorDia(h.days, h.pausa), [h]);
  const soloLectura = !puedeConfigurar;

  const editar = (cambio: (x: Horario) => Horario) => {
    setGuardado(false);
    setError(null);
    setBorrador((b) => cambio(b ?? config.horario));
  };
  const setDia = (i: number, campo: keyof DiaHorario, valor: string) =>
    editar((x) => ({ ...x, days: x.days.map((d, j) => (j === i ? { ...d, [campo]: valor } : d)) }));

  const guardar = async () => {
    if (!borrador) return;
    setError(null);
    try {
      await guardarConfig({ ...config, horario: borrador });
      setBorrador(null);
      setGuardado(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar el horario.");
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h4 className="text-sm font-semibold text-foreground">Horario de trabajo</h4>
        <span className="text-[11px] text-muted-foreground">común para todos</span>
        {soloLectura && (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
            <Lock className="h-3 w-3" strokeWidth={1.75} />
            Lo configura un administrador
          </span>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[11px] text-muted-foreground">
              <th className="py-1 pr-2 font-medium">Día</th>
              <th className="py-1 pr-2 font-medium">Entrada</th>
              <th className="py-1 pr-2 font-medium">Salida</th>
              <th className="py-1 pr-2 font-medium">Almuerzo desde</th>
              <th className="py-1 pr-2 font-medium">hasta</th>
              <th className="py-1 text-right font-medium">Horas</th>
            </tr>
          </thead>
          <tbody>
            {DIAS_EDICION.map((i) => {
              const d = h.days[i] ?? { in: "", out: "", lIn: "", lOut: "" };
              const propias = dayHours(d, h.pausa);
              const nombre = DIAS_LARGOS[i];
              return (
                <tr key={i} className="border-t border-border/60">
                  <td className="py-1 pr-2 font-semibold text-foreground">{nombre}</td>
                  {(
                    [
                      ["in", "Entrada"],
                      ["out", "Salida"],
                      ["lIn", "Inicio almuerzo"],
                      ["lOut", "Fin almuerzo"],
                    ] as const
                  ).map(([campo, etq]) => (
                    <td key={campo} className="py-1 pr-2">
                      <input
                        type="time"
                        aria-label={`${etq} ${nombre}`}
                        className={cn(CONTROL, NUM, "h-7 w-[6.5rem]")}
                        value={d[campo]}
                        disabled={soloLectura}
                        onChange={(e) => setDia(i, campo, e.target.value)}
                      />
                    </td>
                  ))}
                  <td className={cn(NUM, "py-1 text-right")}>
                    {propias ? (
                      <span className="font-semibold text-foreground">{fHs(propias)}</span>
                    ) : (
                      <span className="text-muted-foreground" title="Sin horario válido: usa el del lunes">
                        {fHs(ref[i] ?? 0)}*
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          Otras pausas por día
          <input
            type="number"
            min={0}
            max={600}
            step={5}
            className={cn(CONTROL, NUM, "h-7 w-16")}
            value={h.pausa}
            disabled={soloLectura}
            onChange={(e) => {
              const v = Math.min(600, Math.max(0, Math.round(Number(e.target.value) || 0)));
              editar((x) => ({ ...x, pausa: v }));
            }}
          />
          min
        </label>
        {!soloLectura && (
          <>
            <button
              type="button"
              className={BOTON_CHICO}
              onClick={() =>
                editar((x) => ({ ...x, days: x.days.map((d, j) => (j >= 2 && j <= 5 ? { ...(x.days[1] ?? d) } : d)) }))
              }
            >
              Copiar lunes a mar–vie
            </button>
            <button type="button" className={BOTON_CHICO} onClick={() => editar(() => HORARIO_DEFAULT)}>
              Volver al horario base
            </button>
          </>
        )}
      </div>
      <p className="max-w-[560px] text-[11px] leading-relaxed text-muted-foreground">
        Horas productivas = salida − entrada − almuerzo − otras pausas. Para dejar un día sin almuerzo, borrá los dos
        horarios. Si hay jornadas en un día sin horario válido, se usa el del lunes. El WMS informa solo la fecha de cada
        movimiento, no la hora, así que la productividad por hora sale de este horario teórico.
      </p>
      {!soloLectura && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {borrador && <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">Cambios sin guardar</span>}
          {guardado && !borrador && (
            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">Horario guardado para todos</span>
          )}
          {error && <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">{error}</span>}
          <div className="ml-auto flex gap-2">
            {borrador && (
              <button type="button" className={BOTON_CHICO} disabled={guardandoConfig} onClick={() => setBorrador(null)}>
                Descartar
              </button>
            )}
            <button
              type="button"
              disabled={!borrador || guardandoConfig}
              onClick={() => void guardar()}
              className="inline-flex h-8 items-center rounded-md bg-blue-600 px-3 text-xs font-semibold text-white shadow-sm transition-colors duration-150 ease-out hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {guardandoConfig ? "Guardando…" : "Guardar para todos"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Panel: ajustes ---------------- */

function PanelAjustes() {
  const { dom, filtros: F, setFiltros } = useAnalisis();
  const [q, setQ] = useState("");
  const idMin = useId();
  const qk = nameKey(q);
  const ops = useMemo(() => (qk ? dom.ops.filter(([k]) => k.includes(qk)) : dom.ops), [dom.ops, qk]);

  return (
    <div className="flex flex-col gap-3 text-xs">
      <section className="flex flex-col gap-1.5">
        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Limpieza</h4>
        <label htmlFor={idMin} className="flex items-center gap-2 text-foreground">
          Mínimo de unidades por jornada
          <input
            id={idMin}
            type="number"
            min={0}
            step={1}
            className={cn(CONTROL, NUM, "ml-auto h-7 w-20")}
            value={F.minUnits}
            onChange={(e) => {
              const v = Math.max(0, Number(e.target.value) || 0);
              setFiltros((f) => ({ ...f, minUnits: v }));
            }}
          />
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-foreground">
          <input
            type="checkbox"
            className="accent-blue-600"
            checked={F.outliers}
            onChange={(e) => {
              const v = e.target.checked;
              setFiltros((f) => ({ ...f, outliers: v }));
            }}
          />
          Excluir jornadas atípicas (rango intercuartil, por proceso)
        </label>
      </section>

      <section className="flex flex-col gap-1.5 border-t border-border pt-3">
        <div className="flex items-center gap-2">
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Semanas excluidas</h4>
          <button
            type="button"
            className={cn(BOTON_CHICO, "ml-auto")}
            disabled={F.exWeeks.size === 0}
            onClick={() => setFiltros((f) => ({ ...f, exWeeks: new Set() }))}
          >
            Incluir todas
          </button>
        </div>
        <ul className="grid max-h-48 grid-cols-2 gap-x-3 overflow-auto">
          {dom.weeks.map((w) => (
            <li key={w.k}>
              <label className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 hover:bg-muted/60">
                <input
                  type="checkbox"
                  className="accent-blue-600"
                  checked={!F.exWeeks.has(w.k)}
                  onChange={() => setFiltros((f) => ({ ...f, exWeeks: toggle(f.exWeeks, w.k) }))}
                />
                <span className={cn(NUM, "text-foreground")}>
                  S{w.k.slice(-2)} · {fDs(w.s)}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-1.5 border-t border-border pt-3">
        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Operarios excluidos
          {F.exOps.size > 0 && <span className={cn(NUM, "ml-1 text-violet-600 dark:text-violet-400")}>({F.exOps.size})</span>}
        </h4>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            strokeWidth={1.75}
          />
          <input
            type="search"
            aria-label="Buscar operario"
            placeholder="Buscar operario"
            className={cn(CONTROL, "w-full pl-7")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <ul className="max-h-56 overflow-auto">
          {ops.map(([k, n]) => (
            <li key={k}>
              <label className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 hover:bg-muted/60">
                <input
                  type="checkbox"
                  className="accent-blue-600"
                  checked={!F.exOps.has(k)}
                  onChange={() => setFiltros((f) => ({ ...f, exOps: toggle(f.exOps, k) }))}
                />
                <span className="text-foreground">{n}</span>
              </label>
            </li>
          ))}
          {ops.length === 0 && <li className="px-1 py-1 text-muted-foreground">Ningún operario coincide.</li>}
        </ul>
      </section>
    </div>
  );
}
