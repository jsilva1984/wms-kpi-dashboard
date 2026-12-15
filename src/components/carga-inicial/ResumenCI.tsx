"use client";

import { Fragment, useMemo, useState } from "react";
import {
  Boxes,
  ChevronRight,
  Clock,
  Database,
  FileText,
  Gauge,
  Hourglass,
  PackageCheck,
  PackageSearch,
  Trash2,
  Warehouse,
} from "lucide-react";
import { Aviso, Confirmacion } from "@/components/admin/primitivas";
import { ResumenCISkeleton } from "@/components/carga-inicial/CargaInicialSkeletons";
import {
  completitud,
  consolidarMarcaCurva,
  consolidarMarcaCurvaGrupo,
  desglosePorGrupo,
  entero,
  NUM,
  opcionesDe,
  pctExcel,
  pendientes,
  porcentaje,
  sumar,
  tonoCompletitud,
  type MarcaCurva,
} from "@/components/carga-inicial/comunes";
import { BotonExcel, CeldasCI, DesgloseGrupo, ThCI, VacioCI } from "@/components/carga-inicial/PartesCI";
import { KpiCard, type KpiStatus } from "@/components/kpis/KpiCard";
import { BotonLimpiar, PanelFiltros, SelectFiltro } from "@/components/noecom/controles";
import { ErrorCarga } from "@/components/noecom/Estados";
import { FILA_CLASS, TABLA_CLASS, TablaContenedor, Th } from "@/components/noecom/TablaMetricas";
import { useBorrarPedidoCI, useResumenCI } from "@/hooks/queries/useCargaInicial";
import { fmtFechaHora } from "@/lib/format";
import { descargarXlsx, escribirXlsx, type Celda, type Hoja } from "@/lib/productividad/escribirXlsx";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { cn } from "@/lib/utils";
import type { ArchivoCI, FilaResumenCI, ResumenCIResponse } from "@/schemas/carga-inicial/carga-inicial";

const STATUS_COMPLETITUD: Record<ReturnType<typeof tonoCompletitud>, KpiStatus> = {
  emerald: "optimal",
  amber: "warning",
  rose: "critical",
};

/* ---------------- Excel ---------------- */

const ENCABEZADO_METRICAS = [
  "Pedidas",
  "Distribuidas",
  "Pendientes",
  "A Repartir",
  "En Stock",
  "% Completitud",
] as const;

function construirHojas(filas: readonly FilaResumenCI[], consolidado: readonly MarcaCurva[]): Hoja[] {
  const resumen: Celda[][] = [["Marca", "Curva", ...ENCABEZADO_METRICAS]];
  for (const mc of consolidado) {
    resumen.push([
      mc.marca,
      mc.curva,
      mc.pedidas,
      mc.distribuidas,
      pendientes(mc),
      mc.aRepartir,
      mc.stock,
      pctExcel(mc),
    ]);
  }
  const porGrupo: Celda[][] = [["Marca", "Curva", "Grupo", ...ENCABEZADO_METRICAS]];
  for (const g of consolidarMarcaCurvaGrupo(filas)) {
    porGrupo.push([
      g.marca,
      g.curva,
      g.grupo,
      g.pedidas,
      g.distribuidas,
      pendientes(g),
      g.aRepartir,
      g.stock,
      pctExcel(g),
    ]);
  }
  return [
    { nombre: "Resumen", filas: resumen, anchos: [18, 18, 12, 13, 12, 12, 12, 14], autofiltro: true },
    {
      nombre: "Por grupo",
      filas: porGrupo,
      anchos: [18, 18, 28, 12, 13, 12, 12, 12, 14],
      autofiltro: true,
    },
  ];
}

/* ---------------- Componente ---------------- */

/** Status Carga Inicial · Resumen: avance de distribución por marca y curva. */
export function ResumenCI() {
  const { data, isPending, isError, error, refetch, isFetching } = useResumenCI();

  if (isPending) return <ResumenCISkeleton />;
  if (!data) {
    return (
      <ErrorCarga
        error={error ?? new Error("No se recibieron datos.")}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudo cargar el Resumen de Carga Inicial"
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {isError && (
        <ErrorCarga error={error} onReintentar={() => void refetch()} reintentando={isFetching} />
      )}
      <Tablero datos={data} />
    </div>
  );
}

function Tablero({ datos }: { datos: ResumenCIResponse }) {
  const { filas, archivos } = datos;

  const [marca, setMarca] = useState("");
  const [temporada, setTemporada] = useState("");
  const [grupo, setGrupo] = useState("");
  const [expandida, setExpandida] = useState<string | null>(null);

  const opciones = useMemo(
    () => ({
      marcas: opcionesDe(filas.map((f) => f.marca)),
      temporadas: opcionesDe(filas.map((f) => f.temporada)),
      grupos: opcionesDe(filas.map((f) => f.grupo)),
    }),
    [filas]
  );

  const filtradas = useMemo(
    () =>
      filas.filter(
        (f) =>
          (marca === "" || f.marca === marca) &&
          (temporada === "" || f.temporada === temporada) &&
          (grupo === "" || f.grupo === grupo)
      ),
    [filas, marca, temporada, grupo]
  );

  const consolidado = useMemo(() => consolidarMarcaCurva(filtradas), [filtradas]);
  const total = useMemo(() => sumar(filtradas), [filtradas]);

  const archivosFiltrados = useMemo(
    () =>
      archivos.filter(
        (a) => (marca === "" || a.marca === marca) && (temporada === "" || a.temporada === temporada)
      ),
    [archivos, marca, temporada]
  );

  const hayFiltros = marca !== "" || temporada !== "" || grupo !== "";
  const limpiar = () => {
    setMarca("");
    setTemporada("");
    setGrupo("");
  };

  const pct = completitud(total);
  const etiquetaSubtotal = [
    marca || "Todas las marcas",
    temporada || "Todas las temporadas",
    grupo || "Todos los grupos",
  ].join(" — ");

  /** Primera fila de cada marca (para destacar el nombre una sola vez). */
  const primerasDeMarca = useMemo(() => {
    const s = new Set<string>();
    let anterior: string | null = null;
    for (const mc of consolidado) {
      if (mc.marca !== anterior) s.add(mc.clave);
      anterior = mc.marca;
    }
    return s;
  }, [consolidado]);

  const sinFoto = datos.actualizadoEn === null && filas.length === 0;

  return (
    <div className="flex flex-col gap-6">
      <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
        <Clock aria-hidden className="h-4 w-4 text-amber-500" strokeWidth={1.75} />
        Última actualización:{" "}
        <span className={cn(NUM, "font-semibold text-foreground")}>
          {datos.actualizadoEn ? fmtFechaHora.format(new Date(datos.actualizadoEn)) : "—"}
        </span>
      </p>

      <PanelFiltros>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SelectFiltro
            etiqueta="Marca"
            valor={marca}
            onCambiar={setMarca}
            opciones={opciones.marcas}
            textoTodos="TODAS"
          />
          <SelectFiltro
            etiqueta="Temporada"
            valor={temporada}
            onCambiar={setTemporada}
            opciones={opciones.temporadas}
            textoTodos="TODAS"
          />
          <SelectFiltro
            etiqueta="Grupo"
            valor={grupo}
            onCambiar={setGrupo}
            opciones={opciones.grupos}
            textoTodos="TODAS"
          />
          <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
        </div>
      </PanelFiltros>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <KpiCard title="Unidades pedidas" value={entero(total.pedidas)} icon={PackageSearch} />
        <KpiCard
          title="Unidades distribuidas"
          value={entero(total.distribuidas)}
          icon={PackageCheck}
          status="optimal"
        />
        <KpiCard
          title="Unidades pendientes"
          value={entero(pendientes(total))}
          icon={Hourglass}
          status={pendientes(total) > 0 ? "critical" : "optimal"}
        />
        <KpiCard
          title="A repartir"
          value={entero(total.aRepartir)}
          icon={Boxes}
          status="warning"
          detalle="Pendientes con stock"
        />
        <KpiCard title="En stock" value={entero(total.stock)} icon={Warehouse} />
        <KpiCard
          title="% Completitud"
          value={porcentaje(pct)}
          icon={Gauge}
          status={total.pedidas > 0 ? STATUS_COMPLETITUD[tonoCompletitud(pct)] : "neutral"}
          detalle="Distribuidas / pedidas"
        />
      </div>

      <TablaContenedor
        titulo="Avance por marca y curva"
        descripcion="Hacé click en una curva para ver el desglose por grupo."
        acento="amber"
        acciones={
          <BotonExcel
            deshabilitado={consolidado.length === 0}
            titulo="Descargar Resumen y Por grupo con los filtros aplicados"
            armar={async () => {
              const bytes = await escribirXlsx(construirHojas(filtradas, consolidado));
              descargarXlsx(bytes, `carga_inicial_resumen_${hoyArgentina()}.xlsx`);
            }}
          />
        }
      >
        {sinFoto ? (
          <VacioCI icono={Database} mensaje="Todavía no se actualizó la Carga Inicial desde el WMS." />
        ) : consolidado.length === 0 ? (
          <VacioCI
            icono={PackageSearch}
            mensaje="No hay coincidencias con estos filtros."
            onLimpiar={hayFiltros ? limpiar : undefined}
          />
        ) : (
          <table className={TABLA_CLASS}>
            <thead>
              <tr>
                <Th className="w-40">Marca</Th>
                <Th>Curva</Th>
                <ThCI />
              </tr>
              <tr className="border-b-2 border-blue-500/30 bg-blue-500/[0.06] font-semibold">
                <th scope="row" colSpan={2} className="px-3 py-2.5 text-left">
                  <span className="text-xs font-bold tracking-wide text-blue-700 uppercase dark:text-blue-300">
                    Subtotal — {etiquetaSubtotal}
                  </span>
                </th>
                <CeldasCI m={total} conBarra={false} className="py-2.5" />
              </tr>
            </thead>
            <tbody>
              {consolidado.map((mc) => {
                const abierta = expandida === mc.clave;
                return (
                  <Fragment key={mc.clave}>
                    <tr
                      className={cn(
                        FILA_CLASS,
                        primerasDeMarca.has(mc.clave) && "border-t-2 border-t-border",
                        abierta && "bg-violet-500/[0.06] hover:bg-violet-500/[0.08]"
                      )}
                    >
                      <td
                        className={cn(
                          "whitespace-nowrap px-3 py-2",
                          primerasDeMarca.has(mc.clave)
                            ? "font-semibold text-foreground"
                            : "text-muted-foreground"
                        )}
                      >
                        {mc.marca}
                      </td>
                      <th scope="row" className="px-3 py-2 text-left font-normal">
                        <button
                          type="button"
                          aria-expanded={abierta}
                          onClick={() => setExpandida((prev) => (prev === mc.clave ? null : mc.clave))}
                          className="inline-flex items-center gap-1.5 rounded-md py-0.5 pr-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
                        >
                          <ChevronRight
                            aria-hidden
                            strokeWidth={1.75}
                            className={cn(
                              "h-4 w-4 shrink-0 text-violet-500 transition-transform duration-150 ease-out",
                              abierta && "rotate-90"
                            )}
                          />
                          <span className={cn("text-foreground", abierta && "font-semibold")}>
                            {mc.curva}
                          </span>
                        </button>
                      </th>
                      <CeldasCI m={mc} />
                    </tr>
                    {abierta && (
                      <tr className="border-b border-border/60">
                        <td colSpan={8} className="bg-muted/20 px-3 py-3">
                          <DesgloseGrupo grupos={desglosePorGrupo(filtradas, mc.marca, mc.curva)} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </TablaContenedor>

      {datos.puedeEliminar && <PedidosCargados archivos={archivosFiltrados} total={archivos.length} />}
    </div>
  );
}

/* ---------------- Pedidos cargados ---------------- */

function PedidosCargados({ archivos, total }: { archivos: readonly ArchivoCI[]; total: number }) {
  const borrar = useBorrarPedidoCI();
  const [aBorrar, setABorrar] = useState<string | null>(null);
  const [ok, setOk] = useState<{ archivo: string; borradas: number } | null>(null);

  const confirmar = () => {
    if (aBorrar === null) return;
    const archivo = aBorrar;
    borrar.mutate(archivo, {
      onSuccess: (r) => {
        setOk({ archivo, borradas: r.borradas });
        setABorrar(null);
      },
      onError: () => setABorrar(null),
    });
  };

  return (
    <TablaContenedor
      titulo="Pedidos cargados"
      descripcion={
        <>
          Una fila por pedido del WMS (
          <span className={NUM}>{entero(archivos.length)}</span> de{" "}
          <span className={NUM}>{entero(total)}</span>). Borrá los que el WMS ya no lista.
        </>
      }
      acento="violet"
    >
      {(borrar.error || ok) && (
        <div className="flex flex-col gap-2 px-5 py-3">
          {borrar.error && (
            <Aviso tono="rose" role="alert" onCerrar={() => borrar.reset()}>
              {borrar.error.message}
            </Aviso>
          )}
          {ok && (
            <Aviso tono="emerald" role="status" onCerrar={() => setOk(null)}>
              Se borró <span className="font-semibold">{ok.archivo}</span> (
              <span className={NUM}>{entero(ok.borradas)}</span> líneas).
            </Aviso>
          )}
        </div>
      )}
      {archivos.length === 0 ? (
        <VacioCI icono={FileText} mensaje="No hay pedidos cargados con estos filtros." />
      ) : (
        <table className={cn(TABLA_CLASS, "min-w-[960px]")}>
          <thead>
            <tr>
              <Th>Archivo</Th>
              <Th>Marca</Th>
              <Th>Temporada</Th>
              <ThCI />
              <Th className="w-24">
                <span className="sr-only">Acciones</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {archivos.map((a) => (
              <tr key={a.archivo} className={FILA_CLASS}>
                <th scope="row" className={cn("whitespace-nowrap px-3 py-2 text-left font-semibold text-foreground", NUM)}>
                  {a.archivo}
                </th>
                <td className="whitespace-nowrap px-3 py-2 text-foreground">{a.marca}</td>
                <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{a.temporada}</td>
                <CeldasCI m={a} conBarra={false} />
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <button
                    type="button"
                    onClick={() => {
                      setOk(null);
                      setABorrar(a.archivo);
                    }}
                    disabled={borrar.isPending}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/5 px-2.5 text-sm font-semibold text-rose-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40 disabled:pointer-events-none disabled:opacity-50 dark:text-rose-300"
                  >
                    <Trash2 aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Borrar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Confirmacion
        abierto={aBorrar !== null}
        titulo="Borrar pedido"
        mensaje={
          <>
            Se borran todas las líneas de <span className="font-semibold text-foreground">{aBorrar}</span>.
            No se puede deshacer; vuelve a aparecer si el WMS lo sigue listando y se actualiza.
          </>
        }
        textoConfirmar={borrar.isPending ? "Borrando…" : "Borrar pedido"}
        pendiente={borrar.isPending}
        onConfirmar={confirmar}
        onCancelar={() => {
          if (!borrar.isPending) setABorrar(null);
        }}
      />
    </TablaContenedor>
  );
}
