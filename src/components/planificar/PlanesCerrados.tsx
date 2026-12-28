"use client";

import { useId, useMemo, useState } from "react";
import { Inbox, Loader2, Lock, Send, Undo2, UserRound, Warehouse } from "lucide-react";
import { Aviso, CheckboxTri, Confirmacion, type EstadoTri } from "@/components/admin/primitivas";
import { useAhora, type NotificacionNueva } from "@/components/planificar/CabeceraLectura";
import { entero, ESTILO_ESTADO_PLAN, fechaHora, haceTexto, NUM, olasDePlan, PILL, TONO, textoTipoPlan } from "@/components/planificar/comunes";
import { useDeshacerPlan } from "@/hooks/queries/usePlanificar";
import { cn } from "@/lib/utils";
import {
  MARCA_AWADA,
  MAX_PLANES_POR_CORRIDA,
  MAX_PLANES_POR_CORRIDA_BOLSAS,
  SUBOLA_CAL_PERF,
  type PlanGrt,
} from "@/schemas/planificacion/grt";

/** Tope de una corrida: solo de Bolsas admite más planes que una con mercadería. */
const topeDe = (soloBolsas: boolean) => (soloBolsas ? MAX_PLANES_POR_CORRIDA_BOLSAS : MAX_PLANES_POR_CORRIDA);
const TEXTO_TOPE = `Una corrida lleva hasta ${MAX_PLANES_POR_CORRIDA} planes (${MAX_PLANES_POR_CORRIDA_BOLSAS} si son todos de Bolsas)`;

const BOTON_PLANIFICAR =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 text-sm font-semibold text-white shadow-sm shadow-violet-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-50";

function TarjetaPlan({
  plan,
  elegido,
  onElegir,
  puedeElegir,
  elegible,
  onDeshacer,
  bloqueado,
  ahora,
}: {
  plan: PlanGrt;
  elegido: boolean;
  onElegir: (v: boolean) => void;
  puedeElegir: boolean;
  /** false si sumarlo pasaría el máximo de planes por corrida (y este no está elegido). */
  elegible: boolean;
  onDeshacer: () => void;
  bloqueado: boolean;
  ahora: number;
}) {
  const idCheck = useId();
  const enCorrida = plan.estado === "pendiente";
  const estilo = ESTILO_ESTADO_PLAN[plan.estado];
  return (
    <li
      className={cn(
        "flex gap-3 rounded-xl border border-border/70 border-l-4 bg-card p-4 transition-colors duration-150 ease-out",
        elegido ? "border-l-violet-500 bg-violet-500/5 ring-1 ring-violet-500/40" : estilo.borde,
        enCorrida && "opacity-80"
      )}
    >
      {puedeElegir && (
        <div className="pt-0.5">
          <input
            id={idCheck}
            type="checkbox"
            checked={elegido}
            disabled={bloqueado || enCorrida || (!elegido && !elegible)}
            onChange={(e) => onElegir(e.target.checked)}
            title={!elegido && !elegible ? TEXTO_TOPE : undefined}
            className="h-4 w-4 cursor-pointer rounded accent-violet-600 disabled:cursor-not-allowed"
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
          <span className={cn(PILL, TONO.blue)}>{plan.marca}</span>
          <span className={cn(PILL, plan.tipo === "B2B" ? TONO.teal : TONO.blue)}>{textoTipoPlan(plan)}</span>
          {enCorrida && (
            <span className={cn(PILL, estilo.clase)}>
              <Loader2 aria-hidden className="h-3 w-3 animate-spin" strokeWidth={1.75} />
              {estilo.texto}
            </span>
          )}
          {plan.bolsas && <span className={cn(PILL, TONO.amber)}>Bolsas</span>}
          {plan.unaSolaOla && <span className={cn(PILL, TONO.violet)}>Una sola ola</span>}
          {plan.awada && (
            <span className={cn(PILL, TONO.amber)}>
              {MARCA_AWADA} · <span className={NUM}>{entero(plan.awada.unidadesPorOla)}</span> u./ola
              {plan.awada.unificado && <> · unificado</>}
              {plan.awada.pickeados && <> · pickeados</>}
            </span>
          )}
          {plan.pickeados && !plan.awada && <span className={cn(PILL, TONO.violet)}>Pickeados</span>}
          {!enCorrida && (
            <button
              type="button"
              onClick={onDeshacer}
              disabled={bloqueado}
              aria-label={`Deshacer el plan ${plan.nombre}`}
              className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-rose-600 transition-colors duration-150 ease-out hover:bg-rose-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:pointer-events-none disabled:opacity-50 dark:text-rose-400"
            >
              <Undo2 aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
              Deshacer
            </button>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          <span className={cn(NUM, "font-semibold text-foreground")}>{entero(plan.cantidadLineas)}</span> líneas
          <span aria-hidden> · </span>
          <span className={cn(NUM, "font-semibold text-violet-700 dark:text-violet-300")}>{entero(olasDePlan(plan))}</span>{" "}
          {olasDePlan(plan) === 1 ? "ola" : "olas"}
          <span aria-hidden> · </span>
          <span className={cn(NUM, "font-semibold text-foreground")}>{entero(plan.unidades)}</span> u.
        </p>
        {!plan.bolsas && (
        <ul aria-label={`Subolas de ${plan.nombre}`} className="flex flex-wrap gap-1.5">
          {plan.subolas.map((s) => (
            <li
              key={s.subola}
              className={cn(PILL, s.subola === SUBOLA_CAL_PERF ? TONO.violet : "border-border bg-muted/40 text-foreground")}
              title={s.subola === SUBOLA_CAL_PERF && plan.nombreCalPerf ? `Ola: ${plan.nombreCalPerf}` : undefined}
            >
              {s.subola}
              {s.olas !== undefined && (
                <span className="font-normal">
                  · <span className={cn(NUM, "font-semibold text-violet-700 dark:text-violet-300")}>{entero(s.olas)}</span>{" "}
                  {s.olas === 1 ? "ola" : "olas"}
                </span>
              )}
              <span className={cn(NUM, "font-normal text-muted-foreground")}>
                {entero(s.lineas)} · {entero(s.unidades)} u.
              </span>
            </li>
          ))}
        </ul>
        )}
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Warehouse aria-hidden className="h-3.5 w-3.5 text-amber-500" strokeWidth={1.75} />
            {plan.sectorNombre ?? "Sector sugerido por el WMS"}
          </span>
          <span className="inline-flex items-center gap-1">
            <UserRound aria-hidden className="h-3.5 w-3.5 text-teal-500" strokeWidth={1.75} />
            {plan.pickerSsoId ? <span className={NUM}>{plan.pickerSsoId}</span> : "Sin picker"}
          </span>
          <span title={fechaHora(plan.creadoEn)}>
            Cerrado {haceTexto(plan.creadoEn, ahora)}
            {plan.creadoPor && <> por {plan.creadoPor}</>}
          </span>
        </p>
      </div>
    </li>
  );
}

/** Planes cerrados (y los que están en una corrida): elegir para planificar en el WMS o deshacer. */
export function PlanesCerrados({
  planes,
  puedeEjecutar,
  bloqueado,
  onPlanificar,
  notificar,
}: {
  /** Planes en estado `cerrado` o `pendiente` (en corrida). */
  planes: readonly PlanGrt[];
  puedeEjecutar: boolean;
  /** Hay una corrida ejecutándose. */
  bloqueado: boolean;
  onPlanificar: (planes: PlanGrt[]) => void;
  notificar: (n: NotificacionNueva) => void;
}) {
  const [seleccion, setSeleccion] = useState<ReadonlySet<number>>(() => new Set());
  const [aDeshacer, setADeshacer] = useState<PlanGrt | null>(null);
  const deshacer = useDeshacerPlan();
  const ahora = useAhora();
  const idTitulo = useId();

  const cerrados = useMemo(() => planes.filter((p) => p.estado === "cerrado"), [planes]);
  // Solo cuentan los que siguen cerrados (al entrar en una corrida salen solos de la selección).
  const elegidos = useMemo(() => cerrados.filter((p) => seleccion.has(p.id)), [cerrados, seleccion]);
  const elegidosSoloBolsas = elegidos.every((p) => p.bolsas);
  const tope = topeDe(elegidos.length > 0 && elegidosSoloBolsas);
  const lleno = elegidos.length >= tope;
  // Puede pasar si planes elegidos antes vuelven a cerrados (corrida cancelada) y se suman a la selección nueva.
  const excedido = elegidos.length > tope;
  /** Sumar este plan no puede pasar el tope de la mezcla que quedaría. */
  const cabe = (p: PlanGrt) => elegidos.length < topeDe(elegidosSoloBolsas && p.bolsas);
  const topeTodos = topeDe(cerrados.every((p) => p.bolsas));
  const seleccionables = cerrados.slice(0, topeTodos);
  const estadoTodos: EstadoTri =
    elegidos.length === 0 ? "ninguno" : elegidos.length === seleccionables.length ? "todos" : "algunos";

  const elegir = (id: number, valor: boolean) =>
    setSeleccion((s) => {
      const n = new Set(s);
      if (valor) n.add(id);
      else n.delete(id);
      return n;
    });

  const olas = elegidos.reduce((s, p) => s + olasDePlan(p), 0);

  return (
    <section
      aria-labelledby={idTitulo}
      className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-violet-500 bg-card p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-violet-500/10 p-2 text-violet-600 dark:text-violet-400">
            <Lock aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div>
            <h2 id={idTitulo} className="text-base font-semibold tracking-tight text-foreground">
              Planes cerrados (<span className={NUM}>{entero(cerrados.length)}</span>)
            </h2>
            <p className="text-sm text-muted-foreground">Reservan sus líneas. Todavía no están en el WMS.</p>
          </div>
        </div>
        {puedeEjecutar && cerrados.length > 0 && (
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
            <CheckboxTri
              estado={estadoTodos}
              onCambiar={(v) => setSeleccion(v ? new Set(seleccionables.map((p) => p.id)) : new Set())}
              etiqueta="Elegir todos los planes cerrados"
              disabled={bloqueado}
              className="accent-violet-600"
            />
            <span>
              Elegir todos
              {cerrados.length > topeTodos && (
                <>
                  {" "}
                  (los primeros <span className={NUM}>{entero(topeTodos)}</span>)
                </>
              )}
            </span>
          </label>
        )}
      </div>

      {planes.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center">
          <div className="rounded-xl bg-violet-500/10 p-3 text-violet-600 dark:text-violet-400">
            <Inbox aria-hidden className="h-6 w-6" strokeWidth={1.75} />
          </div>
          <p className="text-sm text-muted-foreground">No hay planes cerrados. Armá uno arriba.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {planes.map((p) => (
            <TarjetaPlan
              key={p.id}
              plan={p}
              elegido={seleccion.has(p.id) && p.estado === "cerrado"}
              onElegir={(v) => elegir(p.id, v)}
              puedeElegir={puedeEjecutar}
              elegible={cabe(p)}
              onDeshacer={() => {
                deshacer.reset();
                setADeshacer(p);
              }}
              bloqueado={bloqueado}
              ahora={ahora}
            />
          ))}
        </ul>
      )}

      {puedeEjecutar ? (
        cerrados.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-dashed border-violet-500/30 px-4 py-3">
            <p className="text-sm text-muted-foreground">
              {elegidos.length === 0 ? (
                "Elegí los planes que querés mandar al WMS."
              ) : (
                <>
                  <span className={cn(NUM, "font-semibold text-foreground")}>{entero(elegidos.length)}</span>{" "}
                  {elegidos.length === 1 ? "plan" : "planes"} ·{" "}
                  <span className={cn(NUM, "font-semibold text-violet-700 dark:text-violet-300")}>{entero(olas)}</span>{" "}
                  {olas === 1 ? "ola" : "olas"}
                  {excedido ? (
                    <span className="font-medium text-rose-600 dark:text-rose-400"> · {TEXTO_TOPE}: quitá algunos.</span>
                  ) : (
                    lleno && <> · máximo por corrida</>
                  )}
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => onPlanificar(elegidos)}
              disabled={elegidos.length === 0 || excedido || bloqueado}
              className={BOTON_PLANIFICAR}
            >
              <Send aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Planificar en el WMS (<span className={NUM}>{entero(elegidos.length)}</span>{" "}
              {elegidos.length === 1 ? "plan" : "planes"})
            </button>
          </div>
        )
      ) : (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Lock aria-hidden className="h-3.5 w-3.5 text-amber-500" strokeWidth={1.75} />
          No tenés permiso para planificar en el WMS: otra persona con permiso puede mandar estos planes.
        </p>
      )}

      {deshacer.error && !aDeshacer && (
        <Aviso tono="rose" role="alert" onCerrar={() => deshacer.reset()}>
          {deshacer.error.message}
        </Aviso>
      )}

      <Confirmacion
        abierto={aDeshacer !== null}
        titulo="Deshacer plan"
        mensaje={
          aDeshacer && (
            <>
              Se deshace el plan <span className="font-semibold text-foreground">{aDeshacer.nombre}</span> (
              <span className={NUM}>{entero(aDeshacer.cantidadLineas)}</span> líneas): sus líneas vuelven al árbol. No se
              toca nada en el WMS.
              {deshacer.error && (
                <span className="mt-2 block font-medium text-rose-600 dark:text-rose-400">{deshacer.error.message}</span>
              )}
            </>
          )
        }
        textoConfirmar="Deshacer"
        pendiente={deshacer.isPending}
        onConfirmar={() => {
          if (!aDeshacer) return;
          const { id, nombre } = aDeshacer;
          deshacer.mutate(id, {
            onSuccess: () => {
              elegir(id, false);
              setADeshacer(null);
              notificar({ tono: "blue", titulo: `Plan "${nombre}" deshecho: sus líneas volvieron al árbol.` });
            },
          });
        }}
        onCancelar={() => setADeshacer(null)}
      />
    </section>
  );
}
