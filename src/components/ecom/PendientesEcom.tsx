"use client";

import {
  ClipboardCopy,
  ClipboardList,
  Download,
  PackageCheck,
  PackageOpen,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Aviso } from "@/components/admin/primitivas";
import { usePendientesEcom } from "@/hooks/queries/useEcom";
import { armarCsv, celdaTexto } from "@/lib/datos/csv";
import { cn } from "@/lib/utils";
import { ETAPAS_ECOM, type EtapaEcom, type FilaPendienteEcom } from "@/schemas/ecom/ecom";
import {
  BotonLimpiar,
  BusquedaFiltro,
  MostrarMas,
  PanelFiltros,
  SelectFiltro,
  type OpcionFiltro,
} from "@/components/noecom/controles";
import { ErrorCarga, EstadoVacio } from "@/components/noecom/Estados";
import { MarcaEtiqueta, useMarcasInfo } from "@/components/noecom/MarcaDot";
import { FILA_CLASS, TABLA_CLASS, TablaContenedor, Th, TdNum } from "@/components/noecom/TablaMetricas";
import {
  claseDias,
  cumpleAntiguedad,
  entero,
  fechaCorta,
  normalizarBusqueda,
  NUM,
  OPCIONES_ANTIGUEDAD,
  valoresUnicos,
} from "@/components/noecom/util";
import { CanalChip, EstadoSinDatosEcom, OPCIONES_CANAL_ECOM } from "@/components/ecom/comunes";
import { PendientesEcomSkeleton } from "@/components/ecom/EcomSkeletons";

const PASO = 200;

/** Estilo por etapa (clases literales para Tailwind v4): Planificar azul, Pickear ámbar, Separar violeta. */
const ETAPA: Record<
  EtapaEcom,
  {
    etiqueta: string;
    icono: LucideIcon;
    borde: string;
    iconoBg: string;
    badge: string;
    activa: string;
    anillo: string;
  }
> = {
  planificar: {
    etiqueta: "Planificar",
    icono: ClipboardList,
    borde: "border-t-blue-500",
    iconoBg: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
    badge: "bg-blue-500/10 text-blue-700 dark:text-blue-300",
    activa: "border-blue-500 bg-blue-500/[0.06]",
    anillo: "focus-visible:ring-blue-500/50",
  },
  pickear: {
    etiqueta: "Pickear",
    icono: PackageCheck,
    borde: "border-t-amber-500",
    iconoBg: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    activa: "border-amber-500 bg-amber-500/[0.06]",
    anillo: "focus-visible:ring-amber-500/50",
  },
  separar: {
    etiqueta: "Separar",
    icono: PackageOpen,
    borde: "border-t-violet-500",
    iconoBg: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    badge: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
    activa: "border-violet-500 bg-violet-500/[0.06]",
    anillo: "focus-visible:ring-violet-500/50",
  },
};

const OPCIONES_ETAPA: readonly OpcionFiltro[] = ETAPAS_ECOM.map((e) => ({
  valor: e,
  etiqueta: ETAPA[e].etiqueta,
}));

const OPCIONES_SAME_DAY: readonly OpcionFiltro[] = [
  { valor: "si", etiqueta: "Sí" },
  { valor: "no", etiqueta: "No" },
];

const opcionesDe = (valores: Iterable<string>): OpcionFiltro[] =>
  valoresUnicos(valores).map((v) => ({ valor: v, etiqueta: v }));

const esEtapa = (v: string): v is EtapaEcom => (ETAPAS_ECOM as readonly string[]).includes(v);

const COLUMNAS_CSV = [
  "N° Pedido",
  "Nombre",
  "Marca",
  "Canal",
  "Same Day",
  "Sector",
  "Piso",
  "Fecha",
  "Días",
  "Etapa",
  "Estado",
  "Unidades",
  "Planificadas",
  "Pickeadas",
  "Separadas",
] as const;

function aCsvPendientesEcom(filas: readonly FilaPendienteEcom[], marcas: ReadonlyMap<string, string>): string {
  return armarCsv(
    COLUMNAS_CSV,
    filas.map((f) => [
      celdaTexto(f.pedido),
      celdaTexto(f.nombrePedido ?? ""),
      celdaTexto(marcas.get(f.marcaId) ?? f.marcaId),
      celdaTexto(f.canal),
      f.sameDay ? "SI" : "NO",
      celdaTexto(f.sector),
      celdaTexto(f.piso),
      celdaTexto(f.fecha ?? "SIN FECHA"),
      f.dias === null ? "" : String(f.dias),
      celdaTexto(ETAPA[f.etapa].etiqueta),
      celdaTexto(f.estado),
      String(f.uni),
      String(f.plan),
      String(f.pick),
      String(f.sep),
    ])
  );
}

type Totales = { pedidos: number; uni: number; plan: number; pick: number; sep: number };

function totalizar(filas: readonly FilaPendienteEcom[]): Totales {
  const t: Totales = { pedidos: filas.length, uni: 0, plan: 0, pick: 0, sep: 0 };
  for (const f of filas) {
    t.uni += f.uni;
    t.plan += f.plan;
    t.pick += f.pick;
    t.sep += f.sep;
  }
  return t;
}

type AvisoCopia = { tono: "emerald" | "rose"; texto: string } | null;

/** Pendientes Ecom: pedidos no cancelados frenados en planificar / pickear / separar. */
export function PendientesEcom() {
  const { data, isPending, isError, error, refetch, isFetching } = usePendientesEcom();
  const { info, nombres } = useMarcasInfo();

  const [busqueda, setBusqueda] = useState("");
  const [etapa, setEtapa] = useState("");
  const [canal, setCanal] = useState("");
  const [marca, setMarca] = useState("");
  const [sameDay, setSameDay] = useState("");
  const [sector, setSector] = useState("");
  const [antiguedad, setAntiguedad] = useState("");
  const [aviso, setAviso] = useState<AvisoCopia>(null);

  const filas = useMemo<FilaPendienteEcom[]>(() => data?.filas ?? [], [data]);

  const opciones = useMemo(() => {
    const marcas = valoresUnicos(filas.map((f) => f.marcaId))
      .map((id) => ({ valor: id, etiqueta: info(id).nombre }))
      .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es-AR"));
    return { marcas, sectores: opcionesDe(filas.map((f) => f.sector)) };
  }, [filas, info]);

  // Primero todos los filtros salvo la etapa (alimentan las tarjetas), después la etapa (la tabla).
  const { porEtapa, pedidos, totales } = useMemo(() => {
    const q = normalizarBusqueda(busqueda);
    const base = filas.filter(
      (f) =>
        (q === "" ||
          f.pedido.toLowerCase().includes(q) ||
          (f.nombrePedido?.toLowerCase().includes(q) ?? false)) &&
        (canal === "" || f.canal === canal) &&
        (marca === "" || f.marcaId === marca) &&
        (sameDay === "" || f.sameDay === (sameDay === "si")) &&
        (sector === "" || f.sector === sector) &&
        cumpleAntiguedad(f.dias, antiguedad)
    );
    const porEtapa = Object.fromEntries(
      ETAPAS_ECOM.map((e) => [e, totalizar(base.filter((f) => f.etapa === e))])
    ) as Record<EtapaEcom, Totales>;
    const finales = etapa === "" ? base : base.filter((f) => f.etapa === etapa);
    return { porEtapa, pedidos: finales, totales: totalizar(finales) };
  }, [filas, busqueda, etapa, canal, marca, sameDay, sector, antiguedad]);

  // Paginación en el cliente: vuelve a 200 cuando cambian los filtros.
  const firma = JSON.stringify([busqueda, etapa, canal, marca, sameDay, sector, antiguedad]);
  const [pagina, setPagina] = useState({ firma, n: PASO });
  const visibles = pagina.firma === firma ? pagina.n : PASO;

  const limpiar = () => {
    setBusqueda("");
    setEtapa("");
    setCanal("");
    setMarca("");
    setSameDay("");
    setSector("");
    setAntiguedad("");
    setAviso(null);
  };
  const hayFiltros =
    busqueda !== "" ||
    etapa !== "" ||
    canal !== "" ||
    marca !== "" ||
    sameDay !== "" ||
    sector !== "" ||
    antiguedad !== "";

  const exportarCsv = () => {
    const csv = aCsvPendientesEcom(pedidos, nombres);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `pendientes_ecom_${data?.hoy ?? ""}.csv`;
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

  if (isPending) return <PendientesEcomSkeleton />;
  if (isError && !data) {
    return (
      <ErrorCarga
        error={error}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudieron cargar los pendientes Ecom"
      />
    );
  }

  const puedeExportar = data?.puedeExportar ?? false;
  const filasVisibles = pedidos.slice(0, visibles);
  const sinDatos = !hayFiltros && filas.length === 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3" role="group" aria-label="Pendientes por etapa">
        {ETAPAS_ECOM.map((e) => (
          <TarjetaEtapa
            key={e}
            etapa={e}
            totales={porEtapa[e]}
            activa={etapa === e}
            atenuada={etapa !== "" && etapa !== e}
            onClick={() => setEtapa((actual) => (actual === e ? "" : e))}
          />
        ))}
      </div>

      <PanelFiltros>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <BusquedaFiltro
            etiqueta="Pedido o nombre"
            valor={busqueda}
            onCambiar={setBusqueda}
            placeholder="Buscar pedido…"
          />
          <SelectFiltro
            etiqueta="Etapa"
            valor={etapa}
            onCambiar={(v) => setEtapa(esEtapa(v) ? v : "")}
            opciones={OPCIONES_ETAPA}
            textoTodos="Todas"
          />
          <SelectFiltro etiqueta="Canal" valor={canal} onCambiar={setCanal} opciones={OPCIONES_CANAL_ECOM} />
          {opciones.marcas.length > 1 && (
            <SelectFiltro
              etiqueta="Marca"
              valor={marca}
              onCambiar={setMarca}
              opciones={opciones.marcas}
              textoTodos="Todas"
            />
          )}
          <SelectFiltro etiqueta="Same day" valor={sameDay} onCambiar={setSameDay} opciones={OPCIONES_SAME_DAY} />
          <SelectFiltro etiqueta="Sector" valor={sector} onCambiar={setSector} opciones={opciones.sectores} />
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

      <TablaContenedor
        titulo={esEtapa(etapa) ? `Pedidos por ${ETAPA[etapa].etiqueta.toLowerCase()}` : "Pedidos pendientes"}
        acento="violet"
        descripcion={
          <>
            <span className={cn(NUM, "font-semibold text-foreground")}>
              {pedidos.length.toLocaleString("es-AR")}
            </span>{" "}
            pedidos · fecha más vieja primero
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
            <table className={cn(TABLA_CLASS, "min-w-[1300px]")}>
              <thead>
                <tr>
                  <Th>Pedido</Th>
                  <Th>Marca</Th>
                  <Th>Canal</Th>
                  <Th>SD</Th>
                  <Th>Sector</Th>
                  <Th>Piso</Th>
                  <Th>Fecha</Th>
                  <Th numerico>Días</Th>
                  <Th>Etapa</Th>
                  <Th>Estado</Th>
                  <Th numerico>Uni</Th>
                  <Th numerico>Plan</Th>
                  <Th numerico>Pick</Th>
                  <Th numerico>Sep</Th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b-2 border-blue-500/30 bg-blue-500/[0.06] font-semibold">
                  <th scope="row" colSpan={10} className="px-3 py-2.5 text-left text-foreground">
                    <span className="inline-flex items-baseline gap-2">
                      <span className="text-xs font-bold tracking-wide text-blue-700 uppercase dark:text-blue-300">
                        Total
                      </span>
                      <span className={cn(NUM, "text-xs font-medium text-muted-foreground")}>
                        {`${totales.pedidos.toLocaleString("es-AR")} pedidos`}
                      </span>
                    </span>
                  </th>
                  <TdNum valor={totales.uni} className="font-semibold" />
                  <TdNum valor={totales.plan} />
                  <TdNum valor={totales.pick} />
                  <TdNum valor={totales.sep} />
                </tr>
                {filasVisibles.map((p) => {
                  const est = ETAPA[p.etapa];
                  return (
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
                      <td className="whitespace-nowrap px-3 py-2">
                        {p.sameDay ? (
                          <span className="inline-flex rounded-md bg-rose-500/15 px-2 py-0.5 text-xs font-bold tracking-wide text-rose-700 dark:text-rose-300">
                            SD
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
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
                      <td className={cn("whitespace-nowrap px-3 py-2 text-muted-foreground", NUM)}>{p.piso}</td>
                      <td
                        className={cn(
                          "whitespace-nowrap px-3 py-2",
                          p.fecha === null
                            ? "text-xs font-semibold text-amber-600 dark:text-amber-400"
                            : cn(NUM, "text-foreground")
                        )}
                      >
                        {fechaCorta(p.fecha)}
                      </td>
                      <td className={cn("whitespace-nowrap px-3 py-2 text-right", NUM, claseDias(p.dias))}>
                        {p.dias === null ? "—" : entero(p.dias)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span
                          className={cn(
                            "inline-flex rounded-md px-2 py-0.5 text-xs font-semibold tracking-wide",
                            est.badge
                          )}
                        >
                          {est.etiqueta}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">{p.estado}</td>
                      <TdNum valor={p.uni} className="font-semibold" />
                      <TdNum valor={p.plan} />
                      <TdNum valor={p.pick} />
                      <TdNum valor={p.sep} />
                    </tr>
                  );
                })}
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

/** Tarjeta clickeable de una etapa (mismo look que `KpiCard`); clic = filtrar / quitar filtro. */
function TarjetaEtapa({
  etapa,
  totales,
  activa,
  atenuada,
  onClick,
}: {
  etapa: EtapaEcom;
  totales: Totales;
  activa: boolean;
  atenuada: boolean;
  onClick: () => void;
}) {
  const est = ETAPA[etapa];
  const Icono = est.icono;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activa}
      title={activa ? "Quitar filtro de etapa" : `Filtrar por ${est.etiqueta.toLowerCase()}`}
      className={cn(
        "relative overflow-hidden rounded-xl border border-border/70 border-t-2 bg-card p-5 text-left shadow-xs transition-[transform,opacity] duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2",
        est.borde,
        est.anillo,
        activa && est.activa,
        atenuada && "opacity-60"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-muted-foreground">{est.etiqueta}</span>
        <div className={cn("rounded-lg p-2", est.iconoBg)}>
          <Icono className="h-4 w-4" strokeWidth={1.75} aria-hidden />
        </div>
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className={cn(NUM, "text-3xl font-bold text-foreground")}>{entero(totales.pedidos)}</span>
        <span className="text-sm font-medium text-muted-foreground">
          {totales.pedidos === 1 ? "pedido" : "pedidos"}
        </span>
      </div>
      <div className="mt-4">
        <span className={cn(NUM, "text-xs font-medium text-muted-foreground")}>
          {`${entero(totales.uni)} uni`}
        </span>
      </div>
    </button>
  );
}
