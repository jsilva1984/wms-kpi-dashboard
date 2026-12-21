"use client";

import { useId, useState } from "react";
import { Info, RefreshCw, UsersRound, Waves } from "lucide-react";
import { BOTON_SECUNDARIO } from "@/components/admin/primitivas";
import { ErrorCarga } from "@/components/noecom/Estados";
import { entero, fechaHora, NUM, PILL, TONO } from "@/components/planificar/comunes";
import { ConfirmarAsignacionDialog, ResultadosAsignacion } from "@/components/planificar/pickers/ConfirmarAsignacion";
import { ESTILO_REGLA, type OlaElegidaPickers } from "@/components/planificar/pickers/comunes";
import { TablaOlasPickersSkeleton } from "@/components/planificar/pickers/PickersSkeleton";
import { TablaOlasPickers } from "@/components/planificar/pickers/TablaOlasPickers";
import { useAsignarPickers, useOlasPickers } from "@/hooks/queries/usePickers";
import { fmtHora } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  AsignarPickersBodySchema,
  ETIQUETA_REGLA,
  MAX_PICKERS_POR_OLA,
  UNIDADES_POR_PICKER,
  UNIDADES_POR_PICKER_CAL_PERF_PISO_3,
  UNIDADES_POR_PICKER_ECOM,
  type ResultadoAsignacion,
} from "@/schemas/planificacion/pickers";

/* ---------------- Reglas ---------------- */

function Reglas() {
  const tarjetas = [
    {
      regla: "cal_perf" as const,
      texto: (
        <>
          piso <span className={NUM}>1</span> → <span className={NUM}>1</span> picker · piso <span className={NUM}>3</span> →{" "}
          <span className={NUM}>1</span> cada <span className={NUM}>{entero(UNIDADES_POR_PICKER_CAL_PERF_PISO_3)}</span> u.
        </>
      ),
    },
    {
      regla: "resto" as const,
      texto: (
        <>
          cada piso → <span className={NUM}>1</span> picker cada <span className={NUM}>{entero(UNIDADES_POR_PICKER)}</span> u.
        </>
      ),
    },
    {
      regla: "ecom" as const,
      texto: (
        <>
          SU / MU · cada piso → <span className={NUM}>1</span> picker cada{" "}
          <span className={NUM}>{entero(UNIDADES_POR_PICKER_ECOM)}</span> u.
        </>
      ),
    },
  ];
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {tarjetas.map((t) => {
          const e = ESTILO_REGLA[t.regla];
          return (
            <div key={t.regla} className={cn("flex items-center gap-3 rounded-xl border border-l-4 px-4 py-3", e.caja, e.borde)}>
              <span className={cn(PILL, e.pill)}>{ETIQUETA_REGLA[t.regla]}</span>
              <p className={cn("text-sm font-medium", e.texto)}>{t.texto}</p>
            </div>
          );
        })}
      </div>
      <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Info aria-hidden className="h-3.5 w-3.5 text-violet-500" strokeWidth={1.75} />
        Solo olas planificadas en el tablero (sin AWADA ni Ecom SM). Tope{" "}
        <span className={cn(NUM, "font-semibold text-foreground")}>{MAX_PICKERS_POR_OLA}</span> pickers por ola. Siempre se
        redondea hacia arriba.
      </p>
    </div>
  );
}

/* ---------------- Pestaña Olas ---------------- */

/** Planeamiento › Asignar pickers › Olas: olas PI_PENDIENTE sin agrupación del WMS y asignación. */
export function OlasPickers() {
  const idTitulo = useId();
  const olasQ = useOlasPickers();
  const asignar = useAsignarPickers();
  const [aConfirmar, setAConfirmar] = useState<OlaElegidaPickers[] | null>(null);
  const [errorConfirmar, setErrorConfirmar] = useState<string | null>(null);
  const [resultados, setResultados] = useState<ResultadoAsignacion[] | null>(null);

  const datos = olasQ.data;
  const escribiendo = asignar.isPending;
  const olas = datos?.olas ?? [];
  const unidades = olas.reduce((s, o) => s + o.unidades, 0);

  const onAsignar = (elegidas: OlaElegidaPickers[]) => {
    setErrorConfirmar(null);
    setAConfirmar(elegidas);
  };

  const onConfirmar = () => {
    if (!aConfirmar || escribiendo) return;
    const v = AsignarPickersBodySchema.safeParse({
      olas: aConfirmar.map((o) => ({ pickingId: o.pickingId, nombreAgrupacion: o.nombreAgrupacion, pickers: o.pickers })),
    });
    if (!v.success) {
      setErrorConfirmar(v.error.issues[0]?.message ?? "Datos inválidos.");
      return;
    }
    setErrorConfirmar(null);
    asignar.mutate(v.data, {
      onSuccess: (r) => {
        setResultados(r.resultados);
        setAConfirmar(null);
      },
      onError: (e) => setErrorConfirmar(e.message),
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <Reglas />

      {resultados && <ResultadosAsignacion resultados={resultados} onCerrar={() => setResultados(null)} />}

      {olasQ.isError && (
        <ErrorCarga
          error={olasQ.error}
          onReintentar={() => void olasQ.refetch()}
          reintentando={olasQ.isFetching}
          titulo="No se pudieron leer las olas del WMS"
        />
      )}

      <section
        aria-labelledby={idTitulo}
        aria-busy={olasQ.isFetching || escribiendo}
        className="flex flex-col rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="rounded-lg bg-blue-500/10 p-2 text-blue-600 dark:text-blue-400">
              <Waves aria-hidden className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <div className="min-w-0">
              <h2 id={idTitulo} className="text-base font-semibold tracking-tight text-foreground">
                Olas del tablero en PI_PENDIENTE sin agrupación
              </h2>
              <p className="text-sm text-muted-foreground">Nombre de agrupación = nombre de la ola (se puede editar).</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {datos && (
              <span className={cn(PILL, TONO.blue)}>
                <span className={NUM}>{entero(olas.length)}</span> {olas.length === 1 ? "ola" : "olas"} ·{" "}
                <span className={NUM}>{entero(unidades)}</span> u.
              </span>
            )}
            {datos && (
              <span className="text-xs text-muted-foreground" title={fechaHora(datos.leidoEn)}>
                Leído <span className={cn(NUM, "font-semibold text-foreground")}>{fmtHora.format(new Date(datos.leidoEn))}</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => void olasQ.refetch()}
              disabled={olasQ.isFetching || escribiendo}
              aria-busy={olasQ.isFetching}
              title="Solo lee: no cambia nada en el WMS"
              className={cn(BOTON_SECUNDARIO, "h-8 px-2.5")}
            >
              <RefreshCw aria-hidden className={cn("h-4 w-4 text-blue-500", olasQ.isFetching && "animate-spin")} strokeWidth={1.75} />
              {olasQ.isFetching ? "Leyendo…" : "Actualizar"}
            </button>
          </div>
        </div>

        {!datos ? (
          olasQ.isError ? null : <TablaOlasPickersSkeleton />
        ) : olas.length === 0 ? (
          <div className="flex flex-col items-center gap-3 border-t border-border/70 px-6 py-12 text-center">
            <div className="rounded-xl bg-emerald-500/10 p-3 text-emerald-600 dark:text-emerald-400">
              <UsersRound aria-hidden className="h-6 w-6" strokeWidth={1.75} />
            </div>
            <p className="text-sm font-semibold text-foreground">No hay olas esperando pickers</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Todas las olas planificadas en el tablero en PI_PENDIENTE ya tienen agrupación. Cuando planifiques pedidos u olas Ecom SU nuevas, van a aparecer acá.
            </p>
          </div>
        ) : (
          <div className={cn("transition-opacity duration-150 ease-out", olasQ.isFetching && "opacity-60")}>
            <TablaOlasPickers
              key={datos.leidoEn}
              olas={olas}
              puedeAsignar={datos.puedeAsignar}
              deshabilitado={escribiendo || olasQ.isFetching}
              onAsignar={onAsignar}
            />
          </div>
        )}
      </section>

      {datos?.puedeAsignar && (
        <ConfirmarAsignacionDialog
          abierto={aConfirmar !== null}
          olas={aConfirmar ?? []}
          pendiente={escribiendo}
          error={errorConfirmar}
          onConfirmar={onConfirmar}
          onCancelar={() => {
            setAConfirmar(null);
            setErrorConfirmar(null);
          }}
        />
      )}
    </div>
  );
}
