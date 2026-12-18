"use client";

import { ArrowRight, CalendarClock, CirclePause, ClipboardCopy, Download, Hourglass, ListTodo, PackageSearch } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Aviso } from "@/components/admin/primitivas";
import { KpiCard } from "@/components/kpis/KpiCard";
import { usePendientesNoEcom } from "@/hooks/queries/useNoEcom";
import { useSesion } from "@/hooks/queries/useSesion";
import { puede } from "@/lib/auth/permisos";
import { armarCsv, celdaTexto } from "@/lib/datos/csv";
import { cn } from "@/lib/utils";
import type { FilaPendienteNoEcom } from "@/schemas/noecom/noecom";
import {
  BotonLimpiar,
  BusquedaFiltro,
  MostrarMas,
  PanelFiltros,
  SelectFiltro,
  type OpcionFiltro,
} from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { useMercaderia } from "@/components/noecom/MercaderiaContext";
import { MarcaEtiqueta, useMarcasInfo } from "@/components/noecom/MarcaDot";
import { PendientesNoEcomSkeleton } from "@/components/noecom/NoEcomSkeletons";
import { FILA_CLASS, TABLA_CLASS, TablaContenedor, Th, TdNum } from "@/components/noecom/TablaMetricas";
import {
  claseDias,
  claveGrupoCliente,
  cumpleAntiguedad,
  entero,
  estadoDias,
  fechaCorta,
  GRUPO_CLIENTE_NULO,
  normalizarBusqueda,
  NUM,
  OPCIONES_ANTIGUEDAD,
  valoresUnicos,
} from "@/components/noecom/util";

const PASO = 200;

const OPCIONES_TIPO: readonly OpcionFiltro[] = [
  { valor: "REMA", etiqueta: "REMA" },
  { valor: "STD", etiqueta: "STD" },
];

const opcionesDe = (valores: Iterable<string>): OpcionFiltro[] =>
  valoresUnicos(valores).map((v) => ({ valor: v, etiqueta: v }));

const COLUMNAS_CSV = [
  "N° Pedido",
  "Nombre",
  "Grupo",
  "Código Tienda",
  "Cliente",
  "Grupo de Clientes",
  "Canal",
  "Tipo",
  "Marca",
  "Fecha",
  "Días",
  "Unidades",
  "Planificadas",
  "Pendientes",
] as const;

function aCsvPendientes(filas: readonly FilaPendienteNoEcom[], marcas: ReadonlyMap<string, string>): string {
  return armarCsv(
    COLUMNAS_CSV,
    filas.map((f) => [
      celdaTexto(f.pedido),
      celdaTexto(f.nombrePedido ?? ""),
      celdaTexto(f.grupo),
      celdaTexto(f.codigoTienda),
      celdaTexto(f.cliente),
      celdaTexto(f.grupoCliente ?? ""),
      celdaTexto(f.canal),
      celdaTexto(f.tipoPedido),
      celdaTexto(marcas.get(f.marcaId) ?? f.marcaId),
      celdaTexto(f.fecha ?? "SIN FECHA"),
      f.dias === null ? "" : String(f.dias),
      String(f.uni),
      String(f.plan),
      String(f.pend),
    ])
  );
}

type AvisoCopia = { tono: "emerald" | "rose"; texto: string } | null;

/** Pendientes de planificar No Ecom: líneas (pedido, grupo) en OD_PENDIENTE con unidades sin plan. */
export function PendientesNoEcom() {
  const { data, isPending, isError, error, refetch, isFetching } = usePendientesNoEcom();
  const { info, nombres } = useMarcasInfo();
  const { mercaderia } = useMercaderia();
  const { data: sesion } = useSesion();
  const puedePlanificar = !!sesion && puede(sesion, "noecom.planificar");

  const [busqueda, setBusqueda] = useState("");
  const [marca, setMarca] = useState("");
  const [tipo, setTipo] = useState("");
  const [canal, setCanal] = useState("");
  const [grupoCliente, setGrupoCliente] = useState("");
  const [grupo, setGrupo] = useState("");
  const [antiguedad, setAntiguedad] = useState("");
  const [aviso, setAviso] = useState<AvisoCopia>(null);

  const filas = useMemo<FilaPendienteNoEcom[]>(() => data?.filas ?? [], [data]);

  const opciones = useMemo(() => {
    const marcas = valoresUnicos(filas.map((f) => f.marcaId))
      .map((id) => ({ valor: id, etiqueta: info(id).nombre }))
      .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es-AR"));
    const gruposCli = opcionesDe(filas.flatMap((f) => (f.grupoCliente === null ? [] : [f.grupoCliente])));
    if (filas.some((f) => f.grupoCliente === null)) {
      gruposCli.push({ valor: GRUPO_CLIENTE_NULO, etiqueta: "—" });
    }
    return {
      marcas,
      canales: opcionesDe(filas.map((f) => f.canal)),
      grupos: opcionesDe(filas.map((f) => f.grupo)),
      gruposClientes: gruposCli,
    };
  }, [filas, info]);

  // Mantiene el orden del servidor (fecha más vieja primero, sin fecha al final).
  const { lineas, totales } = useMemo(() => {
    const q = normalizarBusqueda(busqueda);
    const filtradas = filas.filter(
      (f) =>
        (q === "" ||
          f.pedido.toLowerCase().includes(q) ||
          (f.nombrePedido?.toLowerCase().includes(q) ?? false) ||
          f.cliente.toLowerCase().includes(q) ||
          f.codigoTienda.toLowerCase().includes(q)) &&
        (marca === "" || f.marcaId === marca) &&
        (tipo === "" || f.tipoPedido === tipo) &&
        (canal === "" || f.canal === canal) &&
        (grupoCliente === "" || claveGrupoCliente(f.grupoCliente) === grupoCliente) &&
        (grupo === "" || f.grupo === grupo) &&
        cumpleAntiguedad(f.dias, antiguedad)
    );
    let uni = 0;
    let plan = 0;
    let pend = 0;
    let diasMax: number | null = null;
    const pedidos = new Set<string>();
    for (const f of filtradas) {
      uni += f.uni;
      plan += f.plan;
      pend += f.pend;
      pedidos.add(`${f.marcaId}|${f.pedido}`);
      if (f.dias !== null && (diasMax === null || f.dias > diasMax)) diasMax = f.dias;
    }
    return {
      lineas: filtradas,
      totales: { uni, plan, pend, diasMax, pedidos: pedidos.size },
    };
  }, [filas, busqueda, marca, tipo, canal, grupoCliente, grupo, antiguedad]);

  // Paginación en el cliente: vuelve a 200 cuando cambian los filtros.
  const firma = JSON.stringify([busqueda, marca, tipo, canal, grupoCliente, grupo, antiguedad]);
  const [pagina, setPagina] = useState({ firma, n: PASO });
  const visibles = pagina.firma === firma ? pagina.n : PASO;

  const limpiar = () => {
    setBusqueda("");
    setMarca("");
    setTipo("");
    setCanal("");
    setGrupoCliente("");
    setGrupo("");
    setAntiguedad("");
    setAviso(null);
  };
  const hayFiltros =
    busqueda !== "" ||
    marca !== "" ||
    tipo !== "" ||
    canal !== "" ||
    grupoCliente !== "" ||
    grupo !== "" ||
    antiguedad !== "";

  const exportarCsv = () => {
    const csv = aCsvPendientes(lineas, nombres);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `pendientes_noecom_${mercaderia}_${data?.hoy ?? ""}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const copiarPedidos = async () => {
    const lista = valoresUnicos(lineas.map((l) => l.pedido));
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

  if (isPending) return <PendientesNoEcomSkeleton />;
  if (isError && !data) {
    return (
      <ErrorCarga
        error={error}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudieron cargar los pendientes de planificar"
      />
    );
  }

  const puedeExportar = data?.puedeExportar ?? false;
  const filasVisibles = lineas.slice(0, visibles);
  const hayLineas = lineas.length > 0;
  const enRevision = data?.enRevision ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Líneas pendientes"
          value={entero(lineas.length)}
          icon={ListTodo}
          detalle="pedido + grupo"
        />
        <KpiCard
          title="Pedidos distintos"
          value={entero(totales.pedidos)}
          icon={PackageSearch}
          status="trend"
        />
        <KpiCard
          title="Unidades sin planificar"
          value={entero(totales.pend)}
          icon={Hourglass}
          status={totales.pend > 0 ? "warning" : "optimal"}
          detalle={`de ${entero(totales.uni)} uni`}
        />
        <KpiCard
          title="Antigüedad máxima"
          value={totales.diasMax === null ? "—" : entero(totales.diasMax)}
          unit={totales.diasMax === null ? undefined : totales.diasMax === 1 ? "día" : "días"}
          icon={CalendarClock}
          status={hayLineas ? estadoDias(totales.diasMax) : "neutral"}
          detalle={data ? `al ${fechaCorta(data.hoy)}` : undefined}
        />
      </div>

      <PanelFiltros>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <BusquedaFiltro
            etiqueta="Pedido, cliente o tienda"
            valor={busqueda}
            onCambiar={setBusqueda}
            placeholder="Buscar…"
          />
          {opciones.marcas.length > 1 && (
            <SelectFiltro
              etiqueta="Marca"
              valor={marca}
              onCambiar={setMarca}
              opciones={opciones.marcas}
              textoTodos="Todas"
            />
          )}
          <SelectFiltro etiqueta="Tipo de pedido" valor={tipo} onCambiar={setTipo} opciones={OPCIONES_TIPO} />
          <SelectFiltro etiqueta="Canal" valor={canal} onCambiar={setCanal} opciones={opciones.canales} />
          <SelectFiltro
            etiqueta="Grupo de clientes"
            valor={grupoCliente}
            onCambiar={setGrupoCliente}
            opciones={opciones.gruposClientes}
          />
          <SelectFiltro
            etiqueta="Grupo de mercadería"
            valor={grupo}
            onCambiar={setGrupo}
            opciones={opciones.grupos}
          />
          <SelectFiltro
            etiqueta="Antigüedad"
            valor={antiguedad}
            onCambiar={setAntiguedad}
            opciones={OPCIONES_ANTIGUEDAD}
          />
          <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
        </div>
      </PanelFiltros>

      {isError && (
        <ErrorCarga error={error} onReintentar={() => void refetch()} reintentando={isFetching} />
      )}

      {aviso && (
        <Aviso tono={aviso.tono} role="status" onCerrar={() => setAviso(null)}>
          {aviso.texto}
        </Aviso>
      )}

      {enRevision > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm font-medium text-amber-800 dark:text-amber-300"
        >
          <CirclePause aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>
            <span className={cn(NUM, "font-semibold")}>{entero(enRevision)}</span>{" "}
            {enRevision === 1 ? "pedido en revisión no se muestra" : "pedidos en revisión no se muestran"}
          </span>
          {puedePlanificar && (
            <Link
              href="/planificar/pedidos"
              className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-amber-800 underline-offset-2 transition-colors duration-150 ease-out hover:bg-amber-500/15 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:text-amber-300"
            >
              Ver en Planificar pedidos
              <ArrowRight aria-hidden className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Link>
          )}
        </div>
      )}

      <TablaContenedor
        titulo="Líneas sin planificar"
        acento="amber"
        descripcion={
          <>
            <span className={cn(NUM, "font-semibold text-foreground")}>
              {lineas.length.toLocaleString("es-AR")}
            </span>{" "}
            líneas · fecha más vieja primero
          </>
        }
        acciones={
          puedeExportar ? (
            <>
              <button
                type="button"
                onClick={exportarCsv}
                disabled={!hayLineas}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-500 px-3.5 text-sm font-semibold text-white shadow-sm shadow-emerald-500/30 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 disabled:pointer-events-none disabled:opacity-50"
              >
                <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                Exportar CSV
              </button>
              <button
                type="button"
                onClick={() => void copiarPedidos()}
                disabled={!hayLineas}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-violet-500/40 bg-violet-500/10 px-3.5 text-sm font-semibold text-violet-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/50 disabled:pointer-events-none disabled:opacity-50 dark:text-violet-300"
              >
                <ClipboardCopy className="h-4 w-4" strokeWidth={1.75} aria-hidden />
                Copiar N° de pedido
              </button>
            </>
          ) : undefined
        }
      >
        {!hayLineas ? (
          <EstadoVacio
            onLimpiar={hayFiltros ? limpiar : undefined}
            mensaje={hayFiltros ? undefined : "No hay líneas pendientes de planificar."}
          />
        ) : (
          <>
            <table className={cn(TABLA_CLASS, "min-w-[1250px]")}>
              <thead>
                <tr>
                  <Th>Pedido</Th>
                  <Th>Grupo</Th>
                  <Th>Tienda</Th>
                  <Th>Grupo de clientes</Th>
                  <Th>Canal</Th>
                  <Th>Tipo</Th>
                  <Th>Marca</Th>
                  <Th>Fecha</Th>
                  <Th numerico>Días</Th>
                  <Th numerico>Uni</Th>
                  <Th numerico>Plan</Th>
                  <Th numerico>Pend</Th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b-2 border-blue-500/30 bg-blue-500/[0.06] font-semibold">
                  <th scope="row" colSpan={9} className="px-3 py-2.5 text-left text-foreground">
                    <span className="inline-flex items-baseline gap-2">
                      <span className="text-xs font-bold tracking-wide text-blue-700 uppercase dark:text-blue-300">
                        Total
                      </span>
                      <span className={cn(NUM, "text-xs font-medium text-muted-foreground")}>
                        {`${lineas.length.toLocaleString("es-AR")} líneas · ${totales.pedidos.toLocaleString("es-AR")} pedidos`}
                      </span>
                    </span>
                  </th>
                  <TdNum valor={totales.uni} className="font-semibold" />
                  <TdNum valor={totales.plan} />
                  <TdNum valor={totales.pend} tono="pendiente" className="font-semibold" />
                </tr>
                {filasVisibles.map((f) => (
                  <tr key={`${f.marcaId}|${f.pedido}|${f.grupo}`} className={FILA_CLASS}>
                    <th
                      scope="row"
                      className={cn(
                        "whitespace-nowrap px-3 py-2 text-left font-semibold text-blue-600 dark:text-blue-400",
                        NUM
                      )}
                      title={f.nombrePedido ?? undefined}
                    >
                      {f.pedido}
                    </th>
                    <td className="max-w-48 truncate px-3 py-2 text-foreground" title={f.grupo}>
                      {f.grupo}
                    </td>
                    <td className="max-w-72 px-3 py-2" title={`${f.codigoTienda} · ${f.cliente}`}>
                      <span className="flex min-w-0 items-baseline gap-2">
                        <span className={cn(NUM, "shrink-0 text-muted-foreground")}>{f.codigoTienda}</span>
                        <span className="truncate text-foreground">{f.cliente}</span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {f.grupoCliente === null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <span className="inline-flex rounded-md bg-violet-500/10 px-2 py-0.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
                          {f.grupoCliente}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-foreground">{f.canal}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span
                        className={cn(
                          "inline-flex rounded-md px-2 py-0.5 text-xs font-semibold tracking-wide",
                          f.tipoPedido === "REMA"
                            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : "bg-blue-500/10 text-blue-700 dark:text-blue-300"
                        )}
                      >
                        {f.tipoPedido}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <MarcaEtiqueta marca={info(f.marcaId)} />
                    </td>
                    <td
                      className={cn(
                        "whitespace-nowrap px-3 py-2",
                        f.fecha === null
                          ? "text-xs font-semibold text-amber-600 dark:text-amber-400"
                          : cn(NUM, "text-foreground")
                      )}
                    >
                      {fechaCorta(f.fecha)}
                    </td>
                    <td className={cn("whitespace-nowrap px-3 py-2 text-right", NUM, claseDias(f.dias))}>
                      {f.dias === null ? "—" : entero(f.dias)}
                    </td>
                    <TdNum valor={f.uni} />
                    <TdNum valor={f.plan} />
                    <TdNum valor={f.pend} tono="pendiente" className="font-semibold" />
                  </tr>
                ))}
              </tbody>
            </table>
            <MostrarMas
              visibles={filasVisibles.length}
              total={lineas.length}
              paso={PASO}
              onMostrarMas={() => setPagina({ firma, n: visibles + PASO })}
            />
          </>
        )}
      </TablaContenedor>
    </div>
  );
}
