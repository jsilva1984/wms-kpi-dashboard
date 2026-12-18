"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Boxes, PackageSearch, PackageX, RefreshCw, Waves } from "lucide-react";
import { Aviso, BOTON_PRIMARIO } from "@/components/admin/primitivas";
import { KpiCard } from "@/components/kpis/KpiCard";
import { ErrorCarga } from "@/components/noecom/Estados";
import { useAhora, type NotificacionNueva } from "@/components/planificar/CabeceraLectura";
import { entero, fechaHora, haceTexto, NUM, tonoLectura } from "@/components/planificar/comunes";
import { RANGO_UNIDADES, type OlaElegida } from "@/components/planificar/olas-ecom/comunes";
import { CorridaOlasDialog, type CorridaNueva } from "@/components/planificar/olas-ecom/CorridaOlasDialog";
import { FiltrosOlasEcom } from "@/components/planificar/olas-ecom/FiltrosOlasEcom";
import { BannerCorridaEnCurso, HistorialOlasEcom } from "@/components/planificar/olas-ecom/HistorialOlasEcom";
import { PropuestaOlasSkeleton } from "@/components/planificar/olas-ecom/OlasEcomSkeleton";
import { PropuestaOlas } from "@/components/planificar/olas-ecom/PropuestaOlas";
import { useSesion } from "@/hooks/queries/useSesion";
import {
  useCorridasOlasEcom,
  useEjecucionOlasEcom,
  usePropuestaOlasEcom,
  type FiltroPropuestaEcom,
} from "@/hooks/queries/useOlasEcom";
import { puede } from "@/lib/auth/permisos";
import { cn } from "@/lib/utils";
import {
  ETIQUETA_TIPO_OLA,
  type CorridaEcom,
  type CourierEcom,
  type PropuestaOlasEcomResponse,
  type TipoOlaEcom,
} from "@/schemas/planificacion/olasEcom";

/* ---------------- Notificaciones (toasts livianos) ---------------- */

type Notificacion = NotificacionNueva & { id: number };

function useNotificaciones() {
  const [lista, setLista] = useState<Notificacion[]>([]);
  const sig = useRef(0);
  const quitar = useCallback((id: number) => setLista((l) => l.filter((n) => n.id !== id)), []);
  const notificar = useCallback(
    (n: NotificacionNueva) => {
      const id = ++sig.current;
      setLista((l) => [...l.slice(-3), { ...n, id }]);
      setTimeout(() => quitar(id), n.tono === "rose" ? 15_000 : 8_000);
    },
    [quitar]
  );
  return { lista, notificar, quitar };
}

function Notificaciones({ lista, onQuitar }: { lista: readonly Notificacion[]; onQuitar: (id: number) => void }) {
  return (
    <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(28rem,calc(100%-2rem))] flex-col gap-2">
      {lista.map((n) => (
        <div key={n.id} className="pointer-events-auto rounded-lg bg-card shadow-lg">
          <Aviso tono={n.tono} role={n.tono === "rose" ? "alert" : "status"} onCerrar={() => onQuitar(n.id)}>
            <p className="font-semibold">{n.titulo}</p>
            {n.detalle && <p className="mt-0.5 font-normal break-words">{n.detalle}</p>}
          </Aviso>
        </div>
      ))}
    </div>
  );
}

/* ---------------- Cabecera de lectura ---------------- */

const PUNTO: Record<"emerald" | "amber" | "rose", string> = {
  emerald: "bg-emerald-500 ring-[3px] ring-emerald-500/20",
  amber: "bg-amber-500 ring-[3px] ring-amber-500/20",
  rose: "bg-rose-500 ring-[3px] ring-rose-500/20",
};

function CabeceraOlas({
  leidoEn,
  leyendo,
  onLeer,
  deshabilitado,
}: {
  leidoEn: string | null;
  leyendo: boolean;
  onLeer: () => void;
  deshabilitado: boolean;
}) {
  const ahora = useAhora(30_000);
  const tono = leidoEn ? tonoLectura(leidoEn, ahora) : "amber";
  return (
    <section
      aria-label="Lectura del WMS"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card p-4 shadow-xs"
    >
      <div className="flex min-w-0 items-center gap-3 text-sm">
        <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", PUNTO[tono], leyendo && "animate-pulse")} />
        <p className="text-muted-foreground">
          {leidoEn ? (
            <>
              Leído del WMS{" "}
              <span className="font-semibold text-foreground" title={fechaHora(leidoEn)}>
                {haceTexto(leidoEn, ahora)}
              </span>
            </>
          ) : (
            "Leyendo los pedidos Ecom pendientes del WMS…"
          )}
          {leyendo && leidoEn && <span className="ml-2 text-xs text-blue-600 dark:text-blue-400">· actualizando…</span>}
        </p>
      </div>
      <button
        type="button"
        onClick={onLeer}
        disabled={leyendo || deshabilitado}
        aria-busy={leyendo}
        title={deshabilitado ? "Esperá a que termine la corrida para releer el WMS" : "Solo lee: no cambia nada en el WMS"}
        className={BOTON_PRIMARIO}
      >
        <RefreshCw aria-hidden className={cn("h-4 w-4", leyendo && "animate-spin")} strokeWidth={1.75} />
        {leyendo ? "Leyendo…" : "Leer de nuevo"}
      </button>
    </section>
  );
}

/* ---------------- Métricas ---------------- */

function Metricas({ datos }: { datos: PropuestaOlasEcomResponse }) {
  const f = datos.filtro;
  const conteo = datos.conteos.find((c) => c.sameday === f.sameday && c.tipo === f.tipo);
  const unidadesOlas = datos.olas.reduce((s, o) => s + o.unidades, 0);
  const pedidosOlas = datos.olas.reduce((s, o) => s + o.pedidos, 0);
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Pedidos pendientes"
          value={entero(conteo?.pedidos ?? 0)}
          icon={PackageSearch}
          status="neutral"
          detalle={`${entero(conteo?.unidades ?? 0)} u. · ${ETIQUETA_TIPO_OLA[f.tipo]}`}
        />
        <KpiCard
          title="Olas propuestas"
          value={entero(datos.olas.length)}
          icon={Waves}
          status="trend"
          detalle={`${entero(pedidosOlas)} pedidos`}
        />
        <KpiCard title="Unidades en olas" value={entero(unidadesOlas)} unit="u." icon={Boxes} status="optimal" />
        <KpiCard
          title="Quedan sin ola"
          value={entero(datos.sobrantes.pedidos)}
          unit="pedidos"
          icon={PackageX}
          status={datos.sobrantes.pedidos > 0 ? "warning" : "optimal"}
          detalle={`${entero(datos.sobrantes.unidades)} u.`}
        />
      </div>
      {datos.descartados > 0 && (
        <p className="text-xs text-amber-700 dark:text-amber-300" title="Filas del WMS con fecha o unidades ilegibles">
          Descartados: <span className={NUM}>{entero(datos.descartados)}</span>
        </p>
      )}
    </div>
  );
}

/* ---------------- Pantalla ---------------- */

/** Planeamiento › Olas Ecom: propuesta en vivo del WMS, selección y corrida ola por ola. */
export function OlasEcom() {
  const { data: sesion } = useSesion();
  const puedeEjecutar = sesion ? puede(sesion, "ecom.planificar_ejecutar") : false;

  const [courier, setCourier] = useState<CourierEcom>("intralog");
  const [sameday, setSameday] = useState(false);
  const [tipo, setTipo] = useState<TipoOlaEcom>("multi");
  const [topes, setTopes] = useState<Record<TipoOlaEcom, number>>(() => ({
    multi: RANGO_UNIDADES.multi.defecto,
    su: RANGO_UNIDADES.su.defecto,
    awada: RANGO_UNIDADES.awada.defecto,
  }));
  const [incluirSu, setIncluirSu] = useState(false);
  const [incompleta, setIncompleta] = useState(false);

  const filtro = useMemo<FiltroPropuestaEcom>(
    () => ({ courier, sameday, tipo, unidades: topes[tipo], incluirSu: tipo === "multi" && incluirSu, incompleta }),
    [courier, sameday, tipo, topes, incluirSu, incompleta]
  );

  const propuestaQ = usePropuestaOlasEcom(filtro);
  const corridasQ = useCorridasOlasEcom();
  const ejecucion = useEjecucionOlasEcom();
  const { lista, notificar, quitar } = useNotificaciones();
  const [dialogo, setDialogo] = useState(false);
  const [nueva, setNueva] = useState<CorridaNueva | null>(null);

  const corridas = corridasQ.data ?? [];
  const enCurso = corridas.find((c) => c.estado === "en_curso") ?? null;

  // Aviso al terminar una corrida (aunque el diálogo esté oculto).
  const faseAnterior = useRef(ejecucion.fase);
  useEffect(() => {
    const antes = faseAnterior.current;
    faseAnterior.current = ejecucion.fase;
    const c = ejecucion.corrida;
    if (antes !== "terminada" && antes !== "inactiva" && ejecucion.fase === "terminada" && c) {
      const tono = c.estado === "completa" && c.olasError === 0 ? "emerald" : c.estado === "cancelada" ? "amber" : "rose";
      notificar({
        tono,
        titulo: `Corrida #${c.id} terminada: ${entero(c.olasOk)} OK, ${entero(c.olasOmitidas)} omitidas, ${entero(c.olasError)} con error, ${entero(c.olasCanceladas)} canceladas.`,
        detalle: c.mensaje ?? undefined,
      });
    }
  }, [ejecucion.fase, ejecucion.corrida, notificar]);

  const datos = propuestaQ.data;
  const actualizando = propuestaQ.isPlaceholderData || propuestaQ.isFetching;
  const corridaActiva = ejecucion.activa || ejecucion.fase === "frenada" || enCurso !== null;
  const bloqueo = corridaActiva
    ? "Hay una corrida en curso: esperá a que termine para planificar otra."
    : actualizando
      ? "Actualizando la propuesta del WMS…"
      : null;

  const releer = () => void propuestaQ.refetch();

  const onPlanificar = (olas: OlaElegida[]) => {
    if (!datos || olas.length === 0) return;
    if (ejecucion.fase === "terminada") ejecucion.reset();
    setNueva({ filtro: datos.filtro, sector: datos.sector, picker: datos.picker, modalidad: datos.modalidad, olas });
    setDialogo(true);
  };

  const onVerCorrida = (c: CorridaEcom) => {
    const siguiendo = ejecucion.corrida?.id === c.id && ejecucion.fase !== "inactiva" && ejecucion.fase !== "terminada";
    if (!siguiendo) ejecucion.iniciar(c);
    setDialogo(true);
  };

  // Los conteos de la propuesta anterior solo sirven si es del mismo courier.
  const conteos = datos && datos.filtro.courier === courier ? datos.conteos : null;

  return (
    <div className="flex flex-col gap-6">
      <CabeceraOlas
        leidoEn={datos?.leidoEn ?? null}
        leyendo={propuestaQ.isFetching}
        onLeer={releer}
        deshabilitado={ejecucion.activa}
      />

      {enCurso && (
        <BannerCorridaEnCurso
          corrida={enCurso}
          ejecucion={ejecucion}
          puedeEjecutar={puedeEjecutar}
          onVer={onVerCorrida}
          onCancelada={(c) => notificar({ tono: "amber", titulo: `Corrida #${c.id} cancelada.` })}
        />
      )}

      <FiltrosOlasEcom
        courier={courier}
        onCourier={setCourier}
        sameday={sameday}
        onSameday={setSameday}
        tipo={tipo}
        onTipo={setTipo}
        unidades={topes[tipo]}
        onUnidades={(n) => setTopes((t) => ({ ...t, [tipo]: n }))}
        incluirSu={incluirSu}
        onIncluirSu={setIncluirSu}
        incompleta={incompleta}
        onIncompleta={setIncompleta}
        conteos={conteos}
      />

      {propuestaQ.isError && (
        <ErrorCarga
          error={propuestaQ.error}
          onReintentar={releer}
          reintentando={propuestaQ.isFetching}
          titulo="No se pudo leer la propuesta del WMS"
        />
      )}

      {!datos ? (
        propuestaQ.isError ? null : <PropuestaOlasSkeleton />
      ) : (
        <div
          className={cn("flex flex-col gap-6 transition-opacity duration-150 ease-out", propuestaQ.isPlaceholderData && "opacity-60")}
          aria-busy={actualizando}
        >
          <Metricas datos={datos} />
          <PropuestaOlas
            key={`${JSON.stringify(datos.filtro)}|${datos.leidoEn}`}
            datos={datos}
            puedeEjecutar={puedeEjecutar}
            bloqueo={bloqueo}
            onPlanificar={onPlanificar}
          />
        </div>
      )}

      {corridasQ.error && !corridasQ.data && (
        <ErrorCarga
          error={corridasQ.error}
          onReintentar={() => void corridasQ.refetch()}
          reintentando={corridasQ.isFetching}
          titulo="No se pudieron cargar las corridas"
        />
      )}
      {corridasQ.data && <HistorialOlasEcom corridas={corridas} />}

      {puedeEjecutar && (
        <CorridaOlasDialog
          abierto={dialogo}
          onCerrar={() => setDialogo(false)}
          nueva={nueva}
          ejecucion={ejecucion}
          onReleer={() => {
            setDialogo(false);
            setNueva(null);
            releer();
          }}
        />
      )}

      <Notificaciones lista={lista} onQuitar={quitar} />
    </div>
  );
}
