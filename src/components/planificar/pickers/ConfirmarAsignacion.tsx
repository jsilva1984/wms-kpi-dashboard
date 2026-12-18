"use client";

import { AlertTriangle, CheckCircle2, CircleMinus, Loader2, UsersRound, XCircle } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, BOTON_SECUNDARIO, Dialogo } from "@/components/admin/primitivas";
import { entero, NUM, PILL, TONO } from "@/components/planificar/comunes";
import type { OlaElegidaPickers } from "@/components/planificar/pickers/comunes";
import { cn } from "@/lib/utils";
import type { ResultadoAsignacion } from "@/schemas/planificacion/pickers";

/* ---------------- Confirmación ---------------- */

export function ConfirmarAsignacionDialog({
  abierto,
  olas,
  pendiente,
  error,
  onConfirmar,
  onCancelar,
}: {
  abierto: boolean;
  olas: readonly OlaElegidaPickers[];
  /** Escribiendo en el WMS: no se puede cerrar ni cancelar. */
  pendiente: boolean;
  /** Error de validación o del pedido HTTP. */
  error: string | null;
  onConfirmar: () => void;
  onCancelar: () => void;
}) {
  const pickers = olas.reduce((s, o) => s + o.pickers, 0);
  const unidades = olas.reduce((s, o) => s + o.unidades, 0);
  const corregidas = olas.filter((o) => o.pickers !== o.pickersRegla).length;
  const cerrar = () => {
    if (!pendiente) onCancelar();
  };

  return (
    <Dialogo
      abierto={abierto}
      onCerrar={cerrar}
      titulo="Asignar pickers en el WMS"
      descripcion="Se guarda la agrupación de cada ola, una por una. Si una falla, se sigue con las demás."
      acento="rose"
      ancho="3xl"
    >
      <div className="flex flex-col gap-4">
        <dl className="grid grid-cols-3 gap-2">
          {(
            [
              ["Olas", entero(olas.length), "text-violet-600 dark:text-violet-400"],
              ["Pickers", entero(pickers), "text-blue-600 dark:text-blue-400"],
              ["Unidades", entero(unidades), "text-emerald-600 dark:text-emerald-400"],
            ] as const
          ).map(([k, v, c]) => (
            <div key={k} className="rounded-lg border border-border/70 bg-muted/30 px-3 py-2">
              <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{k}</dt>
              <dd className={cn(NUM, "text-xl font-bold", c)}>{v}</dd>
            </div>
          ))}
        </dl>

        <ul className="flex max-h-64 flex-col divide-y divide-border/60 overflow-y-auto rounded-lg border border-border/70">
          {olas.map((o) => (
            <li key={o.pickingId} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-3 py-1.5 text-sm">
              <span className={cn(NUM, "text-xs text-muted-foreground")}>{o.nombre}</span>
              <span aria-hidden className="text-muted-foreground">
                →
              </span>
              <span className="font-semibold text-foreground">{o.nombreAgrupacion}</span>
              <span className="ml-auto inline-flex items-center gap-2 text-xs text-muted-foreground">
                <span>
                  <span className={cn(NUM, "font-semibold text-foreground")}>{entero(o.unidades)}</span> u.
                </span>
                <span className={cn(PILL, o.pickers !== o.pickersRegla ? TONO.violet : TONO.blue)}>
                  <span className={NUM}>{entero(o.pickers)}</span> {o.pickers === 1 ? "picker" : "pickers"}
                  {o.pickers !== o.pickersRegla && " · corregido"}
                </span>
              </span>
            </li>
          ))}
        </ul>
        {corregidas > 0 && (
          <p className="-mt-2 text-xs text-violet-700 dark:text-violet-300">
            <span className={NUM}>{entero(corregidas)}</span> {corregidas === 1 ? "ola tiene" : "olas tienen"} pickers corregidos a mano
            (queda registrado).
          </p>
        )}

        <div className="flex items-start gap-2 rounded-xl border-2 border-rose-500/60 bg-rose-500/10 p-3 text-sm font-semibold text-rose-700 dark:text-rose-300">
          <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          <p>
            Esto escribe en el WMS con tu usuario: guarda la agrupación y la cantidad de pickers de cada ola. No se puede deshacer
            desde el tablero.
          </p>
        </div>

        {error && (
          <Aviso tono="rose" role="alert">
            {error}
          </Aviso>
        )}

        {pendiente && (
          <Aviso tono="violet" role="status">
            <span className="inline-flex items-center gap-2 font-semibold">
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
              Asignando en el WMS…
            </span>
            <p className="mt-0.5 font-normal">No cierres ni recargues la pestaña hasta que termine.</p>
          </Aviso>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={cerrar} disabled={pendiente} className={BOTON_SECUNDARIO}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirmar}
            disabled={pendiente || olas.length === 0}
            aria-busy={pendiente}
            className={BOTON_PRIMARIO}
          >
            {pendiente ? (
              <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            ) : (
              <UsersRound aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            {pendiente ? (
              "Asignando…"
            ) : (
              <>
                Asignar <span className={NUM}>{entero(olas.length)}</span> {olas.length === 1 ? "ola" : "olas"}
              </>
            )}
          </button>
        </div>
      </div>
    </Dialogo>
  );
}

/* ---------------- Resultados ---------------- */

const GRIS = "border-border bg-muted/50 text-muted-foreground";

const ESTILO_RESULTADO = {
  ok: { texto: "OK", pill: TONO.emerald, borde: "border-l-emerald-500", Icono: CheckCircle2, icono: "text-emerald-600 dark:text-emerald-400" },
  omitida: { texto: "Omitida", pill: GRIS, borde: "border-l-border", Icono: CircleMinus, icono: "text-muted-foreground" },
  error: { texto: "Error", pill: TONO.rose, borde: "border-l-rose-500", Icono: XCircle, icono: "text-rose-600 dark:text-rose-400" },
} as const;

/** Resultado de la última asignación, ola por ola. */
export function ResultadosAsignacion({ resultados, onCerrar }: { resultados: readonly ResultadoAsignacion[]; onCerrar: () => void }) {
  const ok = resultados.filter((r) => r.estado === "ok").length;
  const omitidas = resultados.filter((r) => r.estado === "omitida").length;
  const errores = resultados.filter((r) => r.estado === "error").length;
  const sinRegistrar = resultados.filter((r) => !r.registrada && r.estado === "ok").length;
  const tono = errores > 0 ? "border-t-rose-500" : sinRegistrar > 0 || omitidas > 0 ? "border-t-amber-500" : "border-t-emerald-500";

  return (
    <section
      aria-label="Resultado de la asignación"
      role="status"
      aria-live="polite"
      className={cn("flex flex-col gap-3 rounded-xl border border-border/70 border-t-2 bg-card p-5 shadow-xs", tono)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold tracking-tight text-foreground">Resultado de la asignación</h2>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn(PILL, TONO.emerald)}>
            <span className={NUM}>{entero(ok)}</span> OK
          </span>
          {omitidas > 0 && (
            <span className={cn(PILL, GRIS)}>
              <span className={NUM}>{entero(omitidas)}</span> {omitidas === 1 ? "omitida" : "omitidas"}
            </span>
          )}
          {errores > 0 && (
            <span className={cn(PILL, TONO.rose)}>
              <span className={NUM}>{entero(errores)}</span> con error
            </span>
          )}
          <button type="button" onClick={onCerrar} className={cn(BOTON_SECUNDARIO, "h-8 px-2.5")}>
            Cerrar
          </button>
        </div>
      </div>

      <ul className="flex flex-col gap-1.5">
        {resultados.map((r) => {
          const e = ESTILO_RESULTADO[r.estado];
          return (
            <li key={r.pickingId} className={cn("flex flex-col gap-1 rounded-lg border border-border/70 border-l-4 bg-card px-3 py-2", e.borde)}>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <e.Icono aria-hidden className={cn("h-4 w-4 shrink-0", e.icono)} strokeWidth={1.75} />
                <span className={cn(PILL, e.pill)}>{e.texto}</span>
                <span className={cn(NUM, "font-semibold text-foreground")}>{r.nombre}</span>
                {r.estado === "ok" && r.agrupacionNombre && (
                  <span className="text-emerald-700 dark:text-emerald-300">
                    → <span className="font-semibold">{r.agrupacionNombre}</span>
                  </span>
                )}
                {r.estado === "ok" && (
                  <span className="ml-auto text-xs text-muted-foreground">
                    <span className={cn(NUM, "font-semibold text-blue-600 dark:text-blue-400")}>{entero(r.pickers)}</span>{" "}
                    {r.pickers === 1 ? "picker" : "pickers"}
                  </span>
                )}
              </div>
              {r.mensaje && (
                <p
                  className={cn(
                    "pl-6 text-xs break-words whitespace-pre-wrap",
                    r.estado === "error" ? "text-rose-700 dark:text-rose-300" : "text-muted-foreground"
                  )}
                >
                  {r.mensaje}
                </p>
              )}
              {!r.registrada && r.estado === "ok" && (
                <Aviso tono="amber" className="ml-6 py-1.5 text-xs">
                  Se guardó en el WMS pero no se registró en el historial del tablero.
                </Aviso>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
