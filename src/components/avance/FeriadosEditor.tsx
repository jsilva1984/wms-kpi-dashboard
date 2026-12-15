"use client";

import { useId, useMemo, useState } from "react";
import { CalendarOff, Plus, Trash2 } from "lucide-react";
import { Aviso, BOTON_PRIMARIO, Confirmacion, INPUT_CLASS } from "@/components/admin/primitivas";
import { FeriadosSkeleton } from "@/components/avance/AvanceSkeletons";
import { diaSemanaLargo } from "@/components/avance/fechas";
import { Bloque, Campo } from "@/components/carga-inicial/CargaDatosCI";
import { entero, fechaCorta, NUM } from "@/components/carga-inicial/comunes";
import { ErrorCarga } from "@/components/noecom/Estados";
import { useAgregarFeriado, useFeriados, useQuitarFeriado } from "@/hooks/queries/useAvance";
import { cn } from "@/lib/utils";
import { AgregarFeriadoBodySchema, type Feriado, type FeriadosResponse } from "@/schemas/avance/avance";

/**
 * Bloque "Feriados" de Administración › Maestros (los usa Avance Plan de Carga Inicial y Remanentes).
 * La edición la habilita `puedeEditar` de la respuesta (solo admin).
 */
export function FeriadosEditor() {
  const { data, isPending, error, refetch, isFetching } = useFeriados();

  if (isPending) return <FeriadosSkeleton />;
  if (!data) {
    return (
      <ErrorCarga
        error={error ?? new Error("No se recibieron datos.")}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudieron cargar los feriados"
      />
    );
  }
  return <Editor datos={data} />;
}

function mensajeFeriado(path: PropertyKey | undefined, code: string, mensaje: string): string {
  if (path === "fecha") return "Elegí una fecha válida.";
  if (path === "descripcion" && code === "too_big") return "La descripción no puede superar 120 caracteres.";
  return mensaje;
}

function Editor({ datos }: { datos: FeriadosResponse }) {
  const agregar = useAgregarFeriado();
  const quitar = useQuitarFeriado();
  const idBase = useId();

  const [fecha, setFecha] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [agregado, setAgregado] = useState<string | null>(null);
  const [aQuitar, setAQuitar] = useState<Feriado | null>(null);
  const [quitado, setQuitado] = useState<string | null>(null);

  const puedeEditar = datos.puedeEditar;
  const feriados = useMemo(
    () => [...datos.feriados].sort((a, b) => a.fecha.localeCompare(b.fecha)),
    [datos.feriados]
  );

  const limpiarAvisos = () => {
    setError(null);
    setAgregado(null);
    setQuitado(null);
    agregar.reset();
    quitar.reset();
  };

  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    limpiarAvisos();
    const desc = descripcion.trim();
    const r = AgregarFeriadoBodySchema.safeParse({ fecha, descripcion: desc === "" ? undefined : desc });
    if (!r.success) {
      const issue = r.error.issues[0];
      setError(issue ? mensajeFeriado(issue.path[0], issue.code, issue.message) : "Datos inválidos.");
      return;
    }
    if (feriados.some((f) => f.fecha === r.data.fecha)) {
      setError(`El ${fechaCorta(r.data.fecha)} ya está cargado como feriado.`);
      return;
    }
    const f = r.data.fecha;
    agregar.mutate(r.data, {
      onSuccess: () => {
        setAgregado(f);
        setFecha("");
        setDescripcion("");
      },
    });
  };

  const confirmarQuitar = () => {
    if (aQuitar === null) return;
    const f = aQuitar.fecha;
    quitar.mutate(f, {
      onSuccess: () => {
        setQuitado(f);
        setAQuitar(null);
      },
      onError: () => setAQuitar(null),
    });
  };

  return (
    <Bloque
      titulo="Feriados"
      icono={CalendarOff}
      acento="violet"
      descripcion="Los feriados no cuentan como días hábiles en Avance Plan (Carga Inicial y Remanentes)."
    >
      <div className="flex flex-col gap-6">
        {puedeEditar && (
          <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
            <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-[12rem_1fr_auto]">
              <Campo etiqueta="Fecha" htmlFor={`${idBase}-fecha`}>
                <input
                  id={`${idBase}-fecha`}
                  type="date"
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  className={cn(INPUT_CLASS, NUM)}
                />
              </Campo>
              <Campo etiqueta="Descripción (opcional)" htmlFor={`${idBase}-desc`}>
                <input
                  id={`${idBase}-desc`}
                  type="text"
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  maxLength={120}
                  placeholder="Ej.: Día de la Independencia"
                  className={INPUT_CLASS}
                />
              </Campo>
              <button
                type="submit"
                disabled={agregar.isPending}
                aria-busy={agregar.isPending}
                className={cn(BOTON_PRIMARIO, "mb-0.5 self-end")}
              >
                <Plus aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                {agregar.isPending ? "Agregando…" : "Agregar"}
              </button>
            </div>

            {error && (
              <Aviso tono="rose" role="alert" onCerrar={() => setError(null)}>
                {error}
              </Aviso>
            )}
            {agregar.error && (
              <Aviso tono="rose" role="alert" onCerrar={() => agregar.reset()}>
                {agregar.error.message}
              </Aviso>
            )}
            {agregado && (
              <Aviso tono="emerald" role="status" onCerrar={() => setAgregado(null)}>
                Se agregó el feriado del <span className={NUM}>{fechaCorta(agregado)}</span>.
              </Aviso>
            )}
          </form>
        )}

        <div className="flex flex-col gap-3">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Feriados cargados (<span className={NUM}>{entero(feriados.length)}</span>)
          </h3>

          {quitar.error && (
            <Aviso tono="rose" role="alert" onCerrar={() => quitar.reset()}>
              {quitar.error.message}
            </Aviso>
          )}
          {quitado && (
            <Aviso tono="emerald" role="status" onCerrar={() => setQuitado(null)}>
              Se quitó el feriado del <span className={NUM}>{fechaCorta(quitado)}</span>.
            </Aviso>
          )}

          {feriados.length === 0 ? (
            <p className="rounded-lg border border-dashed border-violet-500/40 bg-violet-500/5 px-4 py-6 text-center text-sm text-muted-foreground">
              Todavía no hay feriados cargados.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {feriados.map((f) => {
                const quitando = quitar.isPending && quitar.variables === f.fecha;
                return (
                  <li
                    key={f.fecha}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/70 border-l-4 border-l-violet-500 bg-card px-4 py-2.5"
                  >
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-1">
                      <span className={cn(NUM, "font-semibold text-violet-700 dark:text-violet-300")}>
                        {fechaCorta(f.fecha)}
                      </span>
                      <span className="text-xs font-medium text-muted-foreground capitalize">
                        {diaSemanaLargo(f.fecha)}
                      </span>
                      {f.descripcion && <span className="text-sm text-foreground">{f.descripcion}</span>}
                    </div>
                    {puedeEditar && (
                      <button
                        type="button"
                        onClick={() => {
                          limpiarAvisos();
                          setAQuitar(f);
                        }}
                        disabled={quitando}
                        aria-busy={quitando}
                        aria-label={`Quitar el feriado del ${fechaCorta(f.fecha)}`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/5 px-2.5 text-sm font-semibold text-rose-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 disabled:pointer-events-none disabled:opacity-50 dark:text-rose-300"
                      >
                        <Trash2 aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {quitando ? "Quitando…" : "Quitar"}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <Confirmacion
        abierto={aQuitar !== null}
        titulo="Quitar feriado"
        mensaje={
          <>
            El <span className={cn(NUM, "font-semibold text-foreground")}>{aQuitar ? fechaCorta(aQuitar.fecha) : ""}</span>
            {aQuitar?.descripcion ? ` (${aQuitar.descripcion})` : ""} vuelve a contar como día hábil si cae de
            lunes a viernes. Cambia el Avance Plan de Carga Inicial y de Remanentes.
          </>
        }
        textoConfirmar={quitar.isPending ? "Quitando…" : "Quitar feriado"}
        pendiente={quitar.isPending}
        onConfirmar={confirmarQuitar}
        onCancelar={() => {
          if (!quitar.isPending) setAQuitar(null);
        }}
      />
    </Bloque>
  );
}
