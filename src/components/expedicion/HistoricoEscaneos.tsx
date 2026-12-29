"use client";

import { useId, useMemo, useState } from "react";
import { CheckCircle2, Clock, PackageX, ScanSearch } from "lucide-react";
import { Aviso } from "@/components/admin/primitivas";
import { BotonExportar, CampoFecha } from "@/components/expedicion/compartidosHistorico";
import { NUM } from "@/components/expedicion/comunes";
import { ResultadosEscaneosSkeleton } from "@/components/expedicion/HistoricoEscaneosSkeleton";
import { TablaEscaneos } from "@/components/expedicion/TablaEscaneos";
import { KpiCard } from "@/components/kpis/KpiCard";
import { BotonLimpiar, BusquedaFiltro, MostrarMas, PanelFiltros, SelectFiltro } from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { useEscaneos } from "@/hooks/queries/useEscaneos";
import {
  ESTADOS_ESCANEO,
  ETIQUETA_ESTADO_ESCANEO,
  excelEscaneos,
  filtrarEscaneos,
  FILTROS_ESCANEOS_VACIOS,
  resumirEscaneos,
  type FiltrosEscaneos,
} from "@/lib/expedicion/escaneos";
import { fmtEntero } from "@/lib/format";
import { rangoUltimosDias, type Rango } from "@/lib/reglas/semanas";
import { cn } from "@/lib/utils";
import { EscaneosQuerySchema } from "@/schemas/expedicion/controlBultos";

const DIAS_POR_DEFECTO = 30;
const PASO = 100;
const OPCIONES_RESULTADO = ESTADOS_ESCANEO.map((e) => ({ valor: e, etiqueta: ETIQUETA_ESTADO_ESCANEO[e] }));

export function HistoricoEscaneos() {
  const idError = useId();
  const [rango, setRango] = useState<Rango>(() => rangoUltimosDias(DIAS_POR_DEFECTO));
  const [filtros, setFiltros] = useState<FiltrosEscaneos>(FILTROS_ESCANEOS_VACIOS);
  const [visibles, setVisibles] = useState(PASO);

  const validacion = EscaneosQuerySchema.safeParse(rango);
  const errorRango = validacion.success ? null : (validacion.error.issues[0]?.message ?? "Revisá las fechas.");
  const query = useEscaneos(rango.desde, rango.hasta);
  const { data, isPlaceholderData } = query;

  const filas = useMemo(() => filtrarEscaneos(data?.escaneos ?? [], filtros), [data, filtros]);
  const resumen = useMemo(() => resumirEscaneos(filas), [filas]);
  const hayFiltros = filtros.texto !== "" || filtros.resultado !== "";

  const filtrar = (cambio: Partial<FiltrosEscaneos>) => {
    setFiltros((f) => ({ ...f, ...cambio }));
    setVisibles(PASO);
  };
  const cambiarRango = (cambio: Partial<Rango>) => {
    setRango((r) => ({ ...r, ...cambio }));
    setVisibles(PASO);
  };
  const limpiar = () => filtrar(FILTROS_ESCANEOS_VACIOS);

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
            placeholder="HDR, local, usuario, bulto, guía, movimiento…"
            className="lg:col-span-2"
          />
          <SelectFiltro
            etiqueta="Resultado"
            valor={filtros.resultado}
            onCambiar={(resultado) => filtrar({ resultado })}
            opciones={OPCIONES_RESULTADO}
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
          titulo="No se pudieron cargar los escaneos"
        />
      )}
      {!errorRango && query.isPending && <ResultadosEscaneosSkeleton />}

      {!errorRango && data && (
        <div
          aria-busy={isPlaceholderData}
          className={cn("flex flex-col gap-6 transition-opacity duration-150 ease-out", isPlaceholderData && "opacity-60")}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard title="Controles" value={fmtEntero.format(resumen.controles)} icon={ScanSearch} status="trend" />
            <KpiCard title="Completos" value={fmtEntero.format(resumen.completo)} icon={CheckCircle2} status="optimal" />
            <KpiCard title="Con faltante" value={fmtEntero.format(resumen.incompleto)} icon={PackageX} status="warning" />
            <KpiCard title="Sin terminar" value={fmtEntero.format(resumen.abierto)} icon={Clock} />
          </div>

          <section
            aria-label="Controles de bultos"
            className="overflow-hidden rounded-xl border border-border/70 border-t-2 border-t-teal-500 bg-card shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3">
              <p role="status" className="text-sm text-muted-foreground">
                <span className={cn(NUM, "font-semibold text-foreground")}>{fmtEntero.format(filas.length)}</span>{" "}
                {filas.length === 1 ? "control" : "controles"}
                {hayFiltros && (
                  <>
                    {" "}
                    de <span className={NUM}>{fmtEntero.format(data.escaneos.length)}</span>
                  </>
                )}
              </p>
              <BotonExportar
                armar={() => excelEscaneos(filas)}
                archivo={`escaneos_${rango.desde}_${rango.hasta}.xlsx`}
                deshabilitado={isPlaceholderData || filas.length === 0}
              />
            </div>
            {filas.length === 0 ? (
              <EstadoVacio
                mensaje={hayFiltros ? "No hay controles que coincidan con los filtros." : "No hay controles en esas fechas."}
                onLimpiar={hayFiltros ? limpiar : undefined}
              />
            ) : (
              <>
                <TablaEscaneos escaneos={filas.slice(0, visibles)} />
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
