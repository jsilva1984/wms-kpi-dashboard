"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Boxes,
  FileSpreadsheet,
  Link2,
  PackageCheck,
  PackageSearch,
  PackageX,
  Truck,
} from "lucide-react";
import { Aviso, BOTON_SECUNDARIO } from "@/components/admin/primitivas";
import { BotonExcel, VacioCI } from "@/components/carga-inicial/PartesCI";
import { KpiCard } from "@/components/kpis/KpiCard";
import { BotonLimpiar, BusquedaFiltro, PanelFiltros, SelectFiltro } from "@/components/noecom/controles";
import { ErrorCarga } from "@/components/noecom/Estados";
import { TablaContenedor } from "@/components/noecom/TablaMetricas";
import { AsociarLocalesDialog } from "@/components/seguimiento/AsociarLocalesDialog";
import { BarraSeguimiento } from "@/components/seguimiento/BarraSeguimiento";
import {
  contar,
  entero,
  ESTADOS,
  ETIQUETA_ESTADO,
  fechaIsoAR,
  filtrarLocales,
  gruposDe,
  NUM,
  SIN_GRUPO,
  type Filtros,
  type LocalFiltrado,
} from "@/components/seguimiento/comunes";
import { ImportarSeguimientoBoton } from "@/components/seguimiento/ImportarSeguimientoDialog";
import { SeguimientoSkeleton } from "@/components/seguimiento/SeguimientoSkeletons";
import { TablaLocales } from "@/components/seguimiento/TablaLocales";
import { useSeguimiento } from "@/hooks/queries/useSeguimiento";
import { descargarXlsx, escribirXlsx, type Celda, type Hoja } from "@/lib/productividad/escribirXlsx";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { cn } from "@/lib/utils";
import type { Importacion, SeguimientoResponse } from "@/schemas/seguimiento/seguimiento";

const FILTROS_VACIOS: Filtros = { q: "", grupo: "", estado: "" };

/* ---------------- Excel ---------------- */

function construirHojas(filas: readonly LocalFiltrado[]): Hoja[] {
  const resumen: Celda[][] = [
    [
      "Destino",
      "Código cliente",
      "Grupos",
      "Contenedores",
      "Unidades",
      ...ESTADOS.map((e) => ETIQUETA_ESTADO[e]),
    ],
  ];
  const detalle: Celda[][] = [
    [
      "Destino",
      "Código cliente",
      "Grupos",
      "Contenedor",
      "Tipo",
      "Unidades",
      "Estado",
      "Guía",
      "Estado guía",
      "Fecha guía",
      "Transporte",
      "Observación",
    ],
  ];
  for (const { local, contenedores, conteo } of filas) {
    const grupos = local.grupos.join(", ");
    resumen.push([
      local.destino,
      local.clienteCodigo,
      grupos,
      conteo.contenedores,
      conteo.unidades,
      ...ESTADOS.map((e) => conteo[e]),
    ]);
    for (const c of contenedores) {
      detalle.push([
        local.destino,
        local.clienteCodigo,
        grupos,
        c.contenedor,
        c.tipo === "SURTIDO" ? "Surtido" : "Normal",
        c.unidades,
        ETIQUETA_ESTADO[c.estado],
        c.guia,
        c.guiaEstado,
        c.guiaFecha ? { fecha: fechaIsoAR(c.guiaFecha) } : null,
        c.transporte,
        c.observacion,
      ]);
    }
  }
  return [
    { nombre: "Resumen por local", filas: resumen, anchos: [36, 14, 24, 14, 12, 13, 13, 13, 13, 16], autofiltro: true },
    {
      nombre: "Detalle",
      filas: detalle,
      anchos: [36, 14, 24, 18, 10, 10, 16, 12, 22, 12, 24, 40],
      autofiltro: true,
    },
  ];
}

/* ---------------- Componente ---------------- */

/** Status Remanentes › Seguimiento: contenedores pedidos a los locales (predespacho y despacho). */
export function SeguimientoRem() {
  const [importacion, setImportacion] = useState<string | null>(null);
  const { data, isPending, isError, error, refetch, isFetching, isPlaceholderData } = useSeguimiento(importacion);

  if (isPending) return <SeguimientoSkeleton />;
  if (!data) {
    return (
      <ErrorCarga
        error={error ?? new Error("No se recibieron datos.")}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudo cargar el Seguimiento"
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {isError && <ErrorCarga error={error} onReintentar={() => void refetch()} reintentando={isFetching} />}
      {data.actual === null ? (
        <SinImportaciones puedeImportar={data.puedeImportar} onImportado={setImportacion} />
      ) : (
        // `key`: filtros y drilldown se reinician al cambiar de importación.
        <Tablero
          key={data.actual.id}
          datos={data}
          actual={data.actual}
          seleccion={importacion ?? data.actual.id}
          onVista={setImportacion}
          onEliminada={() => setImportacion(null)}
          cargando={isPlaceholderData && isFetching}
        />
      )}
    </div>
  );
}

function SinImportaciones({
  puedeImportar,
  onImportado,
}: {
  puedeImportar: boolean;
  onImportado: (id: string) => void;
}) {
  return (
    <section className="flex flex-col items-center gap-4 rounded-xl border border-border/70 border-t-2 border-t-blue-500 bg-card px-6 py-14 text-center shadow-xs">
      <div className="rounded-xl bg-blue-500/10 p-3 text-blue-600 dark:text-blue-400">
        <FileSpreadsheet aria-hidden className="h-7 w-7" strokeWidth={1.75} />
      </div>
      <div className="max-w-lg">
        <h2 className="text-base font-semibold tracking-tight text-foreground">Todavía no hay importaciones</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {puedeImportar
            ? "Importá el primer Excel de pedidos a locales (PEDIDO CD …) para seguir cada contenedor en el predespacho y el despacho del WMS."
            : "Cuando alguien con permiso importe el Excel de pedidos a locales, vas a ver acá el seguimiento de cada contenedor."}
        </p>
      </div>
      {puedeImportar && <ImportarSeguimientoBoton onImportado={onImportado} variante="primario" />}
    </section>
  );
}

function Tablero({
  datos,
  actual,
  seleccion,
  onVista,
  onEliminada,
  cargando,
}: {
  datos: SeguimientoResponse;
  /** `datos.actual` ya verificado no nulo. */
  actual: Importacion;
  /** Importación elegida en el historial (puede estar cargándose todavía). */
  seleccion: string;
  onVista: (id: string) => void;
  onEliminada: () => void;
  cargando: boolean;
}) {
  const { locales, importaciones, puedeImportar, puedeEliminar } = datos;
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VACIOS);
  const [asociarAbierto, setAsociarAbierto] = useState(false);

  const sinCliente = useMemo(() => locales.filter((l) => l.clienteCodigo === null), [locales]);
  const contSinCliente = useMemo(
    () => sinCliente.reduce((s, l) => s + l.contenedores.length, 0),
    [sinCliente]
  );

  const opcionesGrupo = useMemo(
    () => [
      ...gruposDe(locales).map((g) => ({ valor: g, etiqueta: g })),
      { valor: SIN_GRUPO, etiqueta: "Sin grupo" },
    ],
    [locales]
  );
  const opcionesEstado = useMemo(() => ESTADOS.map((e) => ({ valor: e, etiqueta: ETIQUETA_ESTADO[e] })), []);

  const filas = useMemo(() => filtrarLocales(locales, filtros), [locales, filtros]);
  const total = useMemo(() => contar(filas.flatMap((f) => f.contenedores)), [filas]);

  const hayFiltros = filtros.q !== "" || filtros.grupo !== "" || filtros.estado !== "";
  const limpiar = () => setFiltros(FILTROS_VACIOS);
  const pctDe = (n: number): string =>
    total.contenedores > 0 ? `${Math.round((n / total.contenedores) * 100)} % de los contenedores` : "—";

  return (
    <div className="flex flex-col gap-6">
      <BarraSeguimiento
        importaciones={importaciones}
        actual={actual}
        seleccion={seleccion}
        puedeImportar={puedeImportar}
        puedeEliminar={puedeEliminar}
        onVista={onVista}
        onEliminada={onEliminada}
        cargando={cargando}
      />

      {sinCliente.length > 0 && (
        <Aviso tono="amber" role="status">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>
              <span className={NUM}>{entero(sinCliente.length)}</span>{" "}
              {sinCliente.length === 1 ? "local de ENVIAR A sin cliente asociado" : "locales de ENVIAR A sin cliente asociado"}:{" "}
              <span className="font-semibold">{sinCliente.map((l) => l.enviarA).join(", ")}</span> (
              <span className={NUM}>{entero(contSinCliente)}</span>{" "}
              {contSinCliente === 1 ? "contenedor" : "contenedores"}).
            </p>
            {puedeImportar && (
              <button
                type="button"
                onClick={() => setAsociarAbierto(true)}
                className={cn(
                  BOTON_SECUNDARIO,
                  "h-8 border-amber-500/50 text-amber-800 hover:border-amber-500 hover:bg-amber-500/10 dark:text-amber-300"
                )}
              >
                <Link2 aria-hidden className="h-4 w-4" strokeWidth={1.75} />
                Asociar
              </button>
            )}
          </div>
        </Aviso>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <KpiCard
          title="Contenedores"
          value={entero(total.contenedores)}
          icon={Boxes}
          status="neutral"
          detalle={`${entero(total.unidades)} unidades`}
        />
        <KpiCard
          title={ETIQUETA_ESTADO.DESP}
          value={entero(total.DESP)}
          icon={PackageCheck}
          status="optimal"
          detalle={pctDe(total.DESP)}
        />
        <KpiCard
          title={ETIQUETA_ESTADO.ENV}
          value={entero(total.ENV)}
          icon={Truck}
          status="trend"
          detalle={pctDe(total.ENV)}
        />
        <KpiCard
          title={ETIQUETA_ESTADO.OK}
          value={entero(total.OK)}
          icon={PackageSearch}
          status="neutral"
          detalle={pctDe(total.OK)}
        />
        <KpiCard
          title={ETIQUETA_ESTADO.OTRO}
          value={entero(total.OTRO)}
          icon={ArrowLeftRight}
          status="warning"
          detalle={pctDe(total.OTRO)}
        />
        <KpiCard
          title={ETIQUETA_ESTADO.SIN}
          value={entero(total.SIN)}
          icon={PackageX}
          status="critical"
          detalle={pctDe(total.SIN)}
        />
      </div>

      <PanelFiltros>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]">
          <BusquedaFiltro
            etiqueta="Buscar"
            valor={filtros.q}
            onCambiar={(q) => setFiltros((f) => ({ ...f, q }))}
            placeholder="Local o contenedor"
          />
          <SelectFiltro
            etiqueta="Grupo"
            valor={filtros.grupo}
            onCambiar={(grupo) => setFiltros((f) => ({ ...f, grupo }))}
            opciones={opcionesGrupo}
            textoTodos="Todos"
          />
          <SelectFiltro
            etiqueta="Estado"
            valor={filtros.estado}
            onCambiar={(v) => setFiltros((f) => ({ ...f, estado: ESTADOS.find((e) => e === v) ?? "" }))}
            opciones={opcionesEstado}
            textoTodos="Todos"
          />
          <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
        </div>
      </PanelFiltros>

      <TablaContenedor
        titulo="Resumen por local"
        descripcion={
          <>
            <span className={NUM}>{entero(filas.length)}</span> {filas.length === 1 ? "local" : "locales"}. Hacé
            click en un local para ver sus contenedores.
          </>
        }
        acento="emerald"
        acciones={
          <BotonExcel
            deshabilitado={filas.length === 0}
            titulo="Descargar el resumen por local y el detalle de contenedores con los filtros aplicados"
            armar={async () => {
              const bytes = await escribirXlsx(construirHojas(filas));
              descargarXlsx(bytes, `remanentes_seguimiento_${hoyArgentina()}.xlsx`);
            }}
          />
        }
      >
        {filas.length === 0 ? (
          <VacioCI
            icono={PackageSearch}
            mensaje={hayFiltros ? "No hay coincidencias con estos filtros." : "La importación no tiene contenedores."}
            onLimpiar={hayFiltros ? limpiar : undefined}
          />
        ) : (
          <TablaLocales filas={filas} />
        )}
      </TablaContenedor>

      {puedeImportar && (
        <AsociarLocalesDialog
          abierto={asociarAbierto}
          onCerrar={() => setAsociarAbierto(false)}
          locales={sinCliente}
          importacion={actual.id}
          onVista={onVista}
        />
      )}
    </div>
  );
}
