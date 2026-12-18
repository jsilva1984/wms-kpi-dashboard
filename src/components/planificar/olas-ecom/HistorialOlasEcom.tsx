"use client";

import { useId, useState } from "react";
import { Activity, ChevronRight, Eye, History, Loader2, Play, XCircle } from "lucide-react";
import { Aviso, BOTON_PELIGRO, Confirmacion } from "@/components/admin/primitivas";
import { useAhora } from "@/components/planificar/CabeceraLectura";
import { entero, fechaHora, haceTexto, NUM, PILL, TONO } from "@/components/planificar/comunes";
import {
  BOTON_VIOLETA,
  ESTILO_ESTADO_CORRIDA_ECOM,
  ESTILO_ESTADO_OLA,
  etiquetaEntrega,
  olasHechas,
} from "@/components/planificar/olas-ecom/comunes";
import { useCancelarCorridaOlasEcom, type EjecucionOlasEcom } from "@/hooks/queries/useOlasEcom";
import { cn } from "@/lib/utils";
import { DATOS_COURIER, ETIQUETA_TIPO_OLA, type CorridaEcom } from "@/schemas/planificacion/olasEcom";

/* ---------------- Banner de corrida en curso ---------------- */

/** Corrida en curso (p. ej. tras recargar la pestaña): Continuar / Cancelar, o "Ver progreso" si corre acá. */
export function BannerCorridaEnCurso({
  corrida,
  ejecucion,
  puedeEjecutar,
  onVer,
  onCancelada,
}: {
  corrida: CorridaEcom;
  ejecucion: EjecucionOlasEcom;
  puedeEjecutar: boolean;
  /** Abre el diálogo de progreso (si no se está siguiendo, la retoma). */
  onVer: (c: CorridaEcom) => void;
  onCancelada: (c: CorridaEcom) => void;
}) {
  const cancelar = useCancelarCorridaOlasEcom();
  const [confirmando, setConfirmando] = useState(false);
  const local = ejecucion.corrida?.id === corrida.id && ejecucion.fase !== "inactiva" && ejecucion.fase !== "terminada";
  const c = local && ejecucion.corrida ? ejecucion.corrida : corrida;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-violet-500/50 bg-violet-500/10 p-4">
      <div className="flex min-w-0 items-start gap-3">
        <div className="rounded-lg bg-violet-500/15 p-2 text-violet-600 dark:text-violet-400">
          {local && ejecucion.activa ? (
            <Loader2 aria-hidden className="h-5 w-5 animate-spin" strokeWidth={1.75} />
          ) : (
            <Activity aria-hidden className="h-5 w-5" strokeWidth={1.75} />
          )}
        </div>
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-violet-800 dark:text-violet-200">
            {local && ejecucion.activa ? "Corrida ejecutándose en esta pantalla" : "Hay una corrida de olas Ecom en curso"} ·{" "}
            <span className={NUM}>{entero(olasHechas(c))}</span> de <span className={NUM}>{entero(c.olasPedidas)}</span> olas
          </p>
          <p className="text-violet-900/80 dark:text-violet-200/80">
            Corrida <span className={NUM}>#{c.id}</span>
            {c.creadaPor && <> de {c.creadaPor}</>} · {DATOS_COURIER[c.courier].etiqueta} · {etiquetaEntrega(c.courier, c.sameday)} ·{" "}
            {ETIQUETA_TIPO_OLA[c.tipo]} · <span className={NUM}>{entero(c.olasOk)}</span> OK ·{" "}
            <span className={NUM}>{entero(c.olasOmitidas)}</span> omitidas · <span className={NUM}>{entero(c.olasError)}</span> con error
            {local && ejecucion.fase === "frenada" && <> · frenada por un error</>}
          </p>
        </div>
      </div>
      {puedeEjecutar ? (
        <div className="flex flex-wrap gap-2">
          {local ? (
            <button type="button" onClick={() => onVer(c)} className={BOTON_VIOLETA}>
              <Eye aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Ver progreso
            </button>
          ) : (
            <>
              <button type="button" onClick={() => setConfirmando(true)} disabled={ejecucion.activa} className={BOTON_PELIGRO}>
                <XCircle aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                Cancelar
              </button>
              <button type="button" onClick={() => onVer(c)} disabled={ejecucion.activa} className={BOTON_VIOLETA}>
                <Play aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                Continuar
              </button>
            </>
          )}
        </div>
      ) : (
        <p className="text-xs text-violet-900/80 dark:text-violet-200/80">La continúa alguien con permiso para planificar en el WMS.</p>
      )}
      {cancelar.error && !confirmando && (
        <Aviso tono="rose" role="alert" className="w-full" onCerrar={() => cancelar.reset()}>
          {cancelar.error.message}
        </Aviso>
      )}
      <Confirmacion
        abierto={confirmando}
        titulo="Cancelar corrida"
        mensaje={
          <>
            Las <span className={NUM}>{entero(c.olasPendientes)}</span> olas que todavía no se mandaron no se planifican. Lo que
            ya se planificó en el WMS queda como está. Si alguien la está ejecutando en otra pestaña, la ola en curso termina
            igual.
            {cancelar.error && <span className="mt-2 block font-medium text-rose-600 dark:text-rose-400">{cancelar.error.message}</span>}
          </>
        }
        textoConfirmar="Cancelar corrida"
        pendiente={cancelar.isPending}
        onConfirmar={() =>
          cancelar.mutate(c.id, {
            onSuccess: (r) => {
              setConfirmando(false);
              onCancelada(r);
            },
          })
        }
        onCancelar={() => setConfirmando(false)}
      />
    </div>
  );
}

/* ---------------- Historial ---------------- */

function FilaCorrida({ c, ahora }: { c: CorridaEcom; ahora: number }) {
  const e = ESTILO_ESTADO_CORRIDA_ECOM[c.estado];
  const olas = [...c.olas].sort((a, b) => a.orden - b.orden);
  return (
    <li className="rounded-lg border border-border/70 bg-card">
      <details className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 [&::-webkit-details-marker]:hidden">
          <ChevronRight
            aria-hidden
            className="h-4 w-4 shrink-0 text-amber-500 transition-transform duration-150 ease-out group-open:rotate-90"
            strokeWidth={1.75}
          />
          <span className="w-28 shrink-0 whitespace-nowrap text-muted-foreground" title={fechaHora(c.creadaEn)}>
            {haceTexto(c.creadaEn, ahora)}
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            <span className={cn(PILL, TONO.blue)}>{DATOS_COURIER[c.courier].etiqueta}</span>
            <span className={cn(PILL, c.sameday ? TONO.amber : TONO.teal)}>{etiquetaEntrega(c.courier, c.sameday)}</span>
            <span className={cn(PILL, c.tipo === "awada" ? TONO.amber : TONO.violet)}>{ETIQUETA_TIPO_OLA[c.tipo]}</span>
          </span>
          <span className="flex items-center gap-2 text-xs">
            <span className={cn(NUM, "font-semibold text-emerald-600 dark:text-emerald-400")} title="Olas OK">
              {entero(c.olasOk)} ok
            </span>
            <span
              className={cn(NUM, "font-semibold", c.olasOmitidas > 0 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}
              title="Olas omitidas"
            >
              {entero(c.olasOmitidas)} omit.
            </span>
            <span
              className={cn(NUM, "font-semibold", c.olasError > 0 ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground")}
              title="Olas con error"
            >
              {entero(c.olasError)} error
            </span>
            <span className={cn(NUM, "text-muted-foreground")}>/ {entero(c.olasPedidas)}</span>
          </span>
          <span className={cn(PILL, e.clase)}>
            {e.texto}
            {c.cortadaPorFallas && " · fallas"}
          </span>
          <span className="ml-auto text-xs text-muted-foreground">
            {c.creadaPor ?? "—"} · <span className={NUM}>#{c.id}</span>
          </span>
        </summary>
        <div className="flex flex-col gap-2 border-t border-border/60 px-3 py-2 text-sm">
          <p className="text-xs text-muted-foreground">
            Sector {c.sector} · picker {c.picker ?? "sin picker"} · modalidad {c.modalidad}
            {c.finalizadaEn && (
              <>
                {" "}
                · terminó <span className={NUM}>{fechaHora(c.finalizadaEn)}</span>
              </>
            )}
          </p>
          {c.mensaje && <p className="text-sm break-words whitespace-pre-wrap text-foreground">{c.mensaje}</p>}
          {olas.length === 0 ? (
            <p className="text-xs text-muted-foreground">Sin olas.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border/50">
              {olas.map((o) => {
                const eo = ESTILO_ESTADO_OLA[o.estado];
                return (
                  <li key={o.id} className="flex flex-col gap-0.5 py-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn(NUM, "w-8 text-xs text-muted-foreground")}>{o.orden}.</span>
                      <span className={cn(PILL, eo.clase)}>{eo.texto}</span>
                      <span className="font-semibold text-foreground">{o.nombre}</span>
                      <span className="ml-auto text-xs text-muted-foreground">
                        <span className={NUM}>{entero(o.pedidos)}</span> ped. · <span className={NUM}>{entero(o.unidades)}</span> u.
                      </span>
                    </div>
                    {o.mensaje && (
                      <p
                        className={cn(
                          "pl-10 text-xs break-words whitespace-pre-wrap",
                          o.estado === "error"
                            ? "text-rose-700 dark:text-rose-300"
                            : o.estado === "omitida"
                              ? "text-amber-700 dark:text-amber-300"
                              : "text-muted-foreground"
                        )}
                      >
                        {o.mensaje}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </details>
    </li>
  );
}

/** Últimas corridas de Olas Ecom, expandibles con sus olas y mensajes. */
export function HistorialOlasEcom({ corridas }: { corridas: readonly CorridaEcom[] }) {
  const idTitulo = useId();
  const ahora = useAhora();
  return (
    <section
      aria-labelledby={idTitulo}
      className="flex flex-col gap-4 rounded-xl border border-border/70 border-t-2 border-t-amber-500 bg-card p-5 shadow-xs"
    >
      <div className="flex items-center gap-3">
        <div className="rounded-lg bg-amber-500/10 p-2 text-amber-600 dark:text-amber-400">
          <History aria-hidden className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div>
          <h2 id={idTitulo} className="text-base font-semibold tracking-tight text-foreground">
            Últimas corridas
          </h2>
          <p className="text-sm text-muted-foreground">Lo que se mandó al WMS desde esta pantalla.</p>
        </div>
      </div>
      {corridas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay corridas.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {corridas.map((c) => (
            <FilaCorrida key={c.id} c={c} ahora={ahora} />
          ))}
        </ul>
      )}
    </section>
  );
}
