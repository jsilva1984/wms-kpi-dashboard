"use client";

import { useMemo, useState } from "react";
import { Check, Loader2, Lock, Plus, Save, Trash2, TriangleAlert } from "lucide-react";

import { useAnalisis } from "@/components/productividad/analisis/AnalisisContext";
import { CopiarTabla, NUM, Tarjeta } from "@/components/productividad/analisis/comunes";
import { CoberturaProductividad } from "@/components/productividad/CoberturaProductividad";
import { ImportarExcelProductividadDialog } from "@/components/productividad/ImportarExcelProductividadDialog";
import { fD, procSort, UNIDADES_MAX_JORNADA } from "@/lib/productividad/analisis";
import { cleanName, titleCase } from "@/lib/productividad/core";
import { cn } from "@/lib/utils";
import { AgrupacionSchema, type Agrupacion } from "@/schemas/productividad/productividad";

/**
 * Vista "Datos y método" (port de `vDatos` + `renderGroups` del reporte): agrupaciones de
 * procesos (configuración común), datos cargados y cómo se calcula.
 */

const MAX_AGRUPACIONES = 20;
const NF = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
const CAMPO =
  "h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground outline-none transition-colors duration-150 ease-out focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-70";

export function VistaDatos() {
  return (
    <div className="flex flex-col gap-4">
      <AgruparProcesos />
      <CoberturaProductividad acciones={<ImportarExcelProductividadDialog />} />
      <JornadasExcluidas />
      <ComoSeCalcula />
    </div>
  );
}

/* ---------------- Agrupar procesos ---------------- */

type EstadoGuardado = { tipo: "idle" } | { tipo: "ok" } | { tipo: "error"; mensaje: string };

function AgruparProcesos() {
  const { base, config, puedeConfigurar, guardarConfig, guardandoConfig } = useAnalisis();

  // Borrador local; se re-sincroniza si cambia la configuración guardada (por contenido).
  const firmaConfig = JSON.stringify(config.agrupaciones);
  const [fuente, setFuente] = useState(firmaConfig);
  const [borrador, setBorrador] = useState<Agrupacion[]>(config.agrupaciones);
  const [estado, setEstado] = useState<EstadoGuardado>({ tipo: "idle" });
  if (fuente !== firmaConfig) {
    setFuente(firmaConfig);
    setBorrador(config.agrupaciones);
  }

  // Procesos crudos del WMS: los originales de cada fila de la base (sin agrupar).
  const procesosWms = useMemo(() => {
    const cnt = new Map<string, number>();
    for (const b of base) {
      for (const p of b.orig.split(" + ")) if (p) cnt.set(p, (cnt.get(p) ?? 0) + 1);
    }
    return cnt;
  }, [base]);
  const procs = useMemo(() => {
    const s = new Set(procesosWms.keys());
    for (const g of borrador) for (const p of g.procs) s.add(p);
    return [...s].sort(procSort);
  }, [procesosWms, borrador]);

  const editable = puedeConfigurar;
  const sucio = JSON.stringify(borrador) !== firmaConfig;

  const cambiar = (i: number, f: (g: Agrupacion, todas: Agrupacion[]) => Agrupacion) => {
    setEstado({ tipo: "idle" });
    setBorrador((prev) => prev.map((g, j) => (j === i ? f(g, prev) : g)));
  };

  const activar = (i: number, on: boolean) =>
    cambiar(i, (g, todas) => ({
      ...g,
      on,
      // Al activar, suelta los procesos que ya usa otra agrupación activa (como el reporte).
      procs: on ? g.procs.filter((p) => !todas.some((o) => o !== g && o.on && o.procs.includes(p))) : g.procs,
    }));

  const agregar = () => {
    setEstado({ tipo: "idle" });
    setBorrador((prev) =>
      prev.length >= MAX_AGRUPACIONES
        ? prev
        : [...prev, { id: "g" + Date.now(), name: "NUEVO PROCESO", procs: [], on: true, comb: "sum" }],
    );
  };
  const quitar = (i: number) => {
    setEstado({ tipo: "idle" });
    setBorrador((prev) => prev.filter((_, j) => j !== i));
  };

  const guardar = async () => {
    const normalizadas: Agrupacion[] = [];
    for (const g of borrador) {
      const r = AgrupacionSchema.safeParse({ ...g, name: cleanName(g.name).toUpperCase() || "GRUPO" });
      if (!r.success) {
        setEstado({
          tipo: "error",
          mensaje: `La agrupación «${g.name || "sin nombre"}» no es válida: ${r.error.issues[0]?.message ?? "revisá los datos"}.`,
        });
        return;
      }
      normalizadas.push(r.data);
    }
    if (normalizadas.length > MAX_AGRUPACIONES) {
      setEstado({ tipo: "error", mensaje: `Como máximo ${MAX_AGRUPACIONES} agrupaciones.` });
      return;
    }
    try {
      await guardarConfig({ ...config, agrupaciones: normalizadas });
      setBorrador(normalizadas);
      setEstado({ tipo: "ok" });
    } catch (e) {
      setEstado({ tipo: "error", mensaje: e instanceof Error ? e.message : "No se pudo guardar." });
    }
  };

  return (
    <Tarjeta
      titulo="Agrupar procesos"
      hint="para procesos que el WMS baja separados pero que en el depósito son uno solo"
      acciones={
        editable ? (
          <>
            <button
              type="button"
              onClick={agregar}
              disabled={borrador.length >= MAX_AGRUPACIONES}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-foreground transition-colors duration-150 ease-out hover:bg-muted disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5 text-blue-500" strokeWidth={1.75} />
              Agregar agrupación
            </button>
            <button
              type="button"
              onClick={() => void guardar()}
              disabled={!sucio || guardandoConfig}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white shadow-sm transition-colors duration-150 ease-out hover:bg-blue-500 disabled:opacity-50"
            >
              {guardandoConfig ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
              ) : (
                <Save className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
              {guardandoConfig ? "Guardando…" : "Guardar para todos"}
            </button>
          </>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
            <Lock className="h-3 w-3" strokeWidth={1.75} />
            Lo configura un administrador
          </span>
        )
      }
    >
      {estado.tipo !== "idle" && (
        <div
          role="status"
          className={cn(
            "mb-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs",
            estado.tipo === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
          )}
        >
          {estado.tipo === "ok" ? (
            <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
          ) : (
            <TriangleAlert className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
          {estado.tipo === "ok"
            ? "Agrupaciones guardadas: el análisis ya las usa para todos."
            : estado.mensaje}
        </div>
      )}
      {editable && sucio && estado.tipo === "idle" && (
        <p className="mb-3 text-xs font-medium text-amber-700 dark:text-amber-300">
          Hay cambios sin guardar. Se aplican al análisis cuando tocás «Guardar para todos».
        </p>
      )}

      <div className="flex flex-col gap-3">
        {borrador.length ? (
          borrador.map((g, i) => {
            const usadoPor = (p: string) => borrador.find((o) => o.on && o.procs.includes(p));
            return (
              <div
                key={g.id}
                className={cn(
                  "rounded-lg border p-3 transition-opacity duration-150 ease-out",
                  g.on ? "border-blue-500/40 bg-blue-500/[0.04]" : "border-border opacity-70",
                )}
              >
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-sm text-foreground">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-blue-600"
                      checked={g.on}
                      disabled={!editable}
                      onChange={(e) => activar(i, e.target.checked)}
                    />
                    Activa
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    Nombre
                    <input
                      type="text"
                      className={cn(CAMPO, "w-48 font-semibold uppercase")}
                      value={g.name}
                      maxLength={60}
                      disabled={!editable}
                      onChange={(e) => cambiar(i, (x) => ({ ...x, name: e.target.value }))}
                      onBlur={(e) =>
                        cambiar(i, (x) => ({ ...x, name: cleanName(e.target.value).toUpperCase() || "GRUPO" }))
                      }
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                    Unidades
                    <select
                      className={CAMPO}
                      value={g.comb}
                      disabled={!editable}
                      onChange={(e) =>
                        cambiar(i, (x) => ({ ...x, comb: e.target.value === "max" ? "max" : "sum" }))
                      }
                    >
                      <option value="sum">Sumar los procesos</option>
                      <option value="max">Tomar el mayor (misma prenda en los dos pasos)</option>
                    </select>
                  </label>
                  {editable && (
                    <button
                      type="button"
                      onClick={() => quitar(i)}
                      className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-rose-600 transition-colors duration-150 ease-out hover:bg-rose-500/10 dark:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Quitar
                    </button>
                  )}
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {procs.map((p) => {
                    const ub = usadoPor(p);
                    const ocupado = g.on && ub !== undefined && ub !== g;
                    const marcado = g.procs.includes(p);
                    const n = procesosWms.get(p) ?? 0;
                    return (
                      <label
                        key={p}
                        title={ocupado && ub ? `Ya está en la agrupación ${ub.name}` : undefined}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs transition-colors duration-150 ease-out",
                          marcado
                            ? "border-blue-500/50 bg-blue-500/15 text-blue-700 dark:text-blue-300"
                            : "border-border text-muted-foreground",
                          ocupado || !editable ? "cursor-not-allowed" : "cursor-pointer hover:border-blue-500/40",
                          ocupado && "opacity-45",
                        )}
                      >
                        <input
                          type="checkbox"
                          className="h-3.5 w-3.5 accent-blue-600"
                          checked={marcado}
                          disabled={!editable || ocupado}
                          onChange={(e) =>
                            cambiar(i, (x) => ({
                              ...x,
                              procs: e.target.checked ? [...x.procs, p] : x.procs.filter((y) => y !== p),
                            }))
                          }
                        />
                        {p}
                        <span className={cn(NUM, "text-[10px] opacity-70")}>{n ? n.toLocaleString("es-AR") : "sin datos"}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })
        ) : (
          <p className="text-sm text-muted-foreground">
            No hay agrupaciones. Los procesos se analizan tal como vienen del WMS.
          </p>
        )}
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        Al agrupar, si un operario hizo varios de esos procesos en el mismo día, cuenta como un solo proceso: así esos
        días entran como jornadas dedicadas. Cada fila conserva el proceso original del WMS. Es una configuración común:
        vale para todos los usuarios del tablero.
      </p>
    </Tarjeta>
  );
}

/* ---------------- Cantidades imposibles ---------------- */

/** Jornadas que el análisis deja afuera porque el WMS registró cantidades imposibles. */
function JornadasExcluidas() {
  const { excluidas } = useAnalisis();
  if (excluidas.length === 0) return null;
  return (
    <Tarjeta
      titulo="Jornadas excluidas por cantidades imposibles"
      hint={`más de ${NF.format(UNIDADES_MAX_JORNADA)} unidades de una persona en un proceso en un día`}
      acciones={<CopiarTabla tablaId="tExcluidas" />}
    >
      <p className="mb-3 text-xs text-muted-foreground">
        Son errores de registro del WMS: no entran en ningún cálculo del tablero. Los datos guardados no se modifican.
      </p>
      <div className="overflow-x-auto">
        <table id="tExcluidas" className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              <th className="px-3 py-1.5">Fecha</th>
              <th className="px-3 py-1.5">Operario</th>
              <th className="px-3 py-1.5">Proceso</th>
              <th className="px-3 py-1.5 text-right">Unidades</th>
            </tr>
          </thead>
          <tbody>
            {excluidas.map((e) => (
              <tr key={e.n + e.d + e.p} className="border-b border-border/60 last:border-0">
                <td className={cn(NUM, "px-3 py-1.5")}>{fD(e.d)}</td>
                <td className="px-3 py-1.5">{titleCase(e.n)}</td>
                <td className="px-3 py-1.5">{e.p}</td>
                <td className={cn(NUM, "px-3 py-1.5 text-right font-semibold text-rose-600 dark:text-rose-400")} data-raw={e.u}>
                  {NF.format(e.u)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Tarjeta>
  );
}

/* ---------------- Cómo se calcula ---------------- */

const BLOQUES: readonly { titulo: string; texto: string; color: string }[] = [
  {
    titulo: "1 · Base corregida",
    texto:
      "Cada fila (operario, fecha, marca, proceso) sale del WMS, que se consulta por grupo de artículo y por marca: el grupo A va a Ropa, el C a Shoes y el B a Materiales. «Sin marca» son los movimientos que el WMS no asigna a ninguna marca: el total del grupo menos la suma de las marcas. Cada día se toma como foto del día siguiente: se lee una vez cerrado y no se vuelve a pisar (solo el Excel histórico puede reemplazarlo). Los procesos agrupados (por ejemplo Remanente) se unen en uno. Los nombres se normalizan (espacios dobles, mayúsculas, acentos) para no contar dos veces a la misma persona.",
    color: "border-l-blue-500",
  },
  {
    titulo: "2 · Dedicados en el día (recomendado)",
    texto:
      "Una jornada es un operario en un día, y cuenta si hizo un solo proceso en todo el día, sumando todas las marcas. Si repartió el día entre marcas, la jornada se divide según las unidades de cada una, así no se cuenta doble.",
    color: "border-l-emerald-500",
  },
  {
    titulo: "3 · Dedicados por marca (como el reporte en Excel)",
    texto:
      "Igual al filtro «Cantidad de procesos día = 1» del reporte original: cuenta procesos por operario, día y marca. Reproduce esas tablas dinámicas, pero si alguien trabajó dos marcas en el día se cuenta como dos jornadas.",
    color: "border-l-amber-500",
  },
  {
    titulo: "4 · Prorrateo (estimado)",
    texto:
      "Usa todas las jornadas: si alguien hizo 2 procesos, se asume medio día en cada uno. Aprovecha todos los datos, pero el reparto del tiempo es una suposición porque el WMS no informa horas.",
    color: "border-l-rose-500",
  },
  {
    titulo: "5 · Productividad",
    texto:
      "Unidades ÷ jornadas del grupo, redondeado hacia arriba. La mediana y los percentiles salen de la productividad de cada jornada y muestran qué tan disperso es el rendimiento.",
    color: "border-l-violet-500",
  },
  {
    titulo: "6 · Por hora",
    texto:
      "Cada jornada aporta las horas productivas del horario de ese día (salida − entrada − almuerzo − pausas). Una jornada prorrateada o repartida entre marcas aporta la parte proporcional. El WMS no informa la hora de cada movimiento: es una productividad por hora teórica.",
    color: "border-l-cyan-500",
  },
  {
    titulo: "7 · Semana",
    texto:
      "La semana sigue NUM.DE.SEMANA de Excel (empieza el domingo), la misma que usa el reporte original, para que los filtros de semana coincidan.",
    color: "border-l-blue-500",
  },
];

function ComoSeCalcula() {
  return (
    <Tarjeta titulo="Cómo se calcula">
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(280px,1fr))]">
        {BLOQUES.map((b) => (
          <div key={b.titulo} className={cn("rounded-lg border border-border border-l-4 bg-muted/20 p-3", b.color)}>
            <h3 className="mb-1 text-sm font-semibold text-foreground">{b.titulo}</h3>
            <p className="text-xs leading-relaxed text-muted-foreground">{b.texto}</p>
          </div>
        ))}
      </div>
    </Tarjeta>
  );
}
