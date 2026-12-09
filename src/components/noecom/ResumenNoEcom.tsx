"use client";

import {
  Boxes,
  ChevronRight,
  ClipboardList,
  Gauge,
  Hourglass,
  PackageCheck,
  PackageOpen,
  Timer,
} from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { KpiCard } from "@/components/kpis/KpiCard";
import { useResumenCanal, useResumenNoEcom } from "@/hooks/queries/useNoEcom";
import { metricas } from "@/lib/reglas/noecom";
import { semanasConDatosDe } from "@/lib/reglas/semanas";
import { cn } from "@/lib/utils";
import type { TipoPedido } from "@/schemas/ingesta/ingesta";
import type { FiltrosResumen, ResumenCanalResponse } from "@/schemas/noecom/noecom";
import {
  BotonLimpiar,
  PanelFiltros,
  SelectFiltro,
  SelectorMultiple,
} from "@/components/noecom/controles";
import { DemandaSemanalChart } from "@/components/noecom/DemandaSemanalChart";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import {
  FILTRO_TODOS,
  FiltroRango,
  rangoDelFiltro,
  type FiltroFecha,
} from "@/components/noecom/FiltroRango";
import { MarcaEtiqueta, useMarcasInfo } from "@/components/noecom/MarcaDot";
import { ResumenNoEcomSkeleton } from "@/components/noecom/NoEcomSkeletons";
import {
  CeldasMetricas,
  FILA_CLASS,
  TABLA_CLASS,
  TablaContenedor,
  Th,
  ThMetricas,
  TdNum,
} from "@/components/noecom/TablaMetricas";
import { entero, estadoEficiencia, pct } from "@/components/noecom/util";

const OPCIONES_TIPO = [
  { valor: "REMA", etiqueta: "REMA" },
  { valor: "STD", etiqueta: "STD" },
] as const;

const OPCIONES_DEMANDA = [
  { valor: "no", etiqueta: "No" },
  { valor: "si", etiqueta: "Sí" },
] as const;

const aTipo = (v: string): TipoPedido | "" => (v === "REMA" || v === "STD" ? v : "");

/** Resumen No Ecom (spec §6.1). Filtros viajan al servidor; por defecto sin filtro de fecha. */
export function ResumenNoEcom() {
  const [fecha, setFecha] = useState<FiltroFecha>(FILTRO_TODOS);
  const [tipo, setTipo] = useState<TipoPedido | "">("");
  const [canales, setCanales] = useState<string[]>([]);
  const [demandaTotal, setDemandaTotal] = useState(false);
  const [marcaAbierta, setMarcaAbierta] = useState<string | null>(null);

  // Canales disponibles: los de la última respuesta (no dependen de los filtros).
  const [canalesDisponibles, setCanalesDisponibles] = useState<readonly string[]>([]);

  const filtros = useMemo<FiltrosResumen>(() => {
    const r = rangoDelFiltro(fecha);
    // Todos seleccionados = sin filtro de canal.
    const canalesFiltro =
      canales.length === canalesDisponibles.length ? [] : [...canales].sort();
    const f: FiltrosResumen = { canales: canalesFiltro, incluirTerminados: demandaTotal };
    if (r.desde) f.desde = r.desde;
    if (r.hasta) f.hasta = r.hasta;
    if (tipo) f.tipoPedido = tipo;
    return f;
  }, [fecha, tipo, canales, canalesDisponibles.length, demandaTotal]);

  const resumen = useResumenNoEcom(filtros);
  const canal = useResumenCanal(marcaAbierta, filtros);
  const { info } = useMarcasInfo();

  const data = resumen.data;
  if (data && data.canalesDisponibles !== canalesDisponibles) {
    // Sincroniza durante el render (patrón de React para estado derivado de props/datos).
    if (
      data.canalesDisponibles.length !== canalesDisponibles.length ||
      data.canalesDisponibles.some((c, i) => c !== canalesDisponibles[i])
    ) {
      setCanalesDisponibles(data.canalesDisponibles);
    }
  }

  const semanas = useMemo(
    () =>
      semanasConDatosDe(
        (data?.fechasDisponibles ?? []).filter((f): f is string => f !== null)
      ),
    [data?.fechasDisponibles]
  );

  const hayFiltros =
    fecha.tipo !== "todos" || tipo !== "" || canales.length > 0 || demandaTotal;

  const limpiar = () => {
    setFecha(FILTRO_TODOS);
    setTipo("");
    setCanales([]);
    setDemandaTotal(false);
  };

  if (resumen.isPending) return <ResumenNoEcomSkeleton />;
  if (!data) {
    return (
      <ErrorCarga
        error={resumen.error ?? new Error("Sin datos")}
        onReintentar={() => void resumen.refetch()}
        reintentando={resumen.isFetching}
        titulo="No se pudo cargar el Resumen No Ecom"
      />
    );
  }

  const t = data.totales;
  const m = metricas(t);
  const hay = t.uni > 0;
  const estadoPick = estadoEficiencia(m.eficPick, hay);
  const estadoSep = estadoEficiencia(m.eficSep, hay);

  return (
    <div className="flex flex-col gap-6">
      <PanelFiltros>
        <FiltroRango valor={fecha} onCambiar={setFecha} semanas={semanas} permitirTodos />
        <div className="flex flex-wrap items-end gap-3">
          <SelectFiltro
            etiqueta="Tipo de pedido"
            valor={tipo}
            onCambiar={(v) => setTipo(aTipo(v))}
            opciones={OPCIONES_TIPO}
            textoTodos="Todos"
          />
          <SelectorMultiple
            etiqueta="Canales"
            opciones={data.canalesDisponibles.map((c) => ({ valor: c, etiqueta: c }))}
            seleccion={canales}
            onCambiar={setCanales}
            textoTodos="Todos los canales"
          />
          <SelectFiltro
            etiqueta="Demanda Total"
            valor={demandaTotal ? "si" : "no"}
            onCambiar={(v) => setDemandaTotal(v === "si")}
            opciones={OPCIONES_DEMANDA}
            conTodos={false}
          />
          <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
          {resumen.isFetching && (
            <span role="status" className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Actualizando…
            </span>
          )}
        </div>
      </PanelFiltros>

      {resumen.isError && (
        <ErrorCarga
          error={resumen.error}
          onReintentar={() => void resumen.refetch()}
          reintentando={resumen.isFetching}
        />
      )}

      <div
        className={cn(
          "grid grid-cols-1 gap-4 transition-opacity duration-150 ease-out sm:grid-cols-2 xl:grid-cols-4",
          resumen.isPlaceholderData && "opacity-60"
        )}
      >
        <KpiCard title="Total Unidades" value={entero(t.uni)} icon={Boxes} />
        <KpiCard title="Unidades Pickeadas" value={entero(t.pick)} icon={PackageCheck} />
        <KpiCard title="Unidades Separadas" value={entero(t.sep)} icon={PackageOpen} />
        <KpiCard
          title="Pendiente Picking"
          value={entero(m.pendPick)}
          icon={Hourglass}
          status={estadoPick}
        />
        <KpiCard
          title="Pendiente Separación"
          value={entero(m.pendSep)}
          icon={Timer}
          status={estadoSep}
        />
        <KpiCard
          title="Fillrate Picking"
          value={hay ? pct(m.eficPick) : "—"}
          icon={Gauge}
          status={estadoPick}
        />
        <KpiCard
          title="Fillrate Separación"
          value={hay ? pct(m.eficSep) : "—"}
          icon={Gauge}
          status={estadoSep}
        />
        <KpiCard
          title="Total Registros"
          value={entero(t.pedidos)}
          unit="pedidos"
          icon={ClipboardList}
        />
      </div>

      <TablaContenedor
        titulo="Detalle por Marca"
        descripcion="Hacé click en una marca para ver el desglose por canal (con los mismos filtros)."
      >
        {data.marcas.length === 0 ? (
          <EstadoVacio onLimpiar={hayFiltros ? limpiar : undefined} />
        ) : (
          <table
            className={cn(
              TABLA_CLASS,
              "transition-opacity duration-150 ease-out",
              resumen.isPlaceholderData && "opacity-60"
            )}
          >
            <thead>
              <tr>
                <Th>Marca</Th>
                <ThMetricas rotulos="fillrate" />
                <Th numerico>Registros</Th>
              </tr>
            </thead>
            <tbody>
              {data.marcas.map((fila) => {
                const abierta = marcaAbierta === fila.marcaId;
                return (
                  <Fragment key={fila.marcaId}>
                    <tr className={cn(FILA_CLASS, abierta && "bg-blue-500/[0.05]")}>
                      <th scope="row" className="px-3 py-2 text-left font-normal">
                        <button
                          type="button"
                          aria-expanded={abierta}
                          onClick={() => setMarcaAbierta(abierta ? null : fila.marcaId)}
                          className="inline-flex items-center gap-1.5 rounded-md py-0.5 pr-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                        >
                          <ChevronRight
                            aria-hidden
                            strokeWidth={1.75}
                            className={cn(
                              "h-4 w-4 text-blue-500 transition-transform duration-150 ease-out",
                              abierta && "rotate-90"
                            )}
                          />
                          <MarcaEtiqueta marca={info(fila.marcaId)} />
                          <span className="sr-only">
                            {abierta ? "(ocultar canales)" : "(ver canales)"}
                          </span>
                        </button>
                      </th>
                      <CeldasMetricas sumas={fila} />
                      <TdNum valor={fila.pedidos} className="text-violet-600 dark:text-violet-400" />
                    </tr>
                    {abierta && <FilasCanal consulta={canal} />}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </TablaContenedor>

      <DemandaSemanalChart />
    </div>
  );
}

const COLUMNAS_TABLA = 9;

/** Filas del desglose por canal, debajo de la marca abierta. */
function FilasCanal({ consulta }: { consulta: UseQueryResult<ResumenCanalResponse, Error> }) {
  if (consulta.isPending) {
    return (
      <tr className="border-b border-border/60 bg-violet-500/[0.04]">
        <td colSpan={COLUMNAS_TABLA} className="px-3 py-3" aria-busy="true">
          <div className="flex flex-col gap-2 pl-8">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-4 w-full animate-pulse rounded bg-violet-500/10" />
            ))}
          </div>
        </td>
      </tr>
    );
  }
  if (consulta.isError && !consulta.data) {
    return (
      <tr className="border-b border-border/60">
        <td colSpan={COLUMNAS_TABLA} className="px-3 py-3">
          <ErrorCarga
            error={consulta.error}
            onReintentar={() => void consulta.refetch()}
            reintentando={consulta.isFetching}
            titulo="No se pudo cargar el desglose por canal"
          />
        </td>
      </tr>
    );
  }
  const canales = consulta.data?.canales ?? [];
  if (canales.length === 0) {
    return (
      <tr className="border-b border-border/60 bg-violet-500/[0.04]">
        <td colSpan={COLUMNAS_TABLA} className="px-3 py-3 pl-11 text-sm text-muted-foreground">
          Sin canales para los filtros aplicados.
        </td>
      </tr>
    );
  }
  return (
    <>
      {canales.map((c) => (
        <tr
          key={c.canal}
          className={cn(
            "border-b border-border/60 bg-violet-500/[0.04] transition-opacity duration-150 ease-out",
            consulta.isPlaceholderData && "opacity-60"
          )}
        >
          <th scope="row" className="py-2 pr-3 pl-11 text-left font-normal">
            <span className="inline-flex items-center gap-2 border-l-2 border-violet-500 pl-2 text-sm text-foreground">
              {c.canal}
            </span>
          </th>
          <CeldasMetricas sumas={c} conBarra={false} />
          <TdNum valor={c.pedidos} className="text-violet-600 dark:text-violet-400" />
        </tr>
      ))}
    </>
  );
}
