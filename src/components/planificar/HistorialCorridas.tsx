"use client";

import { useId, useState } from "react";
import { Activity, ChevronRight, Eye, History, Loader2, Play, XCircle } from "lucide-react";
import { Aviso, BOTON_PELIGRO, Confirmacion } from "@/components/admin/primitivas";
import { useAhora, type NotificacionNueva } from "@/components/planificar/CabeceraLectura";
import { entero, ESTILO_ESTADO_CORRIDA, ESTILO_ESTADO_PLAN, fechaHora, haceTexto, NUM, PILL, textoTipoPlan, TONO } from "@/components/planificar/comunes";
import { useCancelarCorrida, type EjecucionCorrida } from "@/hooks/queries/usePlanificar";
import { cn } from "@/lib/utils";
import type { CorridaGrt, PlanGrt } from "@/schemas/planificacion/grt";

const BOTON_CONTINUAR =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-violet-600 px-3.5 text-sm font-semibold text-white shadow-sm shadow-violet-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:translate-y-0 disabled:opacity-50";

/* ---------------- Banner de corrida en curso ---------------- */

function BannerEnCurso({
  corrida,
  ejecucion,
  puedeEjecutar,
  onVer,
  notificar,
}: {
  corrida: CorridaGrt;
  ejecucion: EjecucionCorrida;
  puedeEjecutar: boolean;
  onVer: (c: CorridaGrt) => void;
  notificar: (n: NotificacionNueva) => void;
}) {
  const cancelar = useCancelarCorrida();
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
            {local && ejecucion.activa ? "Corrida ejecutándose en esta pantalla" : "Hay una corrida en curso"} (
            <span className={NUM}>{entero(c.planesPendientes)}</span> pendientes)
          </p>
          <p className="text-violet-900/80 dark:text-violet-200/80">
            Corrida <span className={NUM}>#{c.id}</span>
            {c.creadaPor && <> de {c.creadaPor}</>} · <span className={NUM}>{entero(c.planesOk)}</span> OK ·{" "}
            <span className={NUM}>{entero(c.planesSinStock)}</span> sin stock ·{" "}
            <span className={NUM}>{entero(c.planesError)}</span> con error ·{" "}
            <span className={NUM}>{entero(c.planesOmitidos)}</span> omitidos de{" "}
            <span className={NUM}>{entero(c.planesPedidos)}</span>
            {local && ejecucion.fase === "frenada" && <> · frenada por un error</>}
          </p>
        </div>
      </div>
      {puedeEjecutar ? (
        <div className="flex flex-wrap gap-2">
          {local ? (
            <button type="button" onClick={() => onVer(c)} className={BOTON_CONTINUAR}>
              <Eye aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Ver progreso
            </button>
          ) : (
            <>
              <button type="button" onClick={() => setConfirmando(true)} disabled={ejecucion.activa} className={BOTON_PELIGRO}>
                <XCircle aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                Cancelar
              </button>
              <button type="button" onClick={() => onVer(c)} disabled={ejecucion.activa} className={BOTON_CONTINUAR}>
                <Play aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                Continuar
              </button>
            </>
          )}
        </div>
      ) : (
        <p className="text-xs text-violet-900/80 dark:text-violet-200/80">La está ejecutando alguien con permiso.</p>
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
            Los <span className={NUM}>{entero(c.planesPendientes)}</span> planes que todavía no se ejecutaron vuelven a
            Planes cerrados. Lo que ya se planificó en el WMS queda como está. Si alguien la está ejecutando en otra
            pestaña, el plan en curso termina igual.
            {cancelar.error && <span className="mt-2 block font-medium text-rose-600 dark:text-rose-400">{cancelar.error.message}</span>}
          </>
        }
        textoConfirmar="Cancelar corrida"
        pendiente={cancelar.isPending}
        onConfirmar={() =>
          cancelar.mutate(c.id, {
            onSuccess: () => {
              setConfirmando(false);
              notificar({ tono: "amber", titulo: `Corrida #${c.id} cancelada.` });
            },
          })
        }
        onCancelar={() => setConfirmando(false)}
      />
    </div>
  );
}

/* ---------------- Historial ---------------- */

/** Corrida en curso (banner), últimas corridas y planes ejecutados recientes. */
export function HistorialCorridas({
  corridas,
  ejecutados,
  puedeEjecutar,
  ejecucion,
  onVerCorrida,
  notificar,
}: {
  corridas: readonly CorridaGrt[];
  /** Planes en estado ok / error / omitida. */
  ejecutados: readonly PlanGrt[];
  puedeEjecutar: boolean;
  ejecucion: EjecucionCorrida;
  /** Abre el diálogo de progreso sobre esa corrida (si no se está siguiendo, la retoma). */
  onVerCorrida: (c: CorridaGrt) => void;
  notificar: (n: NotificacionNueva) => void;
}) {
  const idTitulo = useId();
  const ahora = useAhora();
  const enCurso = corridas.find((c) => c.estado === "en_curso") ?? null;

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
            Corridas y planes ejecutados
          </h2>
          <p className="text-sm text-muted-foreground">Lo que se mandó al WMS en los últimos días.</p>
        </div>
      </div>

      {enCurso && (
        <BannerEnCurso corrida={enCurso} ejecucion={ejecucion} puedeEjecutar={puedeEjecutar} onVer={onVerCorrida} notificar={notificar} />
      )}

      {corridas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Todavía no hay corridas.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <caption className="sr-only">Últimas corridas</caption>
            <thead className="bg-muted text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              <tr>
                <th scope="col" className="px-3 py-2">
                  Estado
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  OK
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Error
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Omit.
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Pedidos
                </th>
                <th scope="col" className="px-3 py-2">
                  Creada por
                </th>
                <th scope="col" className="px-3 py-2">
                  Cuándo
                </th>
                <th scope="col" className="px-3 py-2">
                  Mensaje
                </th>
              </tr>
            </thead>
            <tbody>
              {corridas.map((c) => {
                const e = ESTILO_ESTADO_CORRIDA[c.estado];
                return (
                  <tr key={c.id} className="border-t border-border/60 align-top">
                    <td className="px-3 py-2">
                      <span className={cn(PILL, e.clase)}>
                        {e.texto}
                        {c.cortadaPorFallas && " · 3 fallas"}
                      </span>
                      <span className={cn(NUM, "ml-1.5 text-xs text-muted-foreground")}>#{c.id}</span>
                    </td>
                    <td className={cn(NUM, "px-3 py-2 text-right font-semibold text-emerald-600 dark:text-emerald-400")}>{entero(c.planesOk)}</td>
                    <td className={cn(NUM, "px-3 py-2 text-right font-semibold", c.planesError > 0 ? "text-rose-600 dark:text-rose-400" : "text-muted-foreground")}>
                      {entero(c.planesError)}
                    </td>
                    <td className={cn(NUM, "px-3 py-2 text-right font-semibold", c.planesOmitidos > 0 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
                      {entero(c.planesOmitidos)}
                    </td>
                    <td className={cn(NUM, "px-3 py-2 text-right text-foreground")}>{entero(c.planesPedidos)}</td>
                    <td className="px-3 py-2 text-muted-foreground">{c.creadaPor ?? "—"}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-muted-foreground" title={fechaHora(c.creadaEn)}>
                      {haceTexto(c.creadaEn, ahora)}
                    </td>
                    <td className="max-w-md px-3 py-2 text-xs break-words whitespace-pre-wrap text-muted-foreground">{c.mensaje ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {ejecutados.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-foreground">
            Planes ejecutados (<span className={NUM}>{entero(ejecutados.length)}</span>)
          </h3>
          <ul className="flex flex-col gap-2">
            {ejecutados.map((p) => {
              const e = ESTILO_ESTADO_PLAN[p.estado];
              return (
                <li key={p.id} className={cn("rounded-lg border border-border/70 border-l-4 bg-card", e.borde)}>
                  <details className="group">
                    <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 [&::-webkit-details-marker]:hidden">
                      <ChevronRight
                        aria-hidden
                        className="h-4 w-4 shrink-0 text-amber-500 transition-transform duration-150 ease-out group-open:rotate-90"
                        strokeWidth={1.75}
                      />
                      <span className={cn(PILL, e.clase)}>{e.texto}</span>
                      <span className="font-semibold text-foreground">{p.nombre}</span>
                      {p.bolsas && <span className={cn(PILL, TONO.amber)}>Bolsas</span>}
                      <span className="text-xs text-muted-foreground">
                        {p.marca} · {textoTipoPlan(p)} · <span className={NUM}>{entero(p.cantidadLineas)}</span> lín. ·{" "}
                        <span className={NUM}>{entero(p.unidades)}</span> u.
                      </span>
                      <span className="ml-auto text-xs text-muted-foreground" title={p.ejecutadoEn ? fechaHora(p.ejecutadoEn) : undefined}>
                        {p.ejecutadoEn ? haceTexto(p.ejecutadoEn, ahora) : "—"}
                      </span>
                    </summary>
                    <div className="border-t border-border/60 px-3 py-2 text-sm">
                      <p
                        className={cn(
                          "break-words whitespace-pre-wrap",
                          p.estado === "error" ? "text-rose-700 dark:text-rose-300" : p.estado === "omitida" || p.estado === "sin_stock" ? "text-amber-700 dark:text-amber-300" : "text-foreground"
                        )}
                      >
                        {p.mensaje ?? "Sin mensaje."}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {p.sectorNombre ?? "Sector sugerido"} · {p.pickerSsoId ?? "Sin picker"}
                        {p.corridaId !== null && (
                          <>
                            {" "}
                            · corrida <span className={NUM}>#{p.corridaId}</span>
                          </>
                        )}
                        {p.creadoPor && <> · armado por {p.creadoPor}</>}
                      </p>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {!enCurso && corridas.length > 0 && ejecucion.fase === "inactiva" && (
        <p className="text-xs text-muted-foreground">No hay corridas en curso.</p>
      )}
    </section>
  );
}
