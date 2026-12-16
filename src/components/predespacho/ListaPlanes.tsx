"use client";

import { useId, useMemo, useState } from "react";
import { Inbox, Loader2, Lock, MousePointerClick, Trash2, Truck } from "lucide-react";
import { Aviso, CheckboxTri, Confirmacion, type EstadoTri } from "@/components/admin/primitivas";
import { ConfirmarPredespacho } from "@/components/predespacho/ConfirmarPredespacho";
import {
  CHIP_BLUE,
  entero,
  ESTILO_ESTADO_PLAN,
  ESTILO_ORIGEN,
  fechaHora,
  localDelPlan,
  NUM,
  PILL,
  reasignados,
} from "@/components/predespacho/comunes";
import {
  useEjecutarPlanes,
  useEliminarPlan,
  type ProgresoEjecucion,
  type ResultadoEjecucion,
} from "@/hooks/queries/usePredespacho";
import { cn } from "@/lib/utils";
import type { EstadoPlan, OrigenPredespacho, Plan } from "@/schemas/predespacho/predespacho";

/** Contenedores que se listan en la tarjeta antes del "+N". */
const MAX_VISIBLES = 8;

/* ---------------- Tarjeta de plan ---------------- */

function TarjetaPlan({
  plan,
  elegido,
  onElegir,
  bloqueado,
  puedeCrear,
  puedeElegir,
  onEliminar,
}: {
  plan: Plan;
  elegido: boolean;
  onElegir: (valor: boolean) => void;
  bloqueado: boolean;
  puedeCrear: boolean;
  puedeElegir: boolean;
  onEliminar: () => void;
}) {
  const idCheck = useId();
  const ejecutandose = plan.estado === "EJECUTANDO";
  const deshabilitado = bloqueado || ejecutandose;
  const despacho = plan.origen === "despacho";
  const k = reasignados(plan);
  const local = localDelPlan(plan);
  const origen = ESTILO_ORIGEN[plan.origen];
  const visibles = plan.contenedores.slice(0, MAX_VISIBLES);
  const resto = plan.contenedores.length - visibles.length;

  return (
    <li
      aria-busy={ejecutandose}
      className={cn(
        "flex gap-3 rounded-xl border border-border/70 border-l-4 bg-card p-4 transition-colors duration-150 ease-out",
        elegido ? "border-l-emerald-500 bg-emerald-500/5 ring-1 ring-emerald-500/40" : "border-l-teal-500",
        ejecutandose && "border-l-violet-500 opacity-70"
      )}
    >
      {puedeElegir && (
        <div className="pt-0.5">
          <input
            id={idCheck}
            type="checkbox"
            checked={elegido}
            disabled={deshabilitado}
            onChange={(e) => onElegir(e.target.checked)}
            className="h-4 w-4 cursor-pointer rounded accent-emerald-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed"
          />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {puedeElegir ? (
            <label htmlFor={idCheck} className="cursor-pointer font-semibold text-foreground">
              {plan.nombre}
            </label>
          ) : (
            <span className="font-semibold text-foreground">{plan.nombre}</span>
          )}
          <span className={cn(PILL, origen.clase)}>{origen.texto}</span>
          <span className={cn(PILL, CHIP_BLUE, NUM)} title={local.nombre}>
            {local.codigo}
          </span>
          {ejecutandose && (
            <span className={cn(PILL, ESTILO_ESTADO_PLAN.EJECUTANDO.clase)}>
              <Loader2 aria-hidden className="h-3 w-3 animate-spin" strokeWidth={1.75} />
              Ejecutándose…
            </span>
          )}
          {puedeCrear && !ejecutandose && (
            <button
              type="button"
              onClick={onEliminar}
              disabled={bloqueado}
              aria-label={`Eliminar el plan ${plan.nombre}`}
              className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-rose-600 transition-colors duration-150 ease-out hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:pointer-events-none disabled:opacity-50 dark:text-rose-400"
            >
              <Trash2 aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
              Eliminar
            </button>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          <span className={cn(NUM, "font-semibold text-foreground")}>{entero(plan.contenedores.length)}</span> cont.
          <span aria-hidden> · </span>
          <span className={cn(NUM, "font-semibold text-foreground")}>{entero(plan.unidades)}</span> u.
          <span aria-hidden> · </span>
          {despacho ? (
            <span>con el local que ya tienen en el WMS</span>
          ) : (
            <span className={cn(k > 0 && "text-violet-700 dark:text-violet-300")}>
              <span className={cn(NUM, "font-semibold")}>{entero(k)}</span> se reasignan
            </span>
          )}
          <span className="hidden sm:inline">
            <span aria-hidden> · </span>
            {local.nombre}
          </span>
        </p>
        <ul aria-label={`Contenedores de ${plan.nombre}`} className="flex flex-wrap gap-1.5">
          {visibles.map((c) => (
            <li
              key={c.contenedor}
              className={cn(
                NUM,
                "rounded-md border px-1.5 py-0.5 text-xs",
                c.validacion === "REASIGNAR"
                  ? "border-violet-500/30 bg-violet-500/5 text-violet-700 dark:text-violet-300"
                  : "border-border bg-muted/40 text-foreground"
              )}
            >
              {c.contenedor}
            </li>
          ))}
          {resto > 0 && (
            <li className={cn(NUM, "rounded-md px-1.5 py-0.5 text-xs font-semibold text-muted-foreground")}>
              +{entero(resto)}
            </li>
          )}
        </ul>
        <p className="text-xs text-muted-foreground">
          Creado <span className={NUM}>{fechaHora(plan.creadoEn)}</span>
          {plan.creadoPor && <> por {plan.creadoPor}</>}
        </p>
      </div>
    </li>
  );
}

/* ---------------- Progreso y resumen ---------------- */

function BarraProgreso({ progreso, hechos }: { progreso: ProgresoEjecucion; hechos: number }) {
  const fraccion = progreso.total > 0 ? hechos / progreso.total : 0;
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4"
    >
      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
        <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
        Predespachando <span className={NUM}>{entero(progreso.actual)}</span> de{" "}
        <span className={NUM}>{entero(progreso.total)}</span>
        <span aria-hidden>·</span>
        <span className="min-w-0 truncate">{progreso.nombre}</span>
      </p>
      <div
        role="progressbar"
        aria-label="Avance del predespacho"
        aria-valuemin={0}
        aria-valuemax={progreso.total}
        aria-valuenow={hechos}
        className="h-2 overflow-hidden rounded-full bg-emerald-500/15"
      >
        <div
          className="h-full origin-left rounded-full bg-emerald-500 transition-transform duration-150 ease-out"
          style={{ transform: `scaleX(${Math.max(fraccion, 0.02)})` }}
        />
      </div>
      <p className="text-xs text-emerald-900/80 dark:text-emerald-200/80">
        No cierres ni recargues la página hasta que termine.
      </p>
    </div>
  );
}

function estadoDe(r: ResultadoEjecucion): EstadoPlan {
  return r.plan ? r.plan.estado : "ERROR";
}

function detalleDe(r: ResultadoEjecucion): string {
  if (r.plan === null) return r.error.message;
  const p = r.plan;
  const conRemito = p.resultados.filter((x) => x.remito !== null).length;
  const total = p.resultados.length || p.contenedores.length;
  const base = `${entero(conRemito)} de ${entero(total)} con remito`;
  return p.mensaje ? `${base} · ${p.mensaje}` : base;
}

function ResumenEjecucion({
  resultados,
  terminado,
  onCerrar,
}: {
  resultados: readonly ResultadoEjecucion[];
  terminado: boolean;
  onCerrar: () => void;
}) {
  const ok = resultados.filter((r) => estadoDe(r) === "EJECUTADO").length;
  const tono = ok === resultados.length ? "emerald" : ok === 0 ? "rose" : "amber";
  return (
    <Aviso tono={tono} role="status" onCerrar={terminado ? onCerrar : undefined}>
      <p className="font-semibold">
        {terminado ? "Predespacho terminado" : "Predespacho en curso"}:{" "}
        <span className={NUM}>{entero(ok)}</span> de <span className={NUM}>{entero(resultados.length)}</span>{" "}
        {resultados.length === 1 ? "plan ejecutado" : "planes ejecutados"} sin errores.
      </p>
      <ul className="mt-2 flex flex-col gap-1.5 font-normal">
        {resultados.map((r) => {
          const estilo = ESTILO_ESTADO_PLAN[estadoDe(r)];
          return (
            <li key={r.id} className="flex flex-wrap items-baseline gap-2 text-foreground">
              <span className={cn(PILL, estilo.clase)}>{estilo.texto}</span>
              <span className="font-semibold">{r.nombre}</span>
              <span
                className={cn(
                  "text-sm",
                  estadoDe(r) === "ERROR" ? "text-rose-700 dark:text-rose-300" : "text-muted-foreground"
                )}
              >
                {detalleDe(r)}
              </span>
            </li>
          );
        })}
      </ul>
    </Aviso>
  );
}

/* ---------------- Lista ---------------- */

/** Planes pendientes: selección, confirmación con GUARDAR y ejecución en secuencia. */
export function ListaPlanes({
  origen = "remanentes",
  pendientes,
  puedeEjecutar,
  puedeCrear,
}: {
  origen?: OrigenPredespacho;
  pendientes: readonly Plan[];
  /** `${origen}.predespacho_ejecutar` (viene en la vista). */
  puedeEjecutar: boolean;
  /** `${origen}.predespacho` (eliminar planes). */
  puedeCrear: boolean;
}) {
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(() => new Set());
  const [aEliminar, setAEliminar] = useState<Plan | null>(null);
  const ejecucion = useEjecutarPlanes(origen);
  const eliminar = useEliminarPlan(origen);
  const idTitulo = useId();

  const seleccionables = useMemo(() => pendientes.filter((p) => p.estado === "PENDIENTE"), [pendientes]);
  const elegidos = useMemo(() => seleccionables.filter((p) => seleccion.has(p.id)), [seleccionables, seleccion]);
  const bloqueado = ejecucion.ejecutando;

  const estadoTodos: EstadoTri =
    elegidos.length === 0 ? "ninguno" : elegidos.length === seleccionables.length ? "todos" : "algunos";

  const elegir = (id: string, valor: boolean) =>
    setSeleccion((s) => {
      const n = new Set(s);
      if (valor) n.add(id);
      else n.delete(id);
      return n;
    });

  const predespachar = () => {
    if (elegidos.length === 0 || bloqueado) return;
    ejecucion.ejecutar(elegidos.map((p) => p.id));
    setSeleccion(new Set());
  };

  return (
    <section
      aria-labelledby={idTitulo}
      className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-emerald-500 bg-card p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-emerald-500/10 p-2 text-emerald-600 dark:text-emerald-400">
            <Truck aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <h2 id={idTitulo} className="text-base font-semibold tracking-tight text-foreground">
            Planes pendientes (<span className={NUM}>{entero(pendientes.length)}</span>)
          </h2>
        </div>
        {puedeEjecutar && seleccionables.length > 0 && (
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
            <CheckboxTri
              estado={estadoTodos}
              onCambiar={(v) => setSeleccion(v ? new Set(seleccionables.map((p) => p.id)) : new Set())}
              etiqueta="Seleccionar todos los planes pendientes"
              disabled={bloqueado}
              className="accent-emerald-600"
            />
            Seleccionar todos
          </label>
        )}
      </div>

      {ejecucion.progreso && <BarraProgreso progreso={ejecucion.progreso} hechos={ejecucion.resultados.length} />}
      {ejecucion.resultados.length > 0 && (
        <ResumenEjecucion
          resultados={ejecucion.resultados}
          terminado={!ejecucion.ejecutando}
          onCerrar={ejecucion.reset}
        />
      )}

      {pendientes.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center">
          <div className="rounded-xl bg-teal-500/10 p-3 text-teal-600 dark:text-teal-400">
            <Inbox aria-hidden className="h-6 w-6" strokeWidth={1.75} />
          </div>
          <p className="text-sm text-muted-foreground">
            {puedeCrear ? "No hay planes pendientes. Armá uno arriba." : "No hay planes pendientes."}
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {pendientes.map((p) => (
            <TarjetaPlan
              key={p.id}
              plan={p}
              elegido={seleccion.has(p.id) && p.estado === "PENDIENTE"}
              onElegir={(v) => elegir(p.id, v)}
              bloqueado={bloqueado}
              puedeCrear={puedeCrear}
              puedeElegir={puedeEjecutar}
              onEliminar={() => {
                eliminar.reset();
                setAEliminar(p);
              }}
            />
          ))}
        </ul>
      )}

      {eliminar.error && !aEliminar && (
        <Aviso tono="rose" role="alert" onCerrar={() => eliminar.reset()}>
          {eliminar.error.message}
        </Aviso>
      )}

      {pendientes.length > 0 &&
        !bloqueado &&
        (puedeEjecutar ? (
          elegidos.length > 0 ? (
            <ConfirmarPredespacho
              origen={origen}
              planes={elegidos}
              deshabilitado={bloqueado}
              onPredespachar={predespachar}
              onCancelar={() => setSeleccion(new Set())}
            />
          ) : (
            <div className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-emerald-500/30 px-4 py-5 text-sm text-muted-foreground">
              <MousePointerClick aria-hidden className="h-4 w-4 text-emerald-500" strokeWidth={1.75} />
              Elegí planes para predespachar
            </div>
          )
        ) : (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Lock aria-hidden className="h-3.5 w-3.5 text-amber-500" strokeWidth={1.75} />
            No tenés permiso para predespachar.
          </p>
        ))}

      <Confirmacion
        abierto={aEliminar !== null}
        titulo="Eliminar plan"
        mensaje={
          aEliminar && (
            <>
              Se elimina el plan <span className="font-semibold text-foreground">{aEliminar.nombre}</span> (
              <span className={NUM}>{entero(aEliminar.contenedores.length)}</span> contenedores). No se toca nada en el
              WMS.
              {eliminar.error && (
                <span className="mt-2 block font-medium text-rose-600 dark:text-rose-400">{eliminar.error.message}</span>
              )}
            </>
          )
        }
        textoConfirmar="Eliminar"
        pendiente={eliminar.isPending}
        onConfirmar={() => {
          if (!aEliminar) return;
          const id = aEliminar.id;
          setSeleccion((s) => {
            const n = new Set(s);
            n.delete(id);
            return n;
          });
          eliminar.mutate(id, { onSuccess: () => setAEliminar(null) });
        }}
        onCancelar={() => setAEliminar(null)}
      />
    </section>
  );
}
