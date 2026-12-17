"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Aviso, Confirmacion } from "@/components/admin/primitivas";
import { ErrorCarga } from "@/components/noecom/Estados";
import { ArbolLineas, filtroDeModalidad, type ModalidadB2b } from "@/components/planificar/ArbolLineas";
import { ArmarPlan } from "@/components/planificar/ArmarPlan";
import { CabeceraLectura, type NotificacionNueva } from "@/components/planificar/CabeceraLectura";
import { entero, NUM } from "@/components/planificar/comunes";
import { CorridaDialog } from "@/components/planificar/CorridaDialog";
import { HistorialCorridas } from "@/components/planificar/HistorialCorridas";
import { PlanesCerrados } from "@/components/planificar/PlanesCerrados";
import { PlanificarSkeleton } from "@/components/planificar/PlanificarSkeleton";
import { useCorridasGrt, useEjecucionCorrida, useLineasGrt, usePlanesGrt } from "@/hooks/queries/usePlanificar";
import { claveLinea } from "@/lib/planificacion/grtReglas";
import type { CorridaGrt, LineaGrt, PlanGrt, TipoGrt } from "@/schemas/planificacion/grt";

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

/* ---------------- Pantalla ---------------- */

/** Planificar pedidos No Ecom (Reposición y B2B): lectura del WMS, armado, planes cerrados, corridas. */
export function PlanificarPedidos() {
  const lineasQ = useLineasGrt();
  const planesQ = usePlanesGrt();
  const corridasQ = useCorridasGrt();
  const ejecucion = useEjecucionCorrida();
  const { lista, notificar, quitar } = useNotificaciones();

  const [tipo, setTipo] = useState<TipoGrt>("REP");
  const [modalidad, setModalidad] = useState<ModalidadB2b>({ esPes: null, retira: null });
  const [marcaId, setMarcaId] = useState<string | null>(null);
  const [grupos, setGrupos] = useState<ReadonlySet<string>>(() => new Set());
  const [elegidas, setElegidas] = useState<ReadonlySet<string>>(() => new Set());
  const [cambio, setCambio] = useState<{ aplicar: () => void } | null>(null);
  const [dialogo, setDialogo] = useState(false);
  const [planesCorrida, setPlanesCorrida] = useState<PlanGrt[]>([]);

  const lineas = useMemo(() => lineasQ.data?.lineas ?? [], [lineasQ.data]);
  const porClave = useMemo(() => new Map(lineas.map((l) => [claveLinea(l), l] as const)), [lineas]);
  // Las elegidas que ya no figuran en la última lectura se caen solas.
  const lineasElegidas = useMemo(() => {
    const r: LineaGrt[] = [];
    for (const k of elegidas) {
      const l = porClave.get(k);
      if (l) r.push(l);
    }
    return r;
  }, [elegidas, porClave]);

  const filtro = useMemo(() => filtroDeModalidad(tipo, modalidad), [tipo, modalidad]);
  const marca = useMemo(() => {
    if (marcaId === null) return null;
    const l = lineas.find((x) => x.marcaId === marcaId);
    return l ? { marcaId, seller: l.seller } : null;
  }, [lineas, marcaId]);

  const planes = useMemo(() => planesQ.data?.planes ?? [], [planesQ.data]);
  const abiertos = useMemo(() => planes.filter((p) => p.estado === "cerrado" || p.estado === "pendiente"), [planes]);
  const ejecutados = useMemo(() => planes.filter((p) => p.estado === "ok" || p.estado === "error" || p.estado === "omitida"), [planes]);
  const corridas = corridasQ.data ?? [];
  const hayEnCurso = corridas.some((c) => c.estado === "en_curso");

  // Aviso al terminar una corrida (aunque el diálogo esté oculto).
  const faseAnterior = useRef(ejecucion.fase);
  useEffect(() => {
    const antes = faseAnterior.current;
    faseAnterior.current = ejecucion.fase;
    const c = ejecucion.corrida;
    if (antes !== "terminada" && ejecucion.fase === "terminada" && c) {
      const tono = c.estado === "completa" && c.planesError === 0 ? "emerald" : c.estado === "cancelada" ? "amber" : "rose";
      notificar({
        tono,
        titulo: `Corrida #${c.id} terminada: ${entero(c.planesOk)} OK, ${entero(c.planesError)} con error, ${entero(c.planesOmitidos)} omitidos.`,
        detalle: c.mensaje ?? undefined,
      });
    }
  }, [ejecucion.fase, ejecucion.corrida, notificar]);

  /** Cambiar tipo, marca o modalidad con líneas elegidas vacía el plan: se pide confirmación. */
  const conConfirmacion = (aplicar: () => void) => {
    if (lineasElegidas.length === 0) {
      setElegidas(new Set());
      aplicar();
    } else {
      setCambio({ aplicar });
    }
  };

  const onElegir = useCallback((claves: string[], valor: boolean) => {
    setElegidas((s) => {
      const n = new Set(s);
      for (const k of claves) {
        if (valor) n.add(k);
        else n.delete(k);
      }
      return n;
    });
  }, []);

  const onVerCorrida = (c: CorridaGrt) => {
    const siguiendo = ejecucion.corrida?.id === c.id && ejecucion.fase !== "inactiva" && ejecucion.fase !== "terminada";
    if (!siguiendo) ejecucion.iniciar(c);
    setDialogo(true);
  };

  const onPlanificar = (elegidos: PlanGrt[]) => {
    if (elegidos.length === 0) return;
    if (ejecucion.fase === "terminada") ejecucion.reset();
    setPlanesCorrida(elegidos);
    setDialogo(true);
  };

  if (lineasQ.isPending) return <PlanificarSkeleton />;
  if (!lineasQ.data) {
    return (
      <ErrorCarga
        error={lineasQ.error ?? new Error("No se recibieron datos.")}
        onReintentar={() => void lineasQ.refetch()}
        reintentando={lineasQ.isFetching}
        titulo="No se pudo cargar Planificar pedidos"
      />
    );
  }
  const datos = lineasQ.data;
  const bloqueadoCorrida = ejecucion.activa || ejecucion.fase === "frenada" || hayEnCurso;

  return (
    <div className="flex flex-col gap-6">
      {lineasQ.isError && (
        <ErrorCarga error={lineasQ.error} onReintentar={() => void lineasQ.refetch()} reintentando={lineasQ.isFetching} />
      )}

      <CabeceraLectura datos={datos} notificar={notificar} deshabilitado={ejecucion.activa} />

      {datos.leidoEn !== null && (
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <ArbolLineas
            lineas={lineas}
            tipo={tipo}
            onTipo={(t) => {
              if (t !== tipo) conConfirmacion(() => setTipo(t));
            }}
            modalidad={modalidad}
            onModalidad={(m) => conConfirmacion(() => setModalidad(m))}
            marcaId={marcaId}
            onMarca={(id) => {
              if (id !== marcaId) conConfirmacion(() => setMarcaId(id));
            }}
            grupos={grupos}
            onGrupos={setGrupos}
            elegidas={elegidas}
            onElegir={onElegir}
            deshabilitado={false}
          />
          <ArmarPlan
            lineas={lineasElegidas}
            tipo={tipo}
            filtro={filtro}
            marca={marca}
            onVaciar={() => setElegidas(new Set())}
            onCerrado={() => setElegidas(new Set())}
            notificar={notificar}
            deshabilitado={false}
          />
        </div>
      )}

      {planesQ.error && !planesQ.data && (
        <ErrorCarga
          error={planesQ.error}
          onReintentar={() => void planesQ.refetch()}
          reintentando={planesQ.isFetching}
          titulo="No se pudieron cargar los planes"
        />
      )}
      {planesQ.data && (
        <PlanesCerrados
          planes={abiertos}
          puedeEjecutar={datos.puedeEjecutar}
          bloqueado={bloqueadoCorrida}
          onPlanificar={onPlanificar}
          notificar={notificar}
        />
      )}

      {corridasQ.error && !corridasQ.data && (
        <ErrorCarga
          error={corridasQ.error}
          onReintentar={() => void corridasQ.refetch()}
          reintentando={corridasQ.isFetching}
          titulo="No se pudieron cargar las corridas"
        />
      )}
      {(corridasQ.data || ejecutados.length > 0) && (
        <HistorialCorridas
          corridas={corridas}
          ejecutados={ejecutados}
          puedeEjecutar={datos.puedeEjecutar}
          ejecucion={ejecucion}
          onVerCorrida={onVerCorrida}
          notificar={notificar}
        />
      )}

      {datos.puedeEjecutar && (
        <CorridaDialog abierto={dialogo} onCerrar={() => setDialogo(false)} planes={planesCorrida} ejecucion={ejecucion} />
      )}

      <Confirmacion
        abierto={cambio !== null}
        titulo="Vaciar el plan en armado"
        mensaje={
          <>
            El plan en armado tiene <span className={`${NUM} font-semibold text-foreground`}>{entero(lineasElegidas.length)}</span>{" "}
            líneas. Un plan es de una sola marca, un solo tipo y (en B2B) una sola modalidad: si cambiás, se vacía.
          </>
        }
        textoConfirmar="Cambiar y vaciar"
        onConfirmar={() => {
          if (!cambio) return;
          setElegidas(new Set());
          cambio.aplicar();
          setCambio(null);
        }}
        onCancelar={() => setCambio(null)}
      />

      <Notificaciones lista={lista} onQuitar={quitar} />
    </div>
  );
}
