"use client";

import { useId, useMemo, useState } from "react";
import { ArrowLeftRight, ArrowRight, FileDown, Loader2, Package } from "lucide-react";
import { Aviso } from "@/components/admin/primitivas";
import { CodigoHoja, ListaEtiquetas, NombreLocal } from "@/components/expedicion/compartidos";
import { fechaCorta, NUM } from "@/components/expedicion/comunes";
import { ResultadosDespachadosSkeleton } from "@/components/expedicion/HojaRutaSkeleton";
import { KpiCard } from "@/components/kpis/KpiCard";
import {
  BotonLimpiar,
  BusquedaFiltro,
  CAMPO_CLASS,
  EtiquetaFiltro,
  MostrarMas,
  PanelFiltros,
  SelectFiltro,
} from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { FILA_CLASS, TABLA_CLASS, Th } from "@/components/noecom/TablaMetricas";
import { useDespachados } from "@/hooks/queries/useHojasRuta";
import {
  excelDespachados,
  FILTROS_DESPACHADOS_VACIOS,
  filtrarDespachados,
  type FiltrosDespachados,
} from "@/lib/expedicion/formHoja";
import { fmtEntero, fmtFechaHora } from "@/lib/format";
import { descargarXlsx, escribirXlsx } from "@/lib/productividad/escribirXlsx";
import { rangoUltimosDias, type Rango } from "@/lib/reglas/semanas";
import { cn } from "@/lib/utils";
import { DespachadosQuerySchema, type InterlocalDespachado } from "@/schemas/expedicion/hojasRuta";
import {
  ETIQUETA_MARCA,
  ETIQUETA_TIPO_ENVIO,
  MARCAS_INTERLOCAL,
  TIPOS_ENVIO,
} from "@/schemas/expedicion/interlocales";

const DIAS_POR_DEFECTO = 30;
const PASO = 100;
const TD = "px-3 py-2.5 align-top";
const OPCIONES_MARCA = MARCAS_INTERLOCAL.map((m) => ({ valor: m, etiqueta: ETIQUETA_MARCA[m] }));
const OPCIONES_TIPO = TIPOS_ENVIO.map((t) => ({ valor: t, etiqueta: ETIQUETA_TIPO_ENVIO[t] }));

function CampoFecha({
  etiqueta,
  valor,
  onCambiar,
  idError,
}: {
  etiqueta: string;
  valor: string;
  onCambiar: (v: string) => void;
  /** Aviso del rango inválido, si lo hay. */
  idError?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <EtiquetaFiltro htmlFor={id}>{etiqueta}</EtiquetaFiltro>
      <input
        id={id}
        type="date"
        value={valor}
        onChange={(e) => onCambiar(e.target.value)}
        aria-invalid={idError ? true : undefined}
        aria-describedby={idError}
        className={cn(CAMPO_CLASS, NUM, "w-full", idError && "border-rose-500/60")}
      />
    </div>
  );
}

function BotonExportar({
  interlocales,
  rango,
  deshabilitado,
}: {
  interlocales: readonly InterlocalDespachado[];
  rango: Rango;
  deshabilitado: boolean;
}) {
  const [estado, setEstado] = useState<"idle" | "armando" | "error">("idle");

  const exportar = async () => {
    setEstado("armando");
    try {
      const bytes = await escribirXlsx(excelDespachados(interlocales));
      descargarXlsx(bytes, `despachados_${rango.desde}_${rango.hasta}.xlsx`);
      setEstado("idle");
    } catch (err) {
      console.error("[despachados] Exportar a Excel:", err);
      setEstado("error");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span role="status" className="text-xs font-medium text-rose-700 dark:text-rose-300">
        {estado === "error" && "No se pudo armar el Excel. Probá de nuevo."}
      </span>
      <button
        type="button"
        onClick={() => void exportar()}
        disabled={deshabilitado || estado === "armando" || interlocales.length === 0}
        aria-busy={estado === "armando"}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-sm font-semibold text-emerald-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:pointer-events-none disabled:opacity-60 dark:text-emerald-300"
      >
        {estado === "armando" ? (
          <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
        ) : (
          <FileDown aria-hidden className="h-4 w-4" strokeWidth={1.75} />
        )}
        {estado === "armando" ? "Armando Excel…" : "Exportar a Excel"}
      </button>
    </div>
  );
}

function SalioEn({ hoja }: { hoja: InterlocalDespachado["hoja"] }) {
  if (!hoja) return <span className="text-muted-foreground">Sin dato</span>;
  return (
    <>
      <CodigoHoja id={hoja.id} className="block text-foreground" />
      <span className={cn("block text-xs text-muted-foreground", hoja.impresaEn && NUM)}>
        {hoja.impresaEn ? fmtFechaHora.format(new Date(hoja.impresaEn)) : "Sin dato"}
      </span>
    </>
  );
}

function Fila({ interlocal: i }: { interlocal: InterlocalDespachado }) {
  return (
    <tr className={FILA_CLASS}>
      <th scope="row" className={cn(TD, "text-left font-normal whitespace-nowrap")}>
        <span className={cn(NUM, "block font-semibold text-foreground")}>{i.movimiento}</span>
        <span className={cn(NUM, "block text-xs text-muted-foreground")}>{fechaCorta(i.fecha)}</span>
        {i.remito && i.remito !== i.movimiento && (
          <span className="block text-xs text-muted-foreground">
            Remito <span className={NUM}>{i.remito}</span>
          </span>
        )}
      </th>
      <td className={cn(TD, "min-w-64 text-foreground")}>
        <span className="flex flex-wrap items-center gap-x-1.5">
          <NombreLocal local={i.origen} />
          <ArrowRight aria-label="a" className="h-3.5 w-3.5 shrink-0 text-teal-500" strokeWidth={1.75} />
          <NombreLocal local={i.destino} />
        </span>
        {i.observaciones && <span className="mt-0.5 block text-xs break-words text-muted-foreground">{i.observaciones}</span>}
      </td>
      <td className={cn(TD, "whitespace-nowrap")}>
        <span className="block font-medium text-violet-700 dark:text-violet-300">
          {i.marca ? ETIQUETA_MARCA[i.marca] : "Sin marca"}
        </span>
        <span className="block text-xs text-muted-foreground">{ETIQUETA_TIPO_ENVIO[i.tipo]}</span>
      </td>
      <td className={cn(TD, "max-w-72")}>
        <span className={cn(NUM, "block font-semibold text-blue-600 dark:text-blue-400")}>{fmtEntero.format(i.bultos)}</span>
        <ListaEtiquetas etiquetas={i.etiquetas} />
      </td>
      <td className={cn(TD, "whitespace-nowrap")}>
        <SalioEn hoja={i.hoja} />
      </td>
    </tr>
  );
}

export function HistoricoDespachados() {
  const idError = useId();
  const [rango, setRango] = useState<Rango>(() => rangoUltimosDias(DIAS_POR_DEFECTO));
  const [filtros, setFiltros] = useState<FiltrosDespachados>(FILTROS_DESPACHADOS_VACIOS);
  const [visibles, setVisibles] = useState(PASO);

  const validacion = DespachadosQuerySchema.safeParse(rango);
  const errorRango = validacion.success ? null : (validacion.error.issues[0]?.message ?? "Revisá las fechas.");
  const query = useDespachados(rango.desde, rango.hasta);
  const { data, isPlaceholderData } = query;

  const filas = useMemo(() => filtrarDespachados(data?.interlocales ?? [], filtros), [data, filtros]);
  const bultos = useMemo(() => filas.reduce((total, i) => total + i.bultos, 0), [filas]);
  const hayFiltros = filtros.texto !== "" || filtros.marca !== "" || filtros.tipo !== "";

  const filtrar = (cambio: Partial<FiltrosDespachados>) => {
    setFiltros((f) => ({ ...f, ...cambio }));
    setVisibles(PASO);
  };
  const cambiarRango = (cambio: Partial<Rango>) => {
    setRango((r) => ({ ...r, ...cambio }));
    setVisibles(PASO);
  };
  const limpiar = () => filtrar(FILTROS_DESPACHADOS_VACIOS);

  return (
    <div className="flex flex-col gap-6">
      <PanelFiltros>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <CampoFecha
            etiqueta="Desde"
            valor={rango.desde}
            onCambiar={(desde) => cambiarRango({ desde })}
            idError={errorRango ? idError : undefined}
          />
          <CampoFecha
            etiqueta="Hasta"
            valor={rango.hasta}
            onCambiar={(hasta) => cambiarRango({ hasta })}
            idError={errorRango ? idError : undefined}
          />
          <BusquedaFiltro
            etiqueta="Buscar"
            valor={filtros.texto}
            onCambiar={(texto) => filtrar({ texto })}
            placeholder="Local, movimiento, remito, etiqueta, HDR…"
            className="lg:col-span-2"
          />
          <SelectFiltro
            etiqueta="Marca"
            valor={filtros.marca}
            onCambiar={(marca) => filtrar({ marca })}
            opciones={OPCIONES_MARCA}
            textoTodos="Todas"
          />
          <SelectFiltro
            etiqueta="Tipo de envío"
            valor={filtros.tipo}
            onCambiar={(tipo) => filtrar({ tipo })}
            opciones={OPCIONES_TIPO}
          />
          <div>
            <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
          </div>
        </div>
        {errorRango && (
          <Aviso tono="rose" role="alert" id={idError}>
            {errorRango}
          </Aviso>
        )}
      </PanelFiltros>

      {!errorRango && query.isError && (
        <ErrorCarga
          error={query.error}
          onReintentar={() => void query.refetch()}
          reintentando={query.isFetching}
          titulo="No se pudieron cargar los despachados"
        />
      )}
      {!errorRango && query.isPending && <ResultadosDespachadosSkeleton />}

      {!errorRango && data && (
        <div
          aria-busy={isPlaceholderData}
          className={cn("flex flex-col gap-6 transition-opacity duration-150 ease-out", isPlaceholderData && "opacity-60")}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <KpiCard title="Interlocales" value={fmtEntero.format(filas.length)} unit="despachados" icon={ArrowLeftRight} />
            <KpiCard title="Bultos" value={fmtEntero.format(bultos)} icon={Package} status="trend" />
          </div>

          <section
            aria-label="Interlocales despachados"
            className="overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-teal-500 bg-card shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3">
              <p role="status" className="text-sm text-muted-foreground">
                <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(filas.length)}</span>{" "}
                {filas.length === 1 ? "interlocal" : "interlocales"}
                {hayFiltros && (
                  <>
                    {" "}
                    de <span className={NUM}>{fmtEntero.format(data.interlocales.length)}</span>
                  </>
                )}
              </p>
              <BotonExportar interlocales={filas} rango={rango} deshabilitado={isPlaceholderData} />
            </div>
            {filas.length === 0 ? (
              <EstadoVacio
                mensaje={
                  hayFiltros ? "No hay despachados que coincidan con los filtros." : "No hay interlocales despachados en esas fechas."
                }
                onLimpiar={hayFiltros ? limpiar : undefined}
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className={cn(TABLA_CLASS, "min-w-[920px]")}>
                    <thead>
                      <tr>
                        <Th>Movimiento y fecha</Th>
                        <Th>Origen y destino</Th>
                        <Th>Marca y tipo</Th>
                        <Th>Bultos y etiquetas</Th>
                        <Th>Salió en</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {filas.slice(0, visibles).map((i) => (
                        <Fila key={i.id} interlocal={i} />
                      ))}
                    </tbody>
                  </table>
                </div>
                <MostrarMas
                  visibles={Math.min(visibles, filas.length)}
                  total={filas.length}
                  paso={PASO}
                  onMostrarMas={() => setVisibles((v) => v + PASO)}
                />
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
