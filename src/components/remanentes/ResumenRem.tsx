"use client";

import { Fragment, useMemo, useState } from "react";
import {
  Boxes,
  ChevronRight,
  Clock,
  Database,
  Eye,
  EyeOff,
  Gauge,
  Hourglass,
  PackageCheck,
  PackageSearch,
  Trash2,
  Warehouse,
} from "lucide-react";
import { Aviso, Confirmacion } from "@/components/admin/primitivas";
import {
  completitud,
  entero,
  NUM,
  opcionesDe,
  pctExcel,
  pendientes,
  porcentaje,
  sumar,
  tonoCompletitud,
} from "@/components/carga-inicial/comunes";
import { BotonExcel, CeldasCI, DesgloseGrupo, ThCI, VacioCI } from "@/components/carga-inicial/PartesCI";
import { KpiCard, type KpiStatus } from "@/components/kpis/KpiCard";
import { BotonLimpiar, PanelFiltros, SelectFiltro } from "@/components/noecom/controles";
import { ErrorCarga } from "@/components/noecom/Estados";
import { FILA_CLASS, TABLA_CLASS, TablaContenedor, Th } from "@/components/noecom/TablaMetricas";
import {
  consolidarMarcaArchivo,
  consolidarMarcaArchivoGrupo,
  desglosePorGrupoArchivo,
  type MarcaArchivo,
} from "@/components/remanentes/comunes";
import { ResumenRemSkeleton } from "@/components/remanentes/RemanentesSkeletons";
import {
  useBorrarPedidoRem,
  useMostrarArchivo,
  useOcultarArchivo,
  useResumenRem,
} from "@/hooks/queries/useRemanentes";
import { fmtFechaHora } from "@/lib/format";
import { descargarXlsx, escribirXlsx, type Celda, type Hoja } from "@/lib/productividad/escribirXlsx";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { cn } from "@/lib/utils";
import type { FilaResumenRem, ResumenRemResponse } from "@/schemas/remanentes/remanentes";

const STATUS_COMPLETITUD: Record<ReturnType<typeof tonoCompletitud>, KpiStatus> = {
  emerald: "optimal",
  amber: "warning",
  rose: "critical",
};

const BOTON_ACCION =
  "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-semibold transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50";

/* ---------------- Excel ---------------- */

const ENCABEZADO_METRICAS = [
  "Pedidas",
  "Distribuidas",
  "Pendientes",
  "A Repartir",
  "En Stock",
  "% Completitud",
] as const;

function construirHojas(filas: readonly FilaResumenRem[], consolidado: readonly MarcaArchivo[]): Hoja[] {
  const resumen: Celda[][] = [["Marca", "Archivo", ...ENCABEZADO_METRICAS]];
  for (const ma of consolidado) {
    resumen.push([
      ma.marca,
      ma.archivo,
      ma.pedidas,
      ma.distribuidas,
      pendientes(ma),
      ma.aRepartir,
      ma.stock,
      pctExcel(ma),
    ]);
  }
  const porGrupo: Celda[][] = [["Marca", "Archivo", "Grupo", ...ENCABEZADO_METRICAS]];
  for (const g of consolidarMarcaArchivoGrupo(filas)) {
    porGrupo.push([
      g.marca,
      g.archivo,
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
    { nombre: "Resumen", filas: resumen, anchos: [18, 44, 12, 13, 12, 12, 12, 14], autofiltro: true },
    {
      nombre: "Por grupo",
      filas: porGrupo,
      anchos: [18, 44, 28, 12, 13, 12, 12, 12, 14],
      autofiltro: true,
    },
  ];
}

/* ---------------- Componente ---------------- */

/** Status Remanentes · Resumen: avance de distribución por marca y archivo. */
export function ResumenRem() {
  const { data, isPending, isError, error, refetch, isFetching } = useResumenRem();

  if (isPending) return <ResumenRemSkeleton />;
  if (!data) {
    return (
      <ErrorCarga
        error={error ?? new Error("No se recibieron datos.")}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudo cargar el Resumen de Remanentes"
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

function Tablero({ datos }: { datos: ResumenRemResponse }) {
  const { filas, puedeEliminar, puedeOcultar } = datos;

  const [marca, setMarca] = useState("");
  const [temporada, setTemporada] = useState("");
  const [grupo, setGrupo] = useState("");
  const [expandida, setExpandida] = useState<string | null>(null);
  const [verOcultos, setVerOcultos] = useState(false);

  const ocultar = useOcultarArchivo();
  const mostrar = useMostrarArchivo();
  const borrar = useBorrarPedidoRem();
  const [aBorrar, setABorrar] = useState<string | null>(null);
  const [ok, setOk] = useState<React.ReactNode>(null);

  const ocultos = useMemo(() => new Set(datos.ocultos), [datos.ocultos]);
  const cantOcultos = datos.ocultos.length;

  /** Filas que se ven (y cuentan): sin los ocultos, salvo "Ver ocultos". */
  const visibles = useMemo(
    () => (verOcultos ? filas : filas.filter((f) => !ocultos.has(f.archivo))),
    [filas, ocultos, verOcultos]
  );

  const opciones = useMemo(
    () => ({
      marcas: opcionesDe(visibles.map((f) => f.marca)),
      temporadas: opcionesDe(visibles.map((f) => f.temporada)),
      grupos: opcionesDe(visibles.map((f) => f.grupo)),
    }),
    [visibles]
  );

  const filtradas = useMemo(
    () =>
      visibles.filter(
        (f) =>
          (marca === "" || f.marca === marca) &&
          (temporada === "" || f.temporada === temporada) &&
          (grupo === "" || f.grupo === grupo)
      ),
    [visibles, marca, temporada, grupo]
  );

  const consolidado = useMemo(() => consolidarMarcaArchivo(filtradas), [filtradas]);
  const total = useMemo(() => sumar(filtradas), [filtradas]);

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
    for (const ma of consolidado) {
      if (ma.marca !== anterior) s.add(ma.clave);
      anterior = ma.marca;
    }
    return s;
  }, [consolidado]);

  const sinFoto = datos.actualizadoEn === null && filas.length === 0;
  const todoOculto = filas.length > 0 && visibles.length === 0;
  const conAccion = puedeOcultar || puedeEliminar;
  const columnas = conAccion ? 9 : 8;

  const errorAccion = ocultar.error ?? mostrar.error ?? borrar.error;
  const limpiarAvisos = () => {
    ocultar.reset();
    mostrar.reset();
    borrar.reset();
    setOk(null);
  };

  const alternarOculto = (archivo: string, estaOculto: boolean) => {
    limpiarAvisos();
    if (estaOculto) {
      mostrar.mutate(archivo, {
        onSuccess: () =>
          setOk(
            <>
              <span className="font-semibold">{archivo}</span> vuelve a verse y a contar en el Resumen.
            </>
          ),
      });
    } else {
      ocultar.mutate(archivo, {
        onSuccess: () =>
          setOk(
            <>
              Se ocultó <span className="font-semibold">{archivo}</span>. Sigue en la base: usá
              &quot;Ver ocultos&quot; para verlo.
            </>
          ),
      });
    }
  };

  const confirmarBorrado = () => {
    if (aBorrar === null) return;
    const archivo = aBorrar;
    borrar.mutate(archivo, {
      onSuccess: (r) => {
        setOk(
          <>
            Se borró <span className="font-semibold">{archivo}</span> (
            <span className={NUM}>{entero(r.borradas)}</span> líneas).
          </>
        );
        setABorrar(null);
      },
      onError: () => setABorrar(null),
    });
  };

  const ocupadoCon = (archivo: string): boolean =>
    (ocultar.isPending && ocultar.variables === archivo) ||
    (mostrar.isPending && mostrar.variables === archivo) ||
    (borrar.isPending && borrar.variables === archivo);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
          <Clock aria-hidden className="h-4 w-4 text-amber-500" strokeWidth={1.75} />
          Última actualización:{" "}
          <span className={cn(NUM, "font-semibold text-foreground")}>
            {datos.actualizadoEn ? fmtFechaHora.format(new Date(datos.actualizadoEn)) : "—"}
          </span>
        </p>
        {cantOcultos > 0 && (
          <button
            type="button"
            aria-pressed={verOcultos}
            onClick={() => setVerOcultos((v) => !v)}
            title={
              verOcultos
                ? "Dejar de mostrar los archivos ocultos"
                : "Mostrar los archivos ocultos (atenuados) y sumarlos al Resumen"
            }
            className={cn(
              BOTON_ACCION,
              "focus-visible:ring-violet-500/40",
              verOcultos
                ? "border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300"
                : "border-violet-500/30 bg-violet-500/5 text-violet-700 dark:text-violet-300"
            )}
          >
            {verOcultos ? (
              <EyeOff aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <Eye aria-hidden className="h-4 w-4" strokeWidth={1.75} />
            )}
            {verOcultos ? "Esconder ocultos" : "Ver ocultos"} (
            <span className={NUM}>{entero(cantOcultos)}</span>)
          </button>
        )}
      </div>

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
        titulo="Avance por marca y archivo"
        descripcion="Hacé click en un archivo para ver el desglose por grupo."
        acento="emerald"
        acciones={
          <BotonExcel
            deshabilitado={consolidado.length === 0}
            titulo="Descargar Resumen y Por grupo con los filtros aplicados"
            armar={async () => {
              const bytes = await escribirXlsx(construirHojas(filtradas, consolidado));
              descargarXlsx(bytes, `remanentes_resumen_${hoyArgentina()}.xlsx`);
            }}
          />
        }
      >
        {(errorAccion || ok) && (
          <div className="flex flex-col gap-2 px-5 py-3">
            {errorAccion && (
              <Aviso tono="rose" role="alert" onCerrar={limpiarAvisos}>
                {errorAccion.message}
              </Aviso>
            )}
            {ok && (
              <Aviso tono="emerald" role="status" onCerrar={() => setOk(null)}>
                {ok}
              </Aviso>
            )}
          </div>
        )}

        {sinFoto ? (
          <VacioCI icono={Database} mensaje="Todavía no se actualizaron los Remanentes desde el WMS." />
        ) : todoOculto ? (
          <VacioCI
            icono={EyeOff}
            mensaje='Todos los archivos están ocultos. Usá "Ver ocultos" para verlos.'
          />
        ) : consolidado.length === 0 ? (
          <VacioCI
            icono={PackageSearch}
            mensaje="No hay coincidencias con estos filtros."
            onLimpiar={hayFiltros ? limpiar : undefined}
          />
        ) : (
          <table className={cn(TABLA_CLASS, conAccion && "min-w-[1040px]")}>
            <thead>
              <tr>
                <Th className="w-40">Marca</Th>
                <Th>Archivo</Th>
                <ThCI />
                {conAccion && <Th numerico className="w-48">Acción</Th>}
              </tr>
              <tr className="border-b-2 border-blue-500/30 bg-blue-500/[0.06] font-semibold">
                <th scope="row" colSpan={2} className="px-3 py-2.5 text-left">
                  <span className="text-xs font-bold tracking-wide text-blue-700 uppercase dark:text-blue-300">
                    Subtotal — {etiquetaSubtotal}
                  </span>
                </th>
                <CeldasCI m={total} conBarra={false} className="py-2.5" />
                {conAccion && <td aria-hidden />}
              </tr>
            </thead>
            <tbody>
              {consolidado.map((ma) => {
                const abierta = expandida === ma.clave;
                const estaOculto = ocultos.has(ma.archivo);
                const ocupado = ocupadoCon(ma.archivo);
                return (
                  <Fragment key={ma.clave}>
                    <tr
                      className={cn(
                        FILA_CLASS,
                        primerasDeMarca.has(ma.clave) && "border-t-2 border-t-border",
                        abierta && "bg-violet-500/[0.06] hover:bg-violet-500/[0.08]",
                        estaOculto && "opacity-50"
                      )}
                    >
                      <td
                        className={cn(
                          "whitespace-nowrap px-3 py-2",
                          primerasDeMarca.has(ma.clave)
                            ? "font-semibold text-foreground"
                            : "text-muted-foreground"
                        )}
                      >
                        {ma.marca}
                      </td>
                      <th scope="row" className="px-3 py-2 text-left font-normal">
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            aria-expanded={abierta}
                            onClick={() => setExpandida((prev) => (prev === ma.clave ? null : ma.clave))}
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
                              {ma.archivo}
                            </span>
                          </button>
                          {estaOculto && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/40 bg-violet-500/10 px-2 py-0.5 text-[11px] font-bold text-violet-700 dark:text-violet-300">
                              <EyeOff aria-hidden className="h-3 w-3" strokeWidth={1.75} />
                              Oculto
                            </span>
                          )}
                        </span>
                      </th>
                      <CeldasCI m={ma} />
                      {conAccion && (
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          <span className="inline-flex items-center justify-end gap-2">
                            {puedeOcultar && (
                              <button
                                type="button"
                                onClick={() => alternarOculto(ma.archivo, estaOculto)}
                                disabled={ocupado}
                                aria-busy={ocupado}
                                className={cn(
                                  BOTON_ACCION,
                                  "border-violet-500/30 bg-violet-500/5 text-violet-700 focus-visible:ring-violet-500/40 dark:text-violet-300"
                                )}
                              >
                                {estaOculto ? (
                                  <Eye aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                                ) : (
                                  <EyeOff aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                                )}
                                {estaOculto ? "Mostrar" : "Ocultar"}
                              </button>
                            )}
                            {puedeEliminar && (
                              <button
                                type="button"
                                onClick={() => {
                                  limpiarAvisos();
                                  setABorrar(ma.archivo);
                                }}
                                disabled={ocupado}
                                className={cn(
                                  BOTON_ACCION,
                                  "border-rose-500/30 bg-rose-500/5 text-rose-700 focus-visible:ring-rose-500/40 dark:text-rose-300"
                                )}
                              >
                                <Trash2 aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
                                Borrar
                              </button>
                            )}
                          </span>
                        </td>
                      )}
                    </tr>
                    {abierta && (
                      <tr className="border-b border-border/60">
                        <td colSpan={columnas} className="bg-muted/20 px-3 py-3">
                          <DesgloseGrupo
                            grupos={desglosePorGrupoArchivo(filtradas, ma.marca, ma.archivo)}
                          />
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

      <Confirmacion
        abierto={aBorrar !== null}
        titulo="Borrar archivo"
        mensaje={
          <>
            Se borran todas las líneas de <span className="font-semibold text-foreground">{aBorrar}</span>.
            Si el WMS lo sigue listando vuelve con el próximo Actualizar.
          </>
        }
        textoConfirmar={borrar.isPending ? "Borrando…" : "Borrar archivo"}
        pendiente={borrar.isPending}
        onConfirmar={confirmarBorrado}
        onCancelar={() => {
          if (!borrar.isPending) setABorrar(null);
        }}
      />
    </div>
  );
}
