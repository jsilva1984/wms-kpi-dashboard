"use client";

import { Boxes, ClipboardCopy, Download, Hourglass, PackageCheck, PackageOpen, Timer } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Aviso, Dialogo } from "@/components/admin/primitivas";
import { KpiCard } from "@/components/kpis/KpiCard";
import { usePedidoGrupos, usePorPedidos } from "@/hooks/queries/useNoEcom";
import { filtrarPorRango } from "@/lib/noecom/filtrarPorRango";
import { aCsvPedidos, consolidarPorPedido, filtro100 } from "@/lib/noecom/porPedidos";
import { esGrupoContable, metricas } from "@/lib/reglas/noecom";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { semanasConDatosDe } from "@/lib/reglas/semanas";
import { cn } from "@/lib/utils";
import type { FilaPorPedido } from "@/schemas/noecom/noecom";
import {
  BotonLimpiar,
  BusquedaFiltro,
  MostrarMas,
  PanelFiltros,
  SelectFiltro,
  SelectorMultiple,
  type OpcionFiltro,
} from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { useMercaderia } from "@/components/noecom/MercaderiaContext";
import {
  diasDelFiltro,
  FiltroRango,
  filtroUltimosDias,
  type FiltroFecha,
} from "@/components/noecom/FiltroRango";
import { MarcaEtiqueta, useMarcasInfo, type MarcaInfo } from "@/components/noecom/MarcaDot";
import { PorPedidosNoEcomSkeleton } from "@/components/noecom/NoEcomSkeletons";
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
  claveGrupoCliente,
  entero,
  estadoEficiencia,
  etiquetaGrupoCliente,
  fechasDe,
  GRUPO_CLIENTE_NULO,
  normalizarBusqueda,
  NUM,
  pct,
  sumar,
  valoresUnicos,
} from "@/components/noecom/util";

const PASO = 200;

const OPCIONES_TIPO: readonly OpcionFiltro[] = [
  { valor: "REMA", etiqueta: "REMA" },
  { valor: "STD", etiqueta: "STD" },
];

const opcionesDe = (valores: Iterable<string>): OpcionFiltro[] =>
  valoresUnicos(valores).map((v) => ({ valor: v, etiqueta: v }));

type AvisoCopia = { tono: "emerald" | "rose"; texto: string } | null;

/** Por Pedidos No Ecom (spec §6.3): filtra a nivel (pedido, grupo), consolida por pedido y aplica el 100 %. */
export function PorPedidosNoEcom() {
  const { data, isPending, isError, error, refetch, isFetching } = usePorPedidos();
  const { info, nombres } = useMarcasInfo();
  const idSolo100 = useId();

  const [fecha, setFecha] = useState<FiltroFecha>(() => filtroUltimosDias(7));
  const [busqueda, setBusqueda] = useState("");
  const [marca, setMarca] = useState("");
  const [canal, setCanal] = useState("");
  const [grupo, setGrupo] = useState("");
  const [tipo, setTipo] = useState("");
  const [solo100, setSolo100] = useState(false);
  const [gruposClientes, setGruposClientes] = useState<string[]>([]);
  const [pedidoAbierto, setPedidoAbierto] = useState<string | null>(null);
  const [aviso, setAviso] = useState<AvisoCopia>(null);

  const filas = useMemo<FilaPorPedido[]>(() => data?.filas ?? [], [data]);

  const opciones = useMemo(() => {
    const marcas = valoresUnicos(filas.map((f) => f.marcaId))
      .map((id) => ({ valor: id, etiqueta: info(id).nombre }))
      .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es-AR"));
    const nombresGrupos = valoresUnicos(
      filas.flatMap((f) => (f.grupoCliente === null ? [] : [f.grupoCliente]))
    );
    const gruposCli: OpcionFiltro[] = nombresGrupos.map((g) => ({ valor: g, etiqueta: g }));
    if (filas.some((f) => f.grupoCliente === null)) {
      gruposCli.push({ valor: GRUPO_CLIENTE_NULO, etiqueta: etiquetaGrupoCliente(null) });
    }
    return {
      marcas,
      canales: opcionesDe(filas.map((f) => f.canal)),
      grupos: opcionesDe(filas.map((f) => f.grupo)),
      gruposClientes: gruposCli,
      semanas: semanasConDatosDe(fechasDe(filas)),
    };
  }, [filas, info]);

  const { pedidos, sumas } = useMemo(() => {
    const q = normalizarBusqueda(busqueda);
    const gruposSel = new Set(gruposClientes);
    // 1) Filtro a nivel (pedido, grupo de mercadería).
    const filtradas = filtrarPorRango(filas, fecha).filter(
      (f) =>
        (q === "" ||
          f.cliente.toLowerCase().includes(q) ||
          f.codigoTienda.toLowerCase().includes(q)) &&
        (marca === "" || f.marcaId === marca) &&
        (canal === "" || f.canal === canal) &&
        (grupo === "" || f.grupo === grupo) &&
        (tipo === "" || f.tipoPedido === tipo) &&
        (gruposSel.size === 0 || gruposSel.has(claveGrupoCliente(f.grupoCliente)))
    );
    // 2) Consolidar por pedido (si hay grupo elegido, solo esa porción) y 3) filtro 100 %.
    const consolidados = consolidarPorPedido(filtradas, grupo === "" ? undefined : grupo);
    const finales = solo100 ? filtro100(consolidados) : consolidados;
    return { pedidos: finales, sumas: sumar(finales) };
  }, [filas, fecha, busqueda, marca, canal, grupo, tipo, solo100, gruposClientes]);

  // Paginación en el cliente: vuelve a 200 cuando cambian los filtros.
  const firma = JSON.stringify([fecha, busqueda, marca, canal, grupo, tipo, solo100, gruposClientes]);
  const [pagina, setPagina] = useState({ firma, n: PASO });
  const visibles = pagina.firma === firma ? pagina.n : PASO;

  const limpiar = () => {
    setFecha(filtroUltimosDias(7));
    setBusqueda("");
    setMarca("");
    setCanal("");
    setGrupo("");
    setTipo("");
    setSolo100(false);
    setGruposClientes([]);
    setAviso(null);
  };
  const hayFiltros =
    diasDelFiltro(fecha) !== 7 ||
    busqueda !== "" ||
    marca !== "" ||
    canal !== "" ||
    grupo !== "" ||
    tipo !== "" ||
    solo100 ||
    gruposClientes.length > 0;

  const exportarCsv = () => {
    // `aCsvPedidos` ya incluye BOM UTF-8, separador ";" y decimales con coma (Excel es-AR).
    const csv = aCsvPedidos(pedidos, nombres);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `pedidos_${hoyArgentina()}.csv`;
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
      setAviso({ tono: "rose", texto: "No se pudo copiar al portapapeles. Revisá los permisos del navegador." });
    }
  };

  if (isPending) return <PorPedidosNoEcomSkeleton />;
  if (isError && !data) {
    return (
      <ErrorCarga
        error={error}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudo cargar Por Pedidos"
      />
    );
  }

  const m = metricas(sumas);
  const hay = sumas.uni > 0;
  const puedeExportar = data?.puedeExportar ?? false;
  const filasVisibles = pedidos.slice(0, visibles);

  return (
    <div className="flex flex-col gap-6">
      <PanelFiltros>
        <FiltroRango valor={fecha} onCambiar={setFecha} semanas={opciones.semanas} />
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <BusquedaFiltro
            etiqueta="Cliente o código de tienda"
            valor={busqueda}
            onCambiar={setBusqueda}
            placeholder="Buscar…"
          />
          <SelectFiltro etiqueta="Marca" valor={marca} onCambiar={setMarca} opciones={opciones.marcas} textoTodos="Todas" />
          <SelectFiltro etiqueta="Canal" valor={canal} onCambiar={setCanal} opciones={opciones.canales} />
          <SelectFiltro
            etiqueta="Grupo de mercadería"
            valor={grupo}
            onCambiar={setGrupo}
            opciones={opciones.grupos}
          />
          <SelectFiltro etiqueta="Tipo de pedido" valor={tipo} onCambiar={setTipo} opciones={OPCIONES_TIPO} />
          <SelectorMultiple
            etiqueta="Grupos de clientes"
            opciones={opciones.gruposClientes}
            seleccion={gruposClientes}
            onCambiar={setGruposClientes}
            textoTodos="Todos los grupos"
          />
          <label
            htmlFor={idSolo100}
            className={cn(
              "inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-semibold",
              solo100
                ? "border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-border text-foreground"
            )}
          >
            <input
              id={idSolo100}
              type="checkbox"
              checked={solo100}
              onChange={(e) => setSolo100(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
            Pick y Sep al 100 %
          </label>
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
        titulo="Pedidos"
        descripcion="Hacé click en un N° de pedido para ver el detalle por grupo de mercadería."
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
          <EstadoVacio onLimpiar={hayFiltros ? limpiar : undefined} />
        ) : (
          <>
            <table className={cn(TABLA_CLASS, "min-w-[1100px]")}>
              <thead>
                <tr>
                  <Th>Código Tienda</Th>
                  <Th>Cliente</Th>
                  <Th>Grupo de Clientes</Th>
                  <Th>N° Pedido</Th>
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
                    <td className={cn("whitespace-nowrap px-3 py-2 text-muted-foreground", NUM)}>
                      {p.codigoTienda}
                    </td>
                    <td className="max-w-64 truncate px-3 py-2 text-foreground" title={p.cliente}>
                      {p.cliente}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span
                        className={cn(
                          "inline-flex rounded-md px-2 py-0.5 text-xs font-semibold",
                          p.grupoCliente === null
                            ? "bg-muted text-muted-foreground"
                            : "bg-violet-500/10 text-violet-700 dark:text-violet-300"
                        )}
                      >
                        {etiquetaGrupoCliente(p.grupoCliente)}
                      </span>
                    </td>
                    <th scope="row" className="px-3 py-2 text-left font-normal">
                      <button
                        type="button"
                        onClick={() => setPedidoAbierto(p.pedido)}
                        aria-haspopup="dialog"
                        className={cn(
                          NUM,
                          "rounded-md px-1 font-semibold text-blue-600 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-blue-400"
                        )}
                      >
                        {p.pedido}
                      </button>
                    </th>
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

      <DetallePedido
        pedido={pedidoAbierto}
        onCerrar={() => setPedidoAbierto(null)}
        nombreMarca={info}
      />
    </div>
  );
}

/** Diálogo con todas las líneas del pedido por grupo de mercadería (sin exclusiones). */
function DetallePedido({
  pedido,
  onCerrar,
  nombreMarca,
}: {
  pedido: string | null;
  onCerrar: () => void;
  nombreMarca: (id: string) => MarcaInfo;
}) {
  const { data, isPending, isError, error, refetch, isFetching } = usePedidoGrupos(pedido);
  const { mercaderia } = useMercaderia();
  const nombrePedido = data?.lineas.find((l) => l.nombrePedido)?.nombrePedido ?? null;

  return (
    <Dialogo
      abierto={pedido !== null}
      onCerrar={onCerrar}
      titulo={`Pedido ${pedido ?? ""}`}
      descripcion={nombrePedido ?? "Detalle por grupo de mercadería"}
      ancho="3xl"
    >
      {isPending ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-8 animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : isError ? (
        <ErrorCarga
          error={error}
          onReintentar={() => void refetch()}
          reintentando={isFetching}
          titulo="No se pudo cargar el detalle del pedido"
        />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            Marca: <MarcaEtiqueta marca={nombreMarca(data.marcaId)} />
          </div>
          <div className="max-h-[60vh] overflow-auto rounded-lg border border-border/70">
            <table className="w-full min-w-[760px] border-collapse text-sm">
              <thead>
                <tr>
                  <Th>Grupo</Th>
                  <Th>Estado</Th>
                  <ThMetricas rotulos="pedidos" />
                </tr>
              </thead>
              <tbody>
                <SubtotalFila columnasEtiqueta={2} sumas={sumar(data.lineas)} etiqueta="Total" />
                {data.lineas.map((l, i) => (
                  <tr key={`${l.grupo}-${i}`} className={FILA_CLASS}>
                    <th scope="row" className="px-3 py-2 text-left font-medium text-foreground">
                      <span className="inline-flex flex-wrap items-center gap-1.5">
                        {l.grupo || "SIN GRUPO"}
                        {/* Marca las líneas que NO cuentan en la vista activa. */}
                        {mercaderia === "producto" && !esGrupoContable(l.grupo) && (
                          <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                            no contable
                          </span>
                        )}
                        {mercaderia === "insumos" && esGrupoContable(l.grupo) && (
                          <span className="rounded-md bg-blue-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                            producto
                          </span>
                        )}
                      </span>
                    </th>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">
                      {l.estadoPedido ?? "—"}
                    </td>
                    <CeldasMetricas sumas={l} conBarra={false} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Dialogo>
  );
}
