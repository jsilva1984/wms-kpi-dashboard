"use client";

import { Boxes, ClipboardCopy, Download, Hourglass, PackageCheck, PackageOpen, Timer } from "lucide-react";
import { useMemo, useState } from "react";
import { Aviso } from "@/components/admin/primitivas";
import { KpiCard } from "@/components/kpis/KpiCard";
import { usePorPedidosEcom } from "@/hooks/queries/useEcom";
import { aCsvPedidosEcom } from "@/lib/ecom/porPedidos";
import { filtrarPorRango } from "@/lib/noecom/filtrarPorRango";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { metricas } from "@/lib/reglas/noecom";
import { semanasConDatosDe } from "@/lib/reglas/semanas";
import { cn } from "@/lib/utils";
import type { FilaPorPedidoEcom } from "@/schemas/ecom/ecom";
import {
  BotonLimpiar,
  BusquedaFiltro,
  MostrarMas,
  PanelFiltros,
  SelectFiltro,
} from "@/components/noecom/controles";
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
import {
  entero,
  estadoEficiencia,
  fechasDe,
  normalizarBusqueda,
  NUM,
  pct,
  sumar,
  valoresUnicos,
} from "@/components/noecom/util";
import { CanalChip, EstadoSinDatosEcom, OPCIONES_CANAL_ECOM } from "@/components/ecom/comunes";
import { PorPedidosEcomSkeleton } from "@/components/ecom/EcomSkeletons";

const PASO = 200;

type AvisoCopia = { tono: "emerald" | "rose"; texto: string } | null;

/** Por Pedidos Ecom (spec §7.4): una fila por pedido contable, filtrado en el navegador. */
export function PorPedidosEcom() {
  const { data, isPending, isError, error, refetch, isFetching } = usePorPedidosEcom();
  const { info, nombres } = useMarcasInfo();

  const [fecha, setFecha] = useState<FiltroFecha>(() => filtroUltimosDias(7));
  const [busqueda, setBusqueda] = useState("");
  const [marca, setMarca] = useState("");
  const [canal, setCanal] = useState("");
  const [aviso, setAviso] = useState<AvisoCopia>(null);

  const filas = useMemo<FilaPorPedidoEcom[]>(() => data?.filas ?? [], [data]);

  const opciones = useMemo(() => {
    const marcas = valoresUnicos(filas.map((f) => f.marcaId))
      .map((id) => ({ valor: id, etiqueta: info(id).nombre }))
      .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es-AR"));
    return { marcas, semanas: semanasConDatosDe(fechasDe(filas)) };
  }, [filas, info]);

  const { pedidos, sumas } = useMemo(() => {
    const q = normalizarBusqueda(busqueda);
    const filtradas = filtrarPorRango(filas, fecha).filter(
      (f) =>
        (q === "" ||
          f.pedido.toLowerCase().includes(q) ||
          (f.nombrePedido?.toLowerCase().includes(q) ?? false)) &&
        (marca === "" || f.marcaId === marca) &&
        (canal === "" || f.canal === canal)
    );
    return { pedidos: filtradas, sumas: sumar(filtradas) };
  }, [filas, fecha, busqueda, marca, canal]);

  // Paginación en el cliente: vuelve a 200 cuando cambian los filtros.
  const firma = JSON.stringify([fecha, busqueda, marca, canal]);
  const [pagina, setPagina] = useState({ firma, n: PASO });
  const visibles = pagina.firma === firma ? pagina.n : PASO;

  const limpiar = () => {
    setFecha(filtroUltimosDias(7));
    setBusqueda("");
    setMarca("");
    setCanal("");
    setAviso(null);
  };
  const hayFiltros =
    diasDelFiltro(fecha) !== 7 || busqueda !== "" || marca !== "" || canal !== "";

  const exportarCsv = () => {
    const csv = aCsvPedidosEcom(pedidos, nombres);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `pedidos_ecom_${hoyArgentina()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const copiarPedidos = async () => {
    const lista = pedidos.map((p) => p.pedido);
    try {
      await navigator.clipboard.writeText(lista.join("\n"));
      setAviso({
        tono: "emerald",
        texto: `${lista.length.toLocaleString("es-AR")} ${lista.length === 1 ? "pedido copiado" : "pedidos copiados"} al portapapeles.`,
      });
    } catch {
      setAviso({
        tono: "rose",
        texto: "No se pudo copiar al portapapeles. Revisá los permisos del navegador.",
      });
    }
  };

  if (isPending) return <PorPedidosEcomSkeleton />;
  if (isError && !data) {
    return (
      <ErrorCarga
        error={error}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudo cargar Ecom Por Pedidos"
      />
    );
  }

  const m = metricas(sumas);
  const hay = sumas.uni > 0;
  const puedeExportar = data?.puedeExportar ?? false;
  const filasVisibles = pedidos.slice(0, visibles);
  const sinDatos = !hayFiltros && filas.length === 0;

  return (
    <div className="flex flex-col gap-6">
      <PanelFiltros>
        <FiltroRango valor={fecha} onCambiar={setFecha} semanas={opciones.semanas} />
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,18rem)_repeat(2,minmax(0,14rem))_auto]">
          <BusquedaFiltro
            etiqueta="N° de pedido"
            valor={busqueda}
            onCambiar={setBusqueda}
            placeholder="Buscar pedido…"
          />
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

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        <KpiCard
          title="Unidades"
          value={entero(sumas.uni)}
          icon={Boxes}
          detalle={`${pedidos.length.toLocaleString("es-AR")} pedidos`}
        />
        <KpiCard
          title="Pickeado"
          value={entero(sumas.pick)}
          icon={PackageCheck}
          status={estadoEficiencia(m.eficPick, hay)}
          detalle={hay ? pct(m.eficPick) : undefined}
        />
        <KpiCard
          title="Separado"
          value={entero(sumas.sep)}
          icon={PackageOpen}
          status={estadoEficiencia(m.eficSep, hay)}
          detalle={hay ? pct(m.eficSep) : undefined}
        />
        <KpiCard
          title="Pend. Pick"
          value={entero(m.pendPick)}
          icon={Hourglass}
          status={estadoEficiencia(m.eficPick, hay)}
        />
        <KpiCard
          title="Pend. Sep"
          value={entero(m.pendSep)}
          icon={Timer}
          status={estadoEficiencia(m.eficSep, hay)}
        />
      </div>

      {aviso && (
        <Aviso tono={aviso.tono} role="status" onCerrar={() => setAviso(null)}>
          {aviso.texto}
        </Aviso>
      )}

      <TablaContenedor
        titulo="Pedidos Ecom"
        descripcion={
          <>
            <span className={cn(NUM, "font-semibold text-foreground")}>
              {pedidos.length.toLocaleString("es-AR")}
            </span>{" "}
            pedidos contables · eficiencias recalculadas sobre las sumas
          </>
        }
        acciones={
          puedeExportar ? (
            <>
              <button
                type="button"
                onClick={exportarCsv}
                disabled={pedidos.length === 0}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-500 px-3.5 text-sm font-semibold text-white shadow-sm shadow-emerald-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 disabled:pointer-events-none disabled:opacity-50"
              >
                <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={() => void copiarPedidos()}
                disabled={pedidos.length === 0}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-violet-500/40 bg-violet-500/10 px-3.5 text-sm font-semibold text-violet-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/50 disabled:pointer-events-none disabled:opacity-50 dark:text-violet-300"
              >
                <ClipboardCopy className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                Copiar N° de pedido
              </button>
            </>
          ) : undefined
        }
      >
        {pedidos.length === 0 ? (
          sinDatos ? (
            <EstadoSinDatosEcom />
          ) : (
            <EstadoVacio onLimpiar={hayFiltros ? limpiar : undefined} />
          )
        ) : (
          <>
            <table className={cn(TABLA_CLASS, "min-w-[1100px]")}>
              <thead>
                <tr>
                  <Th>N° Pedido</Th>
                  <Th>Marca</Th>
                  <Th>Canal</Th>
                  <Th>Sector</Th>
                  <ThMetricas rotulos="pedidos" />
                </tr>
              </thead>
              <tbody>
                <SubtotalFila
                  columnasEtiqueta={4}
                  sumas={sumas}
                  detalle={`${pedidos.length.toLocaleString("es-AR")} pedidos`}
                />
                {filasVisibles.map((p) => (
                  <tr key={`${p.marcaId}|${p.pedido}`} className={FILA_CLASS}>
                    <th
                      scope="row"
                      className={cn(
                        "whitespace-nowrap px-3 py-2 text-left font-semibold text-blue-600 dark:text-blue-400",
                        NUM
                      )}
                      title={p.nombrePedido ?? undefined}
                    >
                      {p.pedido}
                    </th>
                    <td className="whitespace-nowrap px-3 py-2">
                      <MarcaEtiqueta marca={info(p.marcaId)} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <CanalChip canal={p.canal} />
                    </td>
                    <td
                      className={cn(
                        "max-w-48 truncate px-3 py-2",
                        p.sector === "SIN SECTOR"
                          ? "text-xs font-semibold text-amber-600 dark:text-amber-400"
                          : "text-foreground"
                      )}
                      title={p.sector}
                    >
                      {p.sector}
                    </td>
                    <CeldasMetricas sumas={p} />
                  </tr>
                ))}
              </tbody>
            </table>
            <MostrarMas
              visibles={filasVisibles.length}
              total={pedidos.length}
              paso={PASO}
              onMostrarMas={() => setPagina({ firma, n: visibles + PASO })}
            />
          </>
        )}
      </TablaContenedor>
    </div>
  );
}
