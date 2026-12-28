"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Aviso, Confirmacion } from "@/components/admin/primitivas";
import { ErrorCarga } from "@/components/noecom/Estados";
import { ArbolLineas, filtroDeModalidad, type ModalidadB2b } from "@/components/planificar/ArbolLineas";
import { ArmarPlan } from "@/components/planificar/ArmarPlan";
import { BolsasPanel } from "@/components/planificar/BolsasPanel";
import { CabeceraLectura, type NotificacionNueva } from "@/components/planificar/CabeceraLectura";
import { entero, NUM } from "@/components/planificar/comunes";
import { CorridaDialog } from "@/components/planificar/CorridaDialog";
import { HistorialCorridas } from "@/components/planificar/HistorialCorridas";
import { PlanesCerrados } from "@/components/planificar/PlanesCerrados";
import { PlanificarSkeleton } from "@/components/planificar/PlanificarSkeleton";
import { MandarARevision, PedidosEnRevision } from "@/components/planificar/Revision";
import { SelectorVista, type VistaPlanificar } from "@/components/planificar/SelectorVista";
import { useCorridasGrt, useEjecucionCorrida, useLineasGrt, usePlanesGrt } from "@/hooks/queries/usePlanificar";
import { useRevision } from "@/hooks/queries/useRevision";
import { esMarcaAwada } from "@/lib/planificacion/grtAwada";
import { localesBolsas } from "@/lib/planificacion/grtBolsas";
import { claveLinea, esGrupoBolsas } from "@/lib/planificacion/grtReglas";
import { cn } from "@/lib/utils";
import { MARCA_AWADA, type CorridaGrt, type LineaGrt, type ModoGrt, type PlanGrt, type TipoGrt } from "@/schemas/planificacion/grt";

/* ---------------- Selector de modo (Otras marcas | AWADA) ---------------- */

function SelectorModo({
  modo,
  onModo,
  cuentas,
}: {
  modo: ModoGrt;
  onModo: (m: ModoGrt) => void;
  cuentas: Record<ModoGrt, number>;
}) {
  const opciones = [
    { valor: "otras", texto: "Otras marcas", activo: "bg-blue-500 text-white shadow-sm shadow-blue-500/30", anillo: "focus-visible:ring-blue-500" },
    { valor: "awada", texto: MARCA_AWADA, activo: "bg-amber-500 text-white shadow-sm shadow-amber-500/30", anillo: "focus-visible:ring-amber-500" },
  ] as const;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div role="radiogroup" aria-label="Qué planificar" className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
        {opciones.map((o) => {
          const activo = modo === o.valor;
          return (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={activo}
              onClick={() => onModo(o.valor)}
              className={cn(
                "inline-flex items-center gap-2 rounded-md px-4 py-1.5 text-sm font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2",
                o.anillo,
                activo ? o.activo : "text-muted-foreground hover:bg-blue-500/10 hover:text-foreground"
              )}
            >
              {o.texto}
              <span
                className={cn(
                  NUM,
                  "rounded px-1 text-xs",
                  activo
                    ? "bg-white/20"
                    : o.valor === "awada"
                      ? "bg-amber-500/10 text-amber-800 dark:text-amber-300"
                      : "bg-blue-500/10 text-blue-700 dark:text-blue-300"
                )}
              >
                {entero(cuentas[o.valor])}
              </span>
            </button>
          );
        })}
      </div>
      {modo === "awada" && (
        <p className="text-xs text-muted-foreground">AWADA se planifica por grupo y de a N unidades: una línea se parte entre olas.</p>
      )}
    </div>
  );
}

/* ---------------- Pendientes (actual) | Pickeados (AWADA y otras marcas) ---------------- */

const ESTILO_ORIGEN: Record<ModoGrt, { caja: string; titulo: string; activo: string; hover: string; chip: string; anillo: string }> = {
  awada: {
    caja: "border-amber-500/30 bg-amber-500/5",
    titulo: "text-amber-800 dark:text-amber-300",
    activo: "bg-amber-500 text-white shadow-sm shadow-amber-500/30",
    hover: "hover:bg-amber-500/10",
    chip: "bg-amber-500/10 text-amber-800 dark:text-amber-300",
    anillo: "focus-visible:ring-amber-500",
  },
  otras: {
    caja: "border-blue-500/30 bg-blue-500/5",
    titulo: "text-blue-700 dark:text-blue-300",
    activo: "bg-blue-500 text-white shadow-sm shadow-blue-500/30",
    hover: "hover:bg-blue-500/10",
    chip: "bg-blue-500/10 text-blue-700 dark:text-blue-300",
    anillo: "focus-visible:ring-blue-500",
  },
};

function SelectorOrigen({
  modo,
  pickeados,
  onPickeados,
  cuentas,
}: {
  modo: ModoGrt;
  pickeados: boolean;
  onPickeados: (v: boolean) => void;
  cuentas: { pendientes: { lineas: number; unidades: number }; pickeados: { lineas: number; unidades: number } };
}) {
  const opciones = [
    { valor: false, texto: "Pendientes (actual)", c: cuentas.pendientes },
    { valor: true, texto: "Pickeados · solo lo sin planificar", c: cuentas.pickeados },
  ] as const;
  const e = ESTILO_ORIGEN[modo];
  const quien = modo === "awada" ? MARCA_AWADA : "otras marcas";
  return (
    <div className={cn("flex flex-col gap-1.5 rounded-lg border p-3", e.caja)}>
      <span className={cn("text-xs font-semibold", e.titulo)}>Qué planificar de {quien}</span>
      <div role="radiogroup" aria-label={`Qué planificar de ${quien}`} className="inline-flex w-fit flex-wrap rounded-lg border border-border bg-muted/40 p-0.5">
        {opciones.map((o) => {
          const activo = pickeados === o.valor;
          return (
            <button
              key={String(o.valor)}
              type="button"
              role="radio"
              aria-checked={activo}
              onClick={() => onPickeados(o.valor)}
              className={cn(
                "inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2",
                e.anillo,
                activo ? e.activo : cn("text-muted-foreground hover:text-foreground", e.hover)
              )}
            >
              {o.texto}
              <span className={cn(NUM, "rounded px-1 text-xs", activo ? "bg-white/20" : e.chip)}>
                {entero(o.c.lineas)} · {entero(o.c.unidades)} u.
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {!pickeados
          ? "Pedidos en OD_PENDIENTE, como siempre."
          : modo === "awada"
            ? "Pedidos en OD_PICKEADA u OD_PLANIFICADA: se planifican solo las unidades que les quedan sin planificar, con las mismas olas (por grupo o unificadas, de a N unidades)."
            : "Pedidos en OD_PICKEADA u OD_PLANIFICADA: se planifican solo las unidades que les quedan sin planificar, con las mismas olas de siempre (tandas o un solo plan, CAL/PERF aparte)."}
      </p>
    </div>
  );
}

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
  const revisionQ = useRevision();
  const ejecucion = useEjecucionCorrida();
  const { lista, notificar, quitar } = useNotificaciones();

  const [modo, setModo] = useState<ModoGrt>("otras");
  /** Por modo: false = Pendientes (actual, OD_PENDIENTE); true = Pickeados (solo unidades sin planificar). */
  const [pickeadosPorModo, setPickeadosPorModo] = useState<Record<ModoGrt, boolean>>({ otras: false, awada: false });
  const pickeados = pickeadosPorModo[modo];
  const [tipo, setTipo] = useState<TipoGrt>("REP");
  const [modalidad, setModalidad] = useState<ModalidadB2b>({ esPes: null, retira: null });
  const [marcaId, setMarcaId] = useState<string | null>(null);
  const [grupos, setGrupos] = useState<ReadonlySet<string>>(() => new Set());
  const [elegidas, setElegidas] = useState<ReadonlySet<string>>(() => new Set());
  const [vista, setVista] = useState<VistaPlanificar>("mercaderia");
  /** Locales de Bolsas elegidos (LocalBolsas.clave). */
  const [bolsasElegidas, setBolsasElegidas] = useState<ReadonlySet<string>>(() => new Set());
  const [cambio, setCambio] = useState<{ aplicar: () => void } | null>(null);
  const [dialogo, setDialogo] = useState(false);
  const [planesCorrida, setPlanesCorrida] = useState<PlanGrt[]>([]);

  const lineas = useMemo(() => lineasQ.data?.lineas ?? [], [lineasQ.data]);
  // Mercadería (sin bolsas). Las pickeadas se ven únicamente en "Pickeados" de su modo; las pendientes, como siempre.
  const lineasModo = useMemo(() => lineas.filter((l) => l.pickeado === pickeados && !esGrupoBolsas(l.grupo)), [lineas, pickeados]);
  // Bolsas: solo en Pendientes. Un local puede tener bolsas en los dos tipos: se cuenta una vez.
  const enBolsas = !pickeados && vista === "bolsas";
  const bolsasPorTipo = useMemo(
    () => ({ REP: localesBolsas(lineas, modo, "REP"), B2B: localesBolsas(lineas, modo, "B2B") }) satisfies Record<TipoGrt, unknown>,
    [lineas, modo]
  );
  const locales = bolsasPorTipo[tipo];
  const localesConBolsas = useMemo(
    () => new Set([...bolsasPorTipo.REP, ...bolsasPorTipo.B2B].map((l) => `${l.marcaId}|${l.tienda}`)).size,
    [bolsasPorTipo]
  );
  const cantidadBolsasElegidas = enBolsas ? locales.filter((l) => bolsasElegidas.has(l.clave)).length : 0;
  const cuentasOrigen = useMemo(() => {
    const c = { pendientes: { lineas: 0, unidades: 0 }, pickeados: { lineas: 0, unidades: 0 } };
    for (const l of lineas) {
      if (esMarcaAwada(l.seller) !== (modo === "awada")) continue;
      const k = l.pickeado ? c.pickeados : c.pendientes;
      k.lineas++;
      k.unidades += l.uniPend;
    }
    return c;
  }, [lineas, modo]);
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
  // Pedidos distintos de las líneas tildadas (lo que se manda a revisión).
  const pedidosElegidos = useMemo(() => [...new Set(lineasElegidas.map((l) => l.pedido))], [lineasElegidas]);
  const puedeEditarRevision = revisionQ.data?.puedeEditar ?? false;

  const filtro = useMemo(() => filtroDeModalidad(tipo, modalidad), [tipo, modalidad]);
  // Líneas pendientes de cada modo (la lectura ya viene sin las reservadas en planes).
  const cuentasModo = useMemo(() => {
    let awada = 0;
    for (const l of lineas) if (esMarcaAwada(l.seller)) awada++;
    return { otras: lineas.length - awada, awada } satisfies Record<ModoGrt, number>;
  }, [lineas]);
  // En AWADA la marca es fija: la de las líneas de AWADA.
  const marcaAwadaId = useMemo(() => lineas.find((l) => esMarcaAwada(l.seller))?.marcaId ?? null, [lineas]);
  const marcaEfectiva = modo === "awada" ? marcaAwadaId : marcaId;
  const marca = useMemo(() => {
    if (marcaEfectiva === null) return null;
    const l = lineas.find((x) => x.marcaId === marcaEfectiva);
    return l ? { marcaId: marcaEfectiva, seller: l.seller } : null;
  }, [lineas, marcaEfectiva]);

  const planes = useMemo(() => planesQ.data?.planes ?? [], [planesQ.data]);
  const abiertos = useMemo(() => planes.filter((p) => p.estado === "cerrado" || p.estado === "pendiente"), [planes]);
  const ejecutados = useMemo(() => planes.filter((p) => p.estado === "ok" || p.estado === "sin_stock" || p.estado === "error" || p.estado === "omitida"), [planes]);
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
        titulo: `Corrida #${c.id} terminada: ${entero(c.planesOk)} OK, ${entero(c.planesSinStock)} sin stock, ${entero(c.planesError)} con error, ${entero(c.planesOmitidos)} omitidos.`,
        detalle: c.mensaje ?? undefined,
      });
    }
  }, [ejecucion.fase, ejecucion.corrida, notificar]);

  const vaciarSeleccion = () => {
    setElegidas(new Set());
    setBolsasElegidas(new Set());
  };

  /** Cambiar tipo, marca, modalidad o vista con líneas (o locales de Bolsas) elegidas vacía el plan: se pide confirmación. */
  const conConfirmacion = (aplicar: () => void) => {
    if (lineasElegidas.length === 0 && cantidadBolsasElegidas === 0) {
      vaciarSeleccion();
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

  const onElegirBolsas = useCallback((claves: string[], valor: boolean) => {
    setBolsasElegidas((s) => {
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
  const onTipo = (t: TipoGrt) => {
    if (t !== tipo) conConfirmacion(() => setTipo(t));
  };
  const selectorVista = pickeados ? undefined : (
    <SelectorVista
      vista={vista}
      localesConBolsas={localesConBolsas}
      onVista={(v) => {
        if (v !== vista) conConfirmacion(() => setVista(v));
      }}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      {lineasQ.isError && (
        <ErrorCarga error={lineasQ.error} onReintentar={() => void lineasQ.refetch()} reintentando={lineasQ.isFetching} />
      )}

      <CabeceraLectura datos={datos} notificar={notificar} deshabilitado={ejecucion.activa} />

      {datos.leidoEn !== null && (
        <SelectorModo
          modo={modo}
          cuentas={cuentasModo}
          onModo={(m) => {
            if (m === modo) return;
            // Cambiar de modo vacía la selección (y los filtros de grupo, que son de otras marcas o de AWADA).
            conConfirmacion(() => {
              setModo(m);
              setGrupos(new Set());
            });
          }}
        />
      )}

      {datos.leidoEn !== null && (
        <SelectorOrigen
          modo={modo}
          pickeados={pickeados}
          cuentas={cuentasOrigen}
          onPickeados={(v) => {
            if (v === pickeados) return;
            // Un plan no mezcla pendientes con pickeados: cambiar vacía la selección.
            conConfirmacion(() => {
              setPickeadosPorModo((p) => ({ ...p, [modo]: v }));
              setGrupos(new Set());
            });
          }}
        />
      )}

      {datos.leidoEn !== null && enBolsas && (
        <BolsasPanel
          key={`bolsas-${modo}-${tipo}`}
          modo={modo}
          tipo={tipo}
          onTipo={onTipo}
          locales={locales}
          elegidas={bolsasElegidas}
          onElegir={onElegirBolsas}
          onVaciar={() => setBolsasElegidas(new Set())}
          selectorVista={selectorVista}
          notificar={notificar}
        />
      )}

      {datos.leidoEn !== null && !enBolsas && (
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <ArbolLineas
            key={`arbol-${modo}-${pickeados ? "pick" : "pend"}`}
            modo={modo}
            lineas={lineasModo}
            tipo={tipo}
            onTipo={onTipo}
            selectorVista={selectorVista}
            modalidad={modalidad}
            onModalidad={(m) => conConfirmacion(() => setModalidad(m))}
            marcaId={marcaEfectiva}
            onMarca={(id) => {
              if (modo === "otras" && id !== marcaId) conConfirmacion(() => setMarcaId(id));
            }}
            grupos={grupos}
            onGrupos={setGrupos}
            elegidas={elegidas}
            onElegir={onElegir}
            deshabilitado={false}
            accionSeleccion={
              puedeEditarRevision && pedidosElegidos.length > 0 ? (
                <MandarARevision
                  pedidos={pedidosElegidos}
                  notificar={notificar}
                  onMandados={(ps) => {
                    // Sus líneas desaparecen del árbol al refrescar: se destildan ya.
                    const fuera = new Set(ps);
                    setElegidas((s) => {
                      const n = new Set<string>();
                      for (const k of s) {
                        const l = porClave.get(k);
                        if (l && !fuera.has(l.pedido)) n.add(k);
                      }
                      return n;
                    });
                  }}
                />
              ) : undefined
            }
          />
          <ArmarPlan
            key={`plan-${modo}-${pickeados ? "pick" : "pend"}`}
            modo={modo}
            pickeados={pickeados}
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

      {revisionQ.error && !revisionQ.data && (
        <ErrorCarga
          error={revisionQ.error}
          onReintentar={() => void revisionQ.refetch()}
          reintentando={revisionQ.isFetching}
          titulo="No se pudieron cargar los pedidos en revisión"
        />
      )}
      {revisionQ.data && revisionQ.data.pedidos.length > 0 && (
        <PedidosEnRevision datos={revisionQ.data} notificar={notificar} />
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
          enBolsas ? (
            <>
              Hay <span className={`${NUM} font-semibold text-foreground`}>{entero(cantidadBolsasElegidas)}</span>{" "}
              {cantidadBolsasElegidas === 1 ? "local elegido" : "locales elegidos"} en Bolsas: si cambiás, se vacía la selección.
            </>
          ) : (
          <>
            El plan en armado tiene <span className={`${NUM} font-semibold text-foreground`}>{entero(lineasElegidas.length)}</span>{" "}
            líneas. Un plan es de una sola marca, un solo tipo y (en B2B) una sola modalidad, y AWADA se planifica aparte de
            las otras marcas: si cambiás, se vacía.
          </>
          )
        }
        textoConfirmar="Cambiar y vaciar"
        onConfirmar={() => {
          if (!cambio) return;
          vaciarSeleccion();
          cambio.aplicar();
          setCambio(null);
        }}
        onCancelar={() => setCambio(null)}
      />

      <Notificaciones lista={lista} onQuitar={quitar} />
    </div>
  );
}
