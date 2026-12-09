"use client";

import { useMemo, useState } from "react";
import { usePorFechaEcom } from "@/hooks/queries/useEcom";
import { filtrarPorRango } from "@/lib/noecom/filtrarPorRango";
import { consolidarPorFecha, subtotal } from "@/lib/noecom/porFecha";
import { semanasConDatosDe } from "@/lib/reglas/semanas";
import { cn } from "@/lib/utils";
import type { FilaPorFechaEcom } from "@/schemas/ecom/ecom";
import { BotonLimpiar, PanelFiltros, SelectFiltro } from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import {
  diasDelFiltro,
  FiltroRango,
  filtroUltimosDias,
  type FiltroFecha,
} from "@/components/noecom/FiltroRango";
import { MarcaEtiqueta, useMarcasInfo } from "@/components/noecom/MarcaDot";
import {
  CeldasMetricas,
  FILA_CLASS,
  SubtotalFila,
  TABLA_CLASS,
  TablaContenedor,
  Th,
  ThMetricas,
} from "@/components/noecom/TablaMetricas";
import { fechaCorta, fechasDe, NUM, valoresUnicos } from "@/components/noecom/util";
import { EstadoSinDatosEcom, OPCIONES_CANAL_ECOM } from "@/components/ecom/comunes";
import { PorFechaEcomSkeleton } from "@/components/ecom/EcomSkeletons";

/** Por Fecha Ecom (spec §7.3): el servidor devuelve todo y se filtra en el navegador. */
export function PorFechaEcom() {
  const { data, isPending, isError, error, refetch, isFetching } = usePorFechaEcom();
  const { info } = useMarcasInfo();

  const [fecha, setFecha] = useState<FiltroFecha>(() => filtroUltimosDias(7));
  const [marca, setMarca] = useState("");
  const [canal, setCanal] = useState("");

  const filas = useMemo<FilaPorFechaEcom[]>(() => data?.filas ?? [], [data]);

  const opciones = useMemo(() => {
    const marcas = valoresUnicos(filas.map((f) => f.marcaId))
      .map((id) => ({ valor: id, etiqueta: info(id).nombre }))
      .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es-AR"));
    return { marcas, semanas: semanasConDatosDe(fechasDe(filas)) };
  }, [filas, info]);

  const { consolidadas, sumas } = useMemo(() => {
    // 1) Fecha (rango / fecha puntual / semana). Las filas sin fecha quedan fuera de cualquier rango.
    // 2) Marca y canal (el canal solo filtra, no es columna).
    const filtradas = filtrarPorRango(filas, fecha).filter(
      (f) => (marca === "" || f.marcaId === marca) && (canal === "" || f.canal === canal)
    );
    // 3) Consolidar por (fecha, marca): fecha desc; dentro de la fecha uni desc.
    const cons = consolidarPorFecha(filtradas);
    return { consolidadas: cons, sumas: subtotal(cons) };
  }, [filas, fecha, marca, canal]);

  const limpiar = () => {
    setFecha(filtroUltimosDias(7));
    setMarca("");
    setCanal("");
  };
  const hayFiltros = diasDelFiltro(fecha) !== 7 || marca !== "" || canal !== "";

  if (isPending) return <PorFechaEcomSkeleton />;
  if (isError && !data) {
    return (
      <ErrorCarga
        error={error}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudo cargar Ecom Por Fecha"
      />
    );
  }

  const sinDatos = !hayFiltros && filas.length === 0;

  return (
    <div className="flex flex-col gap-6">
      <PanelFiltros>
        <FiltroRango valor={fecha} onCambiar={setFecha} semanas={opciones.semanas} conFechaPuntual />
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(2,minmax(0,16rem))_auto]">
          <SelectFiltro
            etiqueta="Marca"
            valor={marca}
            onCambiar={setMarca}
            opciones={opciones.marcas}
            textoTodos="Todas"
          />
          <SelectFiltro
            etiqueta="Canal"
            valor={canal}
            onCambiar={setCanal}
            opciones={OPCIONES_CANAL_ECOM}
          />
          <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
        </div>
      </PanelFiltros>

      {isError && (
        <ErrorCarga error={error} onReintentar={() => void refetch()} reintentando={isFetching} />
      )}

      <TablaContenedor
        titulo="Avance por fecha y marca"
        descripcion={
          <>
            <span className={cn(NUM, "font-semibold text-foreground")}>
              {consolidadas.length.toLocaleString("es-AR")}
            </span>{" "}
            filas · eficiencias recalculadas sobre las sumas
          </>
        }
      >
        {consolidadas.length === 0 ? (
          sinDatos ? (
            <EstadoSinDatosEcom />
          ) : (
            <EstadoVacio onLimpiar={hayFiltros ? limpiar : undefined} />
          )
        ) : (
          <table className={TABLA_CLASS}>
            <thead>
              <tr>
                <Th>Fecha</Th>
                <Th>Marca</Th>
                <ThMetricas rotulos="fecha" />
              </tr>
            </thead>
            <tbody>
              <SubtotalFila columnasEtiqueta={2} sumas={sumas} />
              {consolidadas.map((f) => (
                <tr key={`${f.fecha ?? "SIN FECHA"}__${f.marcaId}`} className={FILA_CLASS}>
                  <th
                    scope="row"
                    className={cn(
                      "whitespace-nowrap px-3 py-2 text-left font-medium",
                      NUM,
                      f.fecha === null ? "text-amber-600 dark:text-amber-400" : "text-foreground"
                    )}
                  >
                    {fechaCorta(f.fecha)}
                  </th>
                  <td className="px-3 py-2">
                    <MarcaEtiqueta marca={info(f.marcaId)} />
                  </td>
                  <CeldasMetricas sumas={f} />
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TablaContenedor>
    </div>
  );
}
