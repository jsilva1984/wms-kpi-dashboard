"use client";

import { useId, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, OctagonX, Play, RefreshCw, Send, Square, XCircle } from "lucide-react";
import { Aviso, BOTON_PELIGRO, BOTON_PRIMARIO, BOTON_SECUNDARIO, Dialogo, INPUT_CLASS } from "@/components/admin/primitivas";
import { entero, ETIQUETA, NUM, PILL } from "@/components/planificar/comunes";
import {
  BOTON_VIOLETA,
  ESTILO_ESTADO_CORRIDA_ECOM,
  ESTILO_ESTADO_OLA,
  minutosEstimados,
  olasHechas,
  textoFiltro,
  type OlaElegida,
} from "@/components/planificar/olas-ecom/comunes";
import { useCrearCorridaOlasEcom, type EjecucionOlasEcom } from "@/hooks/queries/useOlasEcom";
import { cn } from "@/lib/utils";
import {
  CONFIRMACION_CORRIDA,
  CrearCorridaEcomBodySchema,
  FALLAS_SEGUIDAS_PARA_CORTAR,
  PAUSA_SEG_POR_DEFECTO,
  type CorridaEcom,
  type PropuestaOlasEcomResponse,
} from "@/schemas/planificacion/olasEcom";

/** Lo que el usuario eligió en la propuesta para mandar al WMS. */
export interface CorridaNueva {
  filtro: PropuestaOlasEcomResponse["filtro"];
  sector: string;
  picker: string | null;
  modalidad: "SM" | "SU";
  olas: OlaElegida[];
}

/** Olas que se listan en la confirmación (el resto se resume). */
const MAX_LISTA = 50;

/* ---------------- Confirmación ---------------- */

function FormCorrida({
  nueva,
  onCreada,
  onCancelar,
  onReleer,
}: {
  nueva: CorridaNueva;
  onCreada: (c: CorridaEcom) => void;
  onCancelar: () => void;
  onReleer: () => void;
}) {
  const crear = useCrearCorridaOlasEcom();
  const [texto, setTexto] = useState("");
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const idTexto = useId();

  const { olas, filtro } = nueva;
  const pedidos = olas.reduce((s, o) => s + o.pedidos, 0);
  const unidades = olas.reduce((s, o) => s + o.unidades, 0);
  const confirmado = texto === CONFIRMACION_CORRIDA;
  const puede = confirmado && olas.length > 0 && !crear.isPending;
  const conflicto = crear.error?.conflicto === true;

  const onConfirmar = () => {
    if (!puede) return;
    const v = CrearCorridaEcomBodySchema.safeParse({
      confirmacion: texto,
      filtro,
      olas: olas.map((o) => ({ nombre: o.nombre, paqueteIds: o.paqueteIds })),
      pausaSeg: PAUSA_SEG_POR_DEFECTO,
    });
    if (!v.success) {
      setErrorLocal(v.error.issues[0]?.message ?? "Datos inválidos.");
      return;
    }
    setErrorLocal(null);
    crear.mutate(v.data, { onSuccess: onCreada });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">{textoFiltro(filtro)}</span> · sector{" "}
        <span className="font-semibold text-foreground">{nueva.sector}</span> · picker{" "}
        <span className="font-semibold text-foreground">{nueva.picker ?? "sin picker"}</span> · modalidad{" "}
        <span className="font-semibold text-foreground">{nueva.modalidad}</span>
      </p>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(
          [
            ["Olas", entero(olas.length), "text-violet-600 dark:text-violet-400"],
            ["Pedidos", entero(pedidos), "text-blue-600 dark:text-blue-400"],
            ["Unidades", entero(unidades), "text-emerald-600 dark:text-emerald-400"],
            ["Tiempo aprox.", `~${entero(minutosEstimados(olas.length, filtro.tipo))} min`, "text-amber-600 dark:text-amber-400"],
          ] as const
        ).map(([k, v, c]) => (
          <div key={k} className="rounded-lg border border-border/70 bg-muted/30 px-3 py-2">
            <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{k}</dt>
            <dd className={cn(NUM, "text-xl font-bold", c)}>{v}</dd>
          </div>
        ))}
      </dl>

      <ul className="flex max-h-48 flex-col divide-y divide-border/60 overflow-y-auto rounded-lg border border-border/70">
        {olas.slice(0, MAX_LISTA).map((o, i) => (
          <li key={o.paqueteIds[0] ?? i} className="flex flex-wrap items-center gap-2 px-3 py-1.5 text-sm">
            <span className={cn(NUM, "w-8 text-xs text-muted-foreground")}>{i + 1}.</span>
            <span className="font-semibold text-foreground">{o.nombre}</span>
            <span className="ml-auto text-xs text-muted-foreground">
              <span className={cn(NUM, "font-semibold text-foreground")}>{entero(o.pedidos)}</span> ped. ·{" "}
              <span className={cn(NUM, "font-semibold text-foreground")}>{entero(o.unidades)}</span> u.
            </span>
          </li>
        ))}
        {olas.length > MAX_LISTA && (
          <li className="px-3 py-1.5 text-xs text-muted-foreground">
            … y <span className={NUM}>{entero(olas.length - MAX_LISTA)}</span> olas más.
          </li>
        )}
      </ul>

      <div className="flex items-start gap-2 rounded-xl border-2 border-rose-500/60 bg-rose-500/10 p-3 text-sm font-semibold text-rose-700 dark:text-rose-300">
        <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
        <p>
          Esto escribe en el WMS con tu usuario y no se puede deshacer desde el tablero. Se manda una ola por vez, en este
          orden,{" "}
          {PAUSA_SEG_POR_DEFECTO > 0 ? (
            <>
              con <span className={NUM}>{PAUSA_SEG_POR_DEFECTO}</span> s de pausa
            </>
          ) : (
            "sin pausa entre olas"
          )}
          . Si fallan{" "}
          <span className={NUM}>{FALLAS_SEGUIDAS_PARA_CORTAR}</span> olas seguidas, la corrida se detiene sola.
        </p>
      </div>

      <div className="flex flex-col gap-1">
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

      {errorLocal && (
        <Aviso tono="rose" role="alert" onCerrar={() => setErrorLocal(null)}>
          {errorLocal}
        </Aviso>
      )}
      {crear.error && conflicto && (
        <Aviso tono="amber" role="alert">
          <p className="font-semibold">La propuesta cambió en el WMS</p>
          <p className="mt-0.5 font-normal break-words">{crear.error.message}</p>
          <button type="button" onClick={onReleer} className={cn(BOTON_PRIMARIO, "mt-2")}>
            <RefreshCw aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Leer de nuevo
          </button>
        </Aviso>
      )}
      {crear.error && !conflicto && (
        <Aviso tono="rose" role="alert" onCerrar={() => crear.reset()}>
          {crear.error.message}
        </Aviso>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancelar} disabled={crear.isPending} className={BOTON_SECUNDARIO}>
          Cancelar
        </button>
        <button type="button" onClick={onConfirmar} disabled={!puede} aria-busy={crear.isPending} className={BOTON_VIOLETA}>
          {crear.isPending ? (
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
          ) : (
            <Send aria-hidden className="h-4 w-4" strokeWidth={1.75} />
          )}
          {crear.isPending ? "Creando corrida…" : `Planificar ${entero(olas.length)} ${olas.length === 1 ? "ola" : "olas"}`}
        </button>
      </div>
    </div>
  );
}

/* ---------------- Progreso ---------------- */

const CAJA_TONO = {
  emerald: "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
  amber: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  rose: "border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-300",
} as const;

function textoFinal(c: CorridaEcom): { titulo: string; tono: keyof typeof CAJA_TONO; Icono: typeof CheckCircle2 } {
  switch (c.estado) {
    case "completa":
      return { titulo: "Corrida completa", tono: c.olasError > 0 || c.olasOmitidas > 0 ? "amber" : "emerald", Icono: CheckCircle2 };
    case "cortada":
      return {
        titulo: c.cortadaPorFallas ? `Corrida cortada por ${FALLAS_SEGUIDAS_PARA_CORTAR} fallas seguidas` : "Corrida cortada",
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

function ProgresoCorrida({ ejecucion, onCerrar }: { ejecucion: EjecucionOlasEcom; onCerrar: () => void }) {
  const c = ejecucion.corrida;
  if (!c) return null;
  const hechas = olasHechas(c);
  const fraccion = c.olasPedidas > 0 ? hechas / c.olasPedidas : 0;
  const { fase } = ejecucion;
  const final = fase === "terminada" ? textoFinal(c) : null;
  const olas = [...c.olas].sort((a, b) => a.orden - b.orden);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2" role="status" aria-live="polite">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className={cn(PILL, ESTILO_ESTADO_CORRIDA_ECOM[c.estado].clase)}>{ESTILO_ESTADO_CORRIDA_ECOM[c.estado].texto}</span>
          <span className="text-muted-foreground">
            Corrida <span className={NUM}>#{c.id}</span> · {textoFiltro(c)} ·{" "}
            <span className={cn(NUM, "font-semibold text-foreground")}>{entero(hechas)}</span> de{" "}
            <span className={cn(NUM, "font-semibold text-foreground")}>{entero(c.olasPedidas)}</span> olas
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Avance de la corrida"
          aria-valuemin={0}
          aria-valuemax={c.olasPedidas}
          aria-valuenow={hechas}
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
              ["OK", c.olasOk, "text-emerald-600 dark:text-emerald-400"],
              ["Omitidas", c.olasOmitidas, "text-amber-600 dark:text-amber-400"],
              ["Error", c.olasError, "text-rose-600 dark:text-rose-400"],
              ["Canceladas", c.olasCanceladas, "text-muted-foreground"],
              ["Pendientes", c.olasPendientes, "text-violet-600 dark:text-violet-400"],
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
            {ejecucion.esperandoOtro ? "Otra pestaña tiene la ola tomada: reintento en 5 s…" : "Planificando en el WMS…"}
          </span>
          <p className="mt-0.5 font-normal">
            No cierres ni recargues la pestaña: si la cerrás, la corrida queda en curso y la podés continuar después.
          </p>
        </Aviso>
      )}
      {fase === "deteniendo" && (
        <Aviso tono="amber" role="status">
          <span className="inline-flex items-center gap-2 font-semibold">
            <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
            Cancelando…
          </span>
          <p className="mt-0.5 font-normal">La ola en curso termina igual en el WMS; después se cancela la corrida.</p>
        </Aviso>
      )}
      {fase === "frenada" && ejecucion.error && (
        <Aviso tono="rose" role="alert">
          <p className="font-semibold">Se frenó la corrida: falló el pedido al servidor</p>
          <p className="mt-0.5 font-normal break-words whitespace-pre-wrap">{ejecucion.error.message}</p>
          <p className="mt-1 font-normal">No se reintenta solo porque escribe en el WMS. Elegí continuar o cancelar la corrida.</p>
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

      {olas.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className={ETIQUETA}>Olas de la corrida</span>
          <ul className="flex max-h-72 flex-col gap-1.5 overflow-y-auto pr-1">
            {olas.map((o) => {
              const e = ESTILO_ESTADO_OLA[o.estado];
              const actual = fase === "ejecutando" && o.estado === "pendiente" && o.orden === hechas + 1;
              return (
                <li key={o.id} className={cn("flex flex-col gap-0.5 rounded-lg border border-border/70 border-l-4 bg-card px-3 py-1.5", e.borde)}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cn(NUM, "w-8 text-xs text-muted-foreground")}>{o.orden}.</span>
                    <span className={cn(PILL, e.clase)}>
                      {actual && <Loader2 aria-hidden className="h-3 w-3 animate-spin" strokeWidth={1.75} />}
                      {actual ? "En curso" : e.texto}
                    </span>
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
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {fase === "frenada" && (
          <>
            <button type="button" onClick={ejecucion.detener} className={BOTON_PELIGRO}>
              <XCircle aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Cancelar corrida
            </button>
            <button type="button" onClick={ejecucion.continuar} className={BOTON_VIOLETA}>
              <Play aria-hidden className="h-4 w-4" strokeWidth={1.75} />
              Continuar
            </button>
          </>
        )}
        {fase === "ejecutando" && (
          <button type="button" onClick={ejecucion.detener} className={BOTON_PELIGRO}>
            <Square aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            Cancelar
          </button>
        )}
        <button type="button" onClick={onCerrar} className={BOTON_SECUNDARIO}>
          {fase === "terminada" ? "Listo" : "Ocultar"}
        </button>
      </div>
      {ejecucion.activa && (
        <p className="text-right text-xs text-muted-foreground">Ocultar no frena la corrida: sigue mientras esta pantalla esté abierta.</p>
      )}
    </div>
  );
}

/* ---------------- Diálogo ---------------- */

/**
 * Antes de crear: resumen + GUARDAR. Después: progreso del bucle de `siguiente`
 * (el bucle vive en `useEjecucionOlasEcom`, en la pantalla: cerrar el diálogo no lo corta).
 */
export function CorridaOlasDialog({
  abierto,
  onCerrar,
  nueva,
  ejecucion,
  onReleer,
}: {
  abierto: boolean;
  onCerrar: () => void;
  /** Olas elegidas para una corrida nueva (modo confirmar). */
  nueva: CorridaNueva | null;
  ejecucion: EjecucionOlasEcom;
  /** 409: releer la propuesta (y cerrar el diálogo). */
  onReleer: () => void;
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
      titulo={enProgreso ? "Planificando olas Ecom en el WMS" : "Planificar olas Ecom en el WMS"}
      descripcion={
        enProgreso ? "Se manda una ola por vez, con pausa entre olas." : "Revisá las olas elegidas. Se mandan de a una, en este orden."
      }
      acento={enProgreso ? "violet" : "rose"}
      ancho="3xl"
    >
      {enProgreso ? (
        <ProgresoCorrida ejecucion={ejecucion} onCerrar={cerrar} />
      ) : nueva ? (
        <FormCorrida nueva={nueva} onCreada={(c) => ejecucion.iniciar(c)} onCancelar={onCerrar} onReleer={onReleer} />
      ) : null}
    </Dialogo>
  );
}
