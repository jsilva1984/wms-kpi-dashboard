"use client";

import { useMemo, useState } from "react";
import { usePorFecha } from "@/hooks/queries/useNoEcom";
import { filtrarPorRango } from "@/lib/noecom/filtrarPorRango";
import { consolidarPorFecha, subtotal } from "@/lib/noecom/porFecha";
import { semanasConDatosDe } from "@/lib/reglas/semanas";
import { cn } from "@/lib/utils";
import type { FilaPorFecha } from "@/schemas/noecom/noecom";
import {
  BotonLimpiar,
  PanelFiltros,
  SelectFiltro,
  type OpcionFiltro,
} from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import {
  diasDelFiltro,
  FiltroRango,
  filtroUltimosDias,
  type FiltroFecha,
} from "@/components/noecom/FiltroRango";
import { MarcaEtiqueta, useMarcasInfo } from "@/components/noecom/MarcaDot";
import { PorFechaNoEcomSkeleton } from "@/components/noecom/NoEcomSkeletons";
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

const OPCIONES_TIPO: readonly OpcionFiltro[] = [
  { valor: "REMA", etiqueta: "REMA" },
  { valor: "STD", etiqueta: "STD" },
];

const opcionesDe = (valores: Iterable<string>): OpcionFiltro[] =>
  valoresUnicos(valores).map((v) => ({ valor: v, etiqueta: v }));

/** Por Fecha No Ecom (spec §6.2): el servidor devuelve todo y se filtra en el navegador. */
export function PorFechaNoEcom() {
  const { data, isPending, isError, error, refetch, isFetching } = usePorFecha();
  const { info } = useMarcasInfo();

  const [fecha, setFecha] = useState<FiltroFecha>(() => filtroUltimosDias(7));
  const [marca, setMarca] = useState("");
  const [canal, setCanal] = useState("");
  const [grupo, setGrupo] = useState("");
  const [tipo, setTipo] = useState("");

  const filas = useMemo<FilaPorFecha[]>(() => data?.filas ?? [], [data]);

  const opciones = useMemo(() => {
    const marcas = valoresUnicos(filas.map((f) => f.marcaId))
      .map((id) => ({ valor: id, etiqueta: info(id).nombre }))
      .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es-AR"));
    return {
      marcas,
      canales: opcionesDe(filas.map((f) => f.canal)),
      grupos: opcionesDe(filas.map((f) => f.grupo)),
      semanas: semanasConDatosDe(fechasDe(filas)),
    };
  }, [filas, info]);

  const { consolidadas, sumas } = useMemo(() => {
    // 1) Fecha (semana → fecha puntual → rango). "SIN FECHA" solo con "Último mes".
    let porFecha = filtrarPorRango(filas, fecha);
    if (diasDelFiltro(fecha) === 30) {
      porFecha = [...porFecha.filter((f) => f.fecha !== null), ...filas.filter((f) => f.fecha === null)];
    }
    // 2) Demás filtros (canal y grupo solo filtran, no son columnas).
    const filtradas = porFecha.filter(
      (f) =>
        (marca === "" || f.marcaId === marca) &&
        (canal === "" || f.canal === canal) &&
        (grupo === "" || f.grupo === grupo) &&
        (tipo === "" || f.tipoPedido === tipo)
    );
    // 3) Consolidar por (fecha, marca): fecha desc, SIN FECHA al final; dentro de la fecha uni desc.
    const cons = consolidarPorFecha(filtradas);
    return { consolidadas: cons, sumas: subtotal(cons) };
  }, [filas, fecha, marca, canal, grupo, tipo]);

  const limpiar = () => {
    setFecha(filtroUltimosDias(7));
    setMarca("");
    setCanal("");
    setGrupo("");
    setTipo("");
  };
  const hayFiltros =
    diasDelFiltro(fecha) !== 7 || marca !== "" || canal !== "" || grupo !== "" || tipo !== "";

  if (isPending) return <PorFechaNoEcomSkeleton />;
  if (isError && !data) {
    return (
      <ErrorCarga
        error={error}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudo cargar Por Fecha"
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PanelFiltros>
        <FiltroRango valor={fecha} onCambiar={setFecha} semanas={opciones.semanas} conFechaPuntual />
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
          <SelectFiltro etiqueta="Marca" valor={marca} onCambiar={setMarca} opciones={opciones.marcas} textoTodos="Todas" />
          <SelectFiltro etiqueta="Canal" valor={canal} onCambiar={setCanal} opciones={opciones.canales} />
          <SelectFiltro
            etiqueta="Grupo de mercadería"
            valor={grupo}
            onCambiar={setGrupo}
            opciones={opciones.grupos}
          />
          <SelectFiltro etiqueta="Tipo de pedido" valor={tipo} onCambiar={setTipo} opciones={OPCIONES_TIPO} />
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
          <EstadoVacio onLimpiar={hayFiltros ? limpiar : undefined} />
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
