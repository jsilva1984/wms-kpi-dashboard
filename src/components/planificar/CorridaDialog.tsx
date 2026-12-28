"use client";

import { useId, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, OctagonX, Play, Send, Square, XCircle } from "lucide-react";
import { Aviso, BOTON_PELIGRO, BOTON_SECUNDARIO, Dialogo, INPUT_CLASS } from "@/components/admin/primitivas";
import { entero, ESTILO_ESTADO_CORRIDA, ESTILO_ESTADO_PLAN, ETIQUETA, NUM, olasDePlan, PILL, textoTipoPlan, TONO } from "@/components/planificar/comunes";
import { useCrearCorrida, type EjecucionCorrida } from "@/hooks/queries/usePlanificar";
import { cn } from "@/lib/utils";
import {
  CONFIRMACION_CORRIDA,
  CrearCorridaBodySchema,
  PAUSA_SEG_POR_DEFECTO,
  type CorridaGrt,
  type PlanGrt,
} from "@/schemas/planificacion/grt";

const BOTON_EJECUTAR =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-violet-600 px-3.5 text-sm font-semibold text-white shadow-sm shadow-violet-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-50";

/* ---------------- Crear corrida ---------------- */

function FormCorrida({
  planes,
  onCreada,
  onCancelar,
}: {
  planes: readonly PlanGrt[];
  onCreada: (c: CorridaGrt) => void;
  onCancelar: () => void;
}) {
  const crear = useCrearCorrida();
  const [pausa, setPausa] = useState(String(PAUSA_SEG_POR_DEFECTO));
  const [texto, setTexto] = useState("");
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const idPausa = useId();
  const idTexto = useId();

  const olas = planes.reduce((s, p) => s + olasDePlan(p), 0);
  const unidades = planes.reduce((s, p) => s + p.unidades, 0);
  const pausaSeg = Number(pausa);
  const pausaValida = pausa.trim() !== "" && Number.isInteger(pausaSeg) && pausaSeg >= 0 && pausaSeg <= 300;
  const confirmado = texto === CONFIRMACION_CORRIDA;
  const puede = confirmado && pausaValida && planes.length > 0 && !crear.isPending;

  const onConfirmar = () => {
    if (!puede) return;
    const v = CrearCorridaBodySchema.safeParse({ confirmacion: texto, planIds: planes.map((p) => p.id), pausaSeg });
    if (!v.success) {
      setErrorLocal(v.error.issues[0]?.message ?? "Datos inválidos.");
      return;
    }
    setErrorLocal(null);
    crear.mutate(v.data, { onSuccess: onCreada });
  };

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-3 gap-2">
        {(
          [
            ["Planes", planes.length, "text-violet-600 dark:text-violet-400"],
            ["Olas en el WMS", olas, "text-blue-600 dark:text-blue-400"],
            ["Unidades", unidades, "text-emerald-600 dark:text-emerald-400"],
          ] as const
        ).map(([k, v, c]) => (
          <div key={k} className="rounded-lg border border-border/70 bg-muted/30 px-3 py-2">
            <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{k}</dt>
            <dd className={cn(NUM, "text-xl font-bold", c)}>{entero(v)}</dd>
          </div>
        ))}
      </dl>

      <ul className="flex max-h-48 flex-col divide-y divide-border/60 overflow-y-auto rounded-lg border border-border/70">
        {planes.map((p, i) => (
          <li key={p.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
            <span className={cn(NUM, "w-8 text-xs text-muted-foreground")}>{i + 1}.</span>
            <span className="font-semibold text-foreground">{p.nombre}</span>
            {p.bolsas && <span className={cn(PILL, TONO.amber)}>Bolsas</span>}
            <span className="text-xs text-muted-foreground">
              {p.marca} · {textoTipoPlan(p)}
            </span>
            <span className="ml-auto text-xs text-muted-foreground">
              <span className={cn(NUM, "font-semibold text-foreground")}>{entero(olasDePlan(p))}</span>{" "}
              {olasDePlan(p) === 1 ? "ola" : "olas"} ·{" "}
              <span className={cn(NUM, "font-semibold text-foreground")}>{entero(p.unidades)}</span> u.
            </span>
          </li>
        ))}
      </ul>

      <div className="flex items-start gap-2 rounded-xl border-2 border-rose-500/60 bg-rose-500/10 p-3 text-sm font-semibold text-rose-700 dark:text-rose-300">
        <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
        <p>
          Esto escribe en el WMS con tu usuario y no se puede deshacer desde el tablero. Se manda un plan por vez; cada uno
          puede tardar varios minutos. Si se cortan 3 planes seguidos con falla, la corrida se detiene sola.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex w-40 flex-col gap-1">
          <label htmlFor={idPausa} className={ETIQUETA}>
            Pausa entre olas (s)
          </label>
          <input
            id={idPausa}
            type="number"
            inputMode="numeric"
            min={0}
            max={300}
            step={1}
            value={pausa}
            onChange={(e) => setPausa(e.target.value)}
            aria-invalid={!pausaValida}
            disabled={crear.isPending}
            className={cn(INPUT_CLASS, NUM, !pausaValida && "border-rose-500")}
          />
        </div>
        <div className="flex min-w-48 flex-1 flex-col gap-1">
          <label htmlFor={idTexto} className={cn(ETIQUETA, "text-rose-700 dark:text-rose-300")}>
            Escribí {CONFIRMACION_CORRIDA} para confirmar
          </label>
          <input
            id={idTexto}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onConfirmar();
            }}
            autoComplete="off"
            spellCheck={false}
            disabled={crear.isPending}
            aria-invalid={texto !== "" && !confirmado}
            className={cn(
              INPUT_CLASS,
              NUM,
              "border-rose-500/50",
              confirmado && "border-emerald-500 focus-visible:border-emerald-500 focus-visible:ring-emerald-500/30"
            )}
          />
        </div>
      </div>

      {errorLocal && (
        <Aviso tono="rose" role="alert" onCerrar={() => setErrorLocal(null)}>
          {errorLocal}
        </Aviso>
      )}
      {crear.error && (
        <Aviso tono="rose" role="alert" onCerrar={() => crear.reset()}>
          {crear.error.message}
        </Aviso>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancelar} disabled={crear.isPending} className={BOTON_SECUNDARIO}>
          Cancelar
        </button>
        <button type="button" onClick={onConfirmar} disabled={!puede} aria-busy={crear.isPending} className={BOTON_EJECUTAR}>
          {crear.isPending ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Send aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {crear.isPending ? "Creando corrida…" : "Planificar en el WMS"}
        </button>
      </div>
    </div>
  );
}

/* ---------------- Progreso ---------------- */

function textoFinal(c: CorridaGrt): { titulo: string; tono: "emerald" | "rose" | "amber"; Icono: typeof CheckCircle2 } {
  switch (c.estado) {
    case "completa":
      return { titulo: "Corrida completa", tono: c.planesError > 0 ? "amber" : "emerald", Icono: CheckCircle2 };
    case "cortada":
      return {
        titulo: c.cortadaPorFallas ? "Corrida cortada por 3 fallas seguidas" : "Corrida cortada",
        tono: "rose",
        Icono: OctagonX,
      };
    case "cancelada":
      return { titulo: "Corrida cancelada", tono: "amber", Icono: XCircle };
    case "error":
      return { titulo: "La corrida terminó con error", tono: "rose", Icono: OctagonX };
    case "en_curso":
      return { titulo: "Corrida en curso", tono: "amber", Icono: Loader2 };
  }
}

const CAJA_TONO = {
  emerald: "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
  amber: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  rose: "border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-300",
} as const;

function ProgresoCorrida({ ejecucion, onCerrar }: { ejecucion: EjecucionCorrida; onCerrar: () => void }) {
  const c = ejecucion.corrida;
  if (!c) return null;
  const hechos = c.planesOk + c.planesSinStock + c.planesError + c.planesOmitidos;
  const fraccion = c.planesPedidos > 0 ? hechos / c.planesPedidos : 0;
  const { fase } = ejecucion;
  const final = fase === "terminada" ? textoFinal(c) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2" role="status" aria-live="polite">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className={cn(PILL, ESTILO_ESTADO_CORRIDA[c.estado].clase)}>{ESTILO_ESTADO_CORRIDA[c.estado].texto}</span>
          <span className="text-muted-foreground">
            Corrida <span className={NUM}>#{c.id}</span> · <span className={cn(NUM, "font-semibold text-foreground")}>{entero(hechos)}</span>{" "}
            de <span className={cn(NUM, "font-semibold text-foreground")}>{entero(c.planesPedidos)}</span> planes
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Avance de la corrida"
          aria-valuemin={0}
          aria-valuemax={c.planesPedidos}
          aria-valuenow={hechos}
          className="h-2.5 overflow-hidden rounded-full bg-violet-500/15"
        >
          <div
            className="h-full origin-left rounded-full bg-violet-500 transition-transform duration-150 ease-out"
            style={{ transform: `scaleX(${Math.max(fraccion, 0.02)})` }}
          />
        </div>
        <dl className="grid grid-cols-5 gap-2 text-center">
          {(
            [
              ["OK", c.planesOk, "text-emerald-600 dark:text-emerald-400"],
              ["Sin stock", c.planesSinStock, "text-amber-600 dark:text-amber-400"],
              ["Error", c.planesError, "text-rose-600 dark:text-rose-400"],
              ["Omitidos", c.planesOmitidos, "text-amber-600 dark:text-amber-400"],
              ["Pendientes", c.planesPendientes, "text-violet-600 dark:text-violet-400"],
            ] as const
          ).map(([k, v, cl]) => (
            <div key={k} className="rounded-lg border border-border/70 bg-muted/30 px-2 py-1.5">
              <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{k}</dt>
              <dd className={cn(NUM, "text-lg font-bold", cl)}>{entero(v)}</dd>
            </div>
          ))}
        </dl>
      </div>

      {fase === "ejecutando" && (
        <Aviso tono="violet" role="status">
          <span className="inline-flex items-center gap-2 font-semibold">
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            {ejecucion.esperandoOtro ? "Otro pedido tiene el plan tomado: reintento en 5 s…" : "Planificando en el WMS…"}
          </span>
          <p className="mt-0.5 font-normal">
            Cada plan puede tardar varios minutos. No cierres ni recargues la pestaña: si la cerrás, la corrida queda en
            curso y la podés continuar después.
          </p>
        </Aviso>
      )}
      {fase === "deteniendo" && (
        <Aviso tono="amber" role="status">
          <span className="inline-flex items-center gap-2 font-semibold">
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            Deteniendo…
          </span>
          <p className="mt-0.5 font-normal">El plan en curso termina igual en el WMS; después se cancela la corrida.</p>
        </Aviso>
      )}
      {fase === "frenada" && ejecucion.error && (
        <Aviso tono="rose" role="alert">
          <p className="font-semibold">Se frenó la corrida: falló el pedido al servidor</p>
          <p className="mt-0.5 font-normal break-words whitespace-pre-wrap">{ejecucion.error.message}</p>
          <p className="mt-1 font-normal">
            No se reintenta solo porque escribe en el WMS. Revisá y elegí continuar o cancelar la corrida.
          </p>
        </Aviso>
      )}
      {final && (
        <div className={cn("flex items-start gap-2 rounded-xl border-2 p-3 text-sm", CAJA_TONO[final.tono])}>
          <final.Icono aria-hidden className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} />
          <div className="min-w-0">
            <p className="font-semibold">{final.titulo}</p>
            {c.mensaje && <p className="mt-0.5 break-words whitespace-pre-wrap">{c.mensaje}</p>}
          </div>
        </div>
      )}

      {ejecucion.resultados.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className={ETIQUETA}>Planes de esta sesión</span>
          <ul className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
            {ejecucion.resultados.map((p) => {
              const e = ESTILO_ESTADO_PLAN[p.estado];
              return (
                <li key={p.id} className={cn("flex flex-col gap-1 rounded-lg border border-border/70 border-l-4 bg-card px-3 py-2", e.borde)}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cn(PILL, e.clase)}>{e.texto}</span>
                    <span className="font-semibold text-foreground">{p.nombre}</span>
                    <span className="text-xs text-muted-foreground">
                      {p.marca} · <span className={NUM}>{entero(p.cantidadLineas)}</span> lín. ·{" "}
                      <span className={NUM}>{entero(p.unidades)}</span> u.
                    </span>
                  </div>
                  {p.mensaje && (
                    <p
                      className={cn(
                        "text-sm break-words whitespace-pre-wrap",
                        p.estado === "error"
                          ? "text-rose-700 dark:text-rose-300"
                          : p.estado === "omitida" || p.estado === "sin_stock"
                            ? "text-amber-700 dark:text-amber-300"
                            : "text-muted-foreground"
                      )}
                    >
                      {p.mensaje}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {fase === "frenada" && (
          <>
            <button type="button" onClick={ejecucion.detener} className={BOTON_PELIGRO}>
              <XCircle aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Cancelar corrida
            </button>
            <button type="button" onClick={ejecucion.continuar} className={BOTON_EJECUTAR}>
              <Play aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Continuar
            </button>
          </>
        )}
        {fase === "ejecutando" && (
          <button type="button" onClick={ejecucion.detener} className={BOTON_PELIGRO}>
            <Square aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Detener
          </button>
        )}
        <button type="button" onClick={onCerrar} className={BOTON_SECUNDARIO}>
          {fase === "terminada" ? "Listo" : "Ocultar"}
        </button>
      </div>
      {ejecucion.activa && (
        <p className="text-right text-xs text-muted-foreground">
          Ocultar no frena la corrida: sigue mientras esta pantalla esté abierta.
        </p>
      )}
    </div>
  );
}

/* ---------------- Diálogo ---------------- */

/**
 * Antes de crear: resumen, advertencia y GUARDAR. Después: progreso en vivo del bucle de `siguiente`
 * (el bucle vive en `useEjecucionCorrida`, en la pantalla: cerrar el diálogo no lo corta).
 */
export function CorridaDialog({
  abierto,
  onCerrar,
  planes,
  ejecucion,
}: {
  abierto: boolean;
  onCerrar: () => void;
  /** Planes elegidos para la corrida nueva (modo crear). */
  planes: readonly PlanGrt[];
  ejecucion: EjecucionCorrida;
}) {
  const enProgreso = ejecucion.corrida !== null;
  const cerrar = () => {
    if (ejecucion.fase === "terminada") ejecucion.reset();
    onCerrar();
  };
  return (
    <Dialogo
      abierto={abierto}
      onCerrar={cerrar}
      titulo={enProgreso ? "Planificando en el WMS" : "Planificar en el WMS"}
      descripcion={
        enProgreso
          ? "Se manda un plan por vez; cada subola es una ola del WMS."
          : "Revisá los planes elegidos. Se mandan de a uno, en este orden."
      }
      acento={enProgreso ? "violet" : "rose"}
      ancho="3xl"
    >
      {enProgreso ? (
        <ProgresoCorrida ejecucion={ejecucion} onCerrar={cerrar} />
      ) : (
        <FormCorrida planes={planes} onCreada={(c) => ejecucion.iniciar(c)} onCancelar={onCerrar} />
      )}
    </Dialogo>
  );
}
