"use client";

import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Hourglass,
  PackageCheck,
  PackageOpen,
  PackageX,
  Timer,
  UserX,
} from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { KpiCard } from "@/components/kpis/KpiCard";
import { useResumenEcom, useResumenEcomCanal } from "@/hooks/queries/useEcom";
import { metricasResumenEcom } from "@/lib/ecom/resumen";
import { semanasConDatosDe } from "@/lib/reglas/semanas";
import { cn } from "@/lib/utils";
import type {
  FiltrosResumenEcom,
  ResumenEcomCanalResponse,
  TotalesResumenEcom,
} from "@/schemas/ecom/ecom";
import { BotonLimpiar, PanelFiltros, SelectFiltro } from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import {
  FILTRO_TODOS,
  FiltroRango,
  rangoDelFiltro,
  type FiltroFecha,
} from "@/components/noecom/FiltroRango";
import { MarcaEtiqueta, useMarcasInfo } from "@/components/noecom/MarcaDot";
import {
  FILA_CLASS,
  TABLA_CLASS,
  TablaContenedor,
  Th,
  TdNum,
} from "@/components/noecom/TablaMetricas";
import { entero, estadoEficiencia, NUM, pct } from "@/components/noecom/util";
import { CanalChip, EstadoSinDatosEcom } from "@/components/ecom/comunes";
import { ResumenEcomSkeleton } from "@/components/ecom/EcomSkeletons";

const OPCIONES_DEMANDA = [
  { valor: "no", etiqueta: "No" },
  { valor: "si", etiqueta: "Sí" },
] as const;

/** Columnas de la tabla: Marca/Canal + 9 métricas. */
const COLUMNAS_TABLA = 10;

/** Resumen Ecom (spec §7.2). Los filtros viajan al servidor; por defecto sin filtro de fecha. */
export function ResumenEcom() {
  const [fecha, setFecha] = useState<FiltroFecha>(FILTRO_TODOS);
  const [demandaTotal, setDemandaTotal] = useState(false);
  const [marcaAbierta, setMarcaAbierta] = useState<string | null>(null);

  const filtros = useMemo<FiltrosResumenEcom>(() => {
    const r = rangoDelFiltro(fecha);
    const f: FiltrosResumenEcom = { incluirTodos: demandaTotal };
    if (r.desde) f.desde = r.desde;
    if (r.hasta) f.hasta = r.hasta;
    return f;
  }, [fecha, demandaTotal]);

  const resumen = useResumenEcom(filtros);
  const canal = useResumenEcomCanal(marcaAbierta, filtros);
  const { info } = useMarcasInfo();

  const data = resumen.data;

  const semanas = useMemo(
    () =>
      semanasConDatosDe(
        (data?.fechasDisponibles ?? []).filter((f): f is string => f !== null)
      ),
    [data?.fechasDisponibles]
  );

  const hayFiltros = fecha.tipo !== "todos" || demandaTotal;

  const limpiar = () => {
    setFecha(FILTRO_TODOS);
    setDemandaTotal(false);
  };

  if (resumen.isPending) return <ResumenEcomSkeleton />;
  if (!data) {
    return (
      <ErrorCarga
        error={resumen.error ?? new Error("Sin datos")}
        onReintentar={() => void resumen.refetch()}
        reintentando={resumen.isFetching}
        titulo="No se pudo cargar el Resumen Ecom"
      />
    );
  }

  const t = data.totales;
  const m = metricasResumenEcom(t);
  const hay = t.uni > 0;
  const estadoPick = estadoEficiencia(m.eficPick, hay);
  const estadoSep = estadoEficiencia(m.eficSep, hay);
  // `fechasDisponibles` no depende de los filtros: vacío = no hay ningún pedido Ecom cargado.
  const sinDatos = !hayFiltros && data.fechasDisponibles.length === 0;

  return (
    <div className="flex flex-col gap-6">
      <PanelFiltros>
        <FiltroRango valor={fecha} onCambiar={setFecha} semanas={semanas} permitirTodos />
        <div className="flex flex-wrap items-end gap-3">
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
        <KpiCard
          title="Unidades Pickeadas"
          value={entero(t.pick)}
          icon={PackageCheck}
          status={estadoPick}
          detalle={hay ? pct(m.eficPick) : undefined}
        />
        <KpiCard
          title="Unidades Separadas"
          value={entero(t.sep)}
          icon={PackageOpen}
          status={estadoSep}
          detalle={hay ? pct(m.eficSep) : undefined}
        />
        <KpiCard
          title="Pedidos"
          value={entero(t.pedidos)}
          unit="pedidos"
          icon={ClipboardList}
        />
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
          title="Unidades Canceladas por Clientes"
          value={entero(t.canceladasCliente)}
          icon={UserX}
          status={t.canceladasCliente > 0 ? "critical" : "neutral"}
          detalle={hay ? `${pct((t.canceladasCliente / t.uni) * 100)} del total` : undefined}
        />
        <KpiCard
          title="Unidades Canceladas sin Stock"
          value={entero(t.canceladasSinStock)}
          icon={PackageX}
          status={t.canceladasSinStock > 0 ? "warning" : "neutral"}
          detalle={
            demandaTotal
              ? hay
                ? `${pct(m.porcentajeCancelaciones)} del total`
                : undefined
              : "solo con Demanda Total"
          }
        />
      </div>

      <TablaContenedor
        titulo="Detalle por Marca"
        descripcion="Hacé click en una marca para ver el desglose por canal (MELI / INTRALOG) con los mismos filtros."
      >
        {data.marcas.length === 0 ? (
          sinDatos ? (
            <EstadoSinDatosEcom />
          ) : (
            <EstadoVacio onLimpiar={hayFiltros ? limpiar : undefined} />
          )
        ) : (
          <>
            <table
              className={cn(
                TABLA_CLASS,
                "min-w-[1080px] transition-opacity duration-150 ease-out",
                resumen.isPlaceholderData && "opacity-60"
              )}
            >
              <thead>
                <tr>
                  <Th>Marca</Th>
                  <ThResumenEcom />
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
                        <CeldasResumenEcom totales={fila} />
                      </tr>
                      {abierta && <FilasCanal consulta={canal} />}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            <VerificacionIdentidades totales={t} />
          </>
        )}
      </TablaContenedor>
    </div>
  );
}

/* ---------------- Columnas ---------------- */

function ThResumenEcom() {
  return (
    <>
      <Th numerico>Unidades</Th>
      <Th numerico>Pickeadas</Th>
      <Th numerico>Separadas</Th>
      <Th numerico>Pend. Picking</Th>
      <Th numerico>Pend. Sep.</Th>
      <Th numerico>Canc. por clientes</Th>
      <Th numerico>Canc. sin stock</Th>
      <Th numerico>% Cancelaciones</Th>
      <Th numerico>Pedidos</Th>
    </>
  );
}

/** Métricas de una marca o canal; pendientes y % desde `metricasResumenEcom` (nunca promedios). */
function CeldasResumenEcom({ totales }: { totales: TotalesResumenEcom }) {
  const m = metricasResumenEcom(totales);
  return (
    <>
      <TdNum valor={totales.uni} className="font-semibold" />
      <TdNum valor={totales.pick} />
      <TdNum valor={totales.sep} />
      <TdNum valor={m.pendPick} tono="pendiente" />
      <TdNum valor={m.pendSep} tono="pendiente" />
      <TdNum
        valor={totales.canceladasCliente}
        className={
          totales.canceladasCliente > 0
            ? "text-rose-600 dark:text-rose-400"
            : "text-muted-foreground"
        }
      />
      <TdNum
        valor={totales.canceladasSinStock}
        className={
          totales.canceladasSinStock > 0
            ? "text-amber-600 dark:text-amber-400"
            : "text-muted-foreground"
        }
      />
      <td
        className={cn(
          "whitespace-nowrap px-3 py-2 text-right align-middle",
          NUM,
          m.porcentajeCancelaciones > 0
            ? "font-semibold text-rose-600 dark:text-rose-400"
            : "text-muted-foreground"
        )}
      >
        {totales.uni > 0 ? pct(m.porcentajeCancelaciones) : "—"}
      </td>
      <TdNum valor={totales.pedidos} className="text-violet-600 dark:text-violet-400" />
    </>
  );
}

/** Filas del desglose por canal, debajo de la marca abierta. */
function FilasCanal({
  consulta,
}: {
  consulta: UseQueryResult<ResumenEcomCanalResponse, Error>;
}) {
  if (consulta.isPending) {
    return (
      <tr className="border-b border-border/60 bg-violet-500/[0.04]">
        <td colSpan={COLUMNAS_TABLA} className="px-3 py-3" aria-busy="true">
          <div className="flex flex-col gap-2 pl-8">
            {[0, 1].map((i) => (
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
            <span className="inline-flex items-center gap-2 border-l-2 border-violet-500 pl-2">
              <CanalChip canal={c.canal} />
            </span>
          </th>
          <CeldasResumenEcom totales={c} />
        </tr>
      ))}
    </>
  );
}

/* ---------------- Verificación ---------------- */

/**
 * Identidades de control (spec §7.1):
 *  Total = Pick + Pend. Pick + Canc. clientes
 *  Total = Sep + Pend. Sep + Canc. clientes + Canc. sin stock
 * Puede no cerrar si el WMS reporta pick/sep mayores a las unidades (los pendientes no son negativos).
 */
function VerificacionIdentidades({ totales: t }: { totales: TotalesResumenEcom }) {
  const m = metricasResumenEcom(t);
  const difPick = t.uni - (t.pick + m.pendPick + t.canceladasCliente);
  const difSep = t.uni - (t.sep + m.pendSep + t.canceladasCliente + t.canceladasSinStock);
  const items = [
    { nombre: "Total = Pick + Pend. Pick + Canc. clientes", dif: difPick },
    { nombre: "Total = Sep + Pend. Sep + Canc. clientes + Canc. sin stock", dif: difSep },
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-border/70 px-4 py-2.5 text-xs text-muted-foreground">
      <span className="font-semibold tracking-wide uppercase">Control</span>
      {items.map((i) => {
        const ok = i.dif === 0;
        const Icono = ok ? CheckCircle2 : AlertTriangle;
        return (
          <span key={i.nombre} className="inline-flex items-center gap-1.5">
            <Icono
              aria-hidden
              strokeWidth={1.75}
              className={cn(
                "h-3.5 w-3.5",
                ok ? "text-emerald-500" : "text-amber-500"
              )}
            />
            {i.nombre}
            {ok ? (
              <span className="sr-only">(cierra)</span>
            ) : (
              <span className={cn(NUM, "font-semibold text-amber-600 dark:text-amber-400")}>
                (dif. {entero(i.dif)})
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}
