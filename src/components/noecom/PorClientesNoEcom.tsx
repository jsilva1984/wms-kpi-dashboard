"use client";

import {
  Boxes,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Hourglass,
  PackageCheck,
  PackageOpen,
  Split,
  Store,
  Timer,
} from "lucide-react";
import { useMemo, useState } from "react";
import { KpiCard } from "@/components/kpis/KpiCard";
import { usePorClientes } from "@/hooks/queries/useNoEcom";
import { filtrarPorRango } from "@/lib/noecom/filtrarPorRango";
import {
  agruparPorCliente,
  type AvanceTienda,
  type GrupoNodo,
  type PedidoNodo,
  type TiendaNodo,
} from "@/lib/noecom/porCliente";
import { metricas } from "@/lib/reglas/noecom";
import { semanasConDatosDe } from "@/lib/reglas/semanas";
import { cn } from "@/lib/utils";
import type { FilaPorCliente, Sumas } from "@/schemas/noecom/noecom";
import {
  BotonLimpiar,
  BusquedaFiltro,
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
import { useMarcasInfo } from "@/components/noecom/MarcaDot";
import { PorClientesNoEcomSkeleton } from "@/components/noecom/NoEcomSkeletons";
import {
  CeldasMetricas,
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
  fechaCorta,
  fechasDe,
  GRUPO_CLIENTE_NULO,
  normalizarBusqueda,
  NUM,
  pct,
  sumar,
  valoresUnicos,
} from "@/components/noecom/util";

type Avance = AvanceTienda;

const OPCIONES_AVANCE: readonly OpcionFiltro[] = [
  { valor: "todas", etiqueta: "Todas las tiendas" },
  { valor: "pendientes", etiqueta: "Con pendientes" },
  { valor: "completas", etiqueta: "Completas" },
];

const OPCIONES_TIPO: readonly OpcionFiltro[] = [
  { valor: "REMA", etiqueta: "REMA" },
  { valor: "STD", etiqueta: "STD" },
];

const aAvance = (v: string): Avance => (v === "pendientes" || v === "completas" ? v : "todas");

const opcionesDe = (valores: Iterable<string>): OpcionFiltro[] =>
  valoresUnicos(valores).map((v) => ({ valor: v, etiqueta: v }));

const etiquetaGrupo = (g: string | null): string => g ?? "Sin grupo";

/** Sangría por nivel del árbol. */
const SANGRIA = ["pl-3", "pl-9", "pl-[3.75rem]", "pl-[5.25rem]"] as const;

/** Por Clientes No Ecom (spec §6.4): árbol grupo de clientes → tienda → pedido → grupo de mercadería. */
export function PorClientesNoEcom() {
  const { data, isPending, isError, error, refetch, isFetching } = usePorClientes();
  const { info } = useMarcasInfo();

  const [fecha, setFecha] = useState<FiltroFecha>(() => filtroUltimosDias(7));
  const [busqueda, setBusqueda] = useState("");
  const [grupoCliente, setGrupoCliente] = useState("");
  const [marca, setMarca] = useState("");
  const [canal, setCanal] = useState("");
  const [grupo, setGrupo] = useState("");
  const [tipo, setTipo] = useState("");
  const [avance, setAvance] = useState<Avance>("todas");
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(() => new Set());

  const filas = useMemo<FilaPorCliente[]>(() => data?.filas ?? [], [data]);

  const opciones = useMemo(() => {
    const marcas = valoresUnicos(filas.map((f) => f.marcaId))
      .map((id) => ({ valor: id, etiqueta: info(id).nombre }))
      .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es-AR"));
    const gruposCli = opcionesDe(
      filas.flatMap((f) => (f.grupoCliente === null ? [] : [f.grupoCliente]))
    );
    if (filas.some((f) => f.grupoCliente === null)) {
      gruposCli.push({ valor: GRUPO_CLIENTE_NULO, etiqueta: etiquetaGrupo(null) });
    }
    return {
      marcas,
      gruposClientes: gruposCli,
      canales: opcionesDe(filas.map((f) => f.canal)),
      grupos: opcionesDe(filas.map((f) => f.grupo)),
      semanas: semanasConDatosDe(fechasDe(filas)),
    };
  }, [filas, info]);

  const { arbol, totales, tiendas, pedidos } = useMemo(() => {
    const q = normalizarBusqueda(busqueda);
    const filtradas = filtrarPorRango(filas, fecha).filter(
      (f) =>
        (q === "" ||
          f.tienda.toLowerCase().includes(q) ||
          f.cliente.toLowerCase().includes(q) ||
          f.pedido.toLowerCase().includes(q)) &&
        (grupoCliente === "" || claveGrupoCliente(f.grupoCliente) === grupoCliente) &&
        (marca === "" || f.marcaId === marca) &&
        (canal === "" || f.canal === canal) &&
        (grupo === "" || f.grupo === grupo) &&
        (tipo === "" || f.tipoPedido === tipo)
    );
    const arbolCalc = agruparPorCliente(filtradas, avance);
    const setTiendas = new Set<string>();
    const setPedidos = new Set<string>();
    for (const g of arbolCalc) {
      for (const t of g.tiendas) {
        setTiendas.add(t.tienda);
        for (const p of t.pedidos) setPedidos.add(`${p.marcaId}|${p.pedido}`);
      }
    }
    return {
      arbol: arbolCalc,
      totales: sumar(arbolCalc),
      tiendas: setTiendas.size,
      pedidos: setPedidos.size,
    };
  }, [filas, fecha, busqueda, grupoCliente, marca, canal, grupo, tipo, avance]);

  const alternar = (clave: string) =>
    setAbiertos((prev) => {
      const s = new Set(prev);
      if (s.has(clave)) s.delete(clave);
      else s.add(clave);
      return s;
    });

  const limpiar = () => {
    setFecha(filtroUltimosDias(7));
    setBusqueda("");
    setGrupoCliente("");
    setMarca("");
    setCanal("");
    setGrupo("");
    setTipo("");
    setAvance("todas");
  };
  const hayFiltros =
    diasDelFiltro(fecha) !== 7 ||
    busqueda !== "" ||
    grupoCliente !== "" ||
    marca !== "" ||
    canal !== "" ||
    grupo !== "" ||
    tipo !== "" ||
    avance !== "todas";

  if (isPending) return <PorClientesNoEcomSkeleton />;
  if (isError && !data) {
    return (
      <ErrorCarga
        error={error}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudo cargar Por Clientes"
      />
    );
  }

  const m = metricas(totales);
  const hay = totales.uni > 0;

  return (
    <div className="flex flex-col gap-6">
      <PanelFiltros>
        <FiltroRango valor={fecha} onCambiar={setFecha} semanas={opciones.semanas} />
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <BusquedaFiltro
            etiqueta="Tienda, cliente o N° pedido"
            valor={busqueda}
            onCambiar={setBusqueda}
            placeholder="Buscar…"
          />
          <SelectFiltro
            etiqueta="Grupo de clientes"
            valor={grupoCliente}
            onCambiar={setGrupoCliente}
            opciones={opciones.gruposClientes}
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
          <SelectFiltro
            etiqueta="Avance"
            valor={avance}
            onCambiar={(v) => setAvance(aAvance(v))}
            opciones={OPCIONES_AVANCE}
            conTodos={false}
          />
          <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
        </div>
      </PanelFiltros>

      {isError && (
        <ErrorCarga error={error} onReintentar={() => void refetch()} reintentando={isFetching} />
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          title="Tiendas"
          value={entero(tiendas)}
          icon={Store}
          detalle={`${pedidos.toLocaleString("es-AR")} pedidos`}
        />
        <KpiCard title="Unidades" value={entero(totales.uni)} icon={Boxes} />
        <KpiCard
          title="Pickeado"
          value={hay ? pct(m.eficPick) : "—"}
          icon={PackageCheck}
          status={estadoEficiencia(m.eficPick, hay)}
          detalle={`${entero(totales.pick)} u.`}
        />
        <KpiCard
          title="Separado"
          value={hay ? pct(m.eficSep) : "—"}
          icon={PackageOpen}
          status={estadoEficiencia(m.eficSep, hay)}
          detalle={`${entero(totales.sep)} u.`}
        />
        <KpiCard
          title="Pend. Pick"
          value={entero(m.pendPick)}
          icon={Hourglass}
          status={estadoEficiencia(m.eficPick, hay)}
        />
        <KpiCard
          title="Pend. Sep."
          value={entero(m.pendSep)}
          icon={Timer}
          status={estadoEficiencia(m.eficSep, hay)}
        />
      </div>

      <TablaContenedor
        titulo="Grupos de clientes"
        descripcion="Cada tienda del pedido cae en su propio grupo con sus unidades. Expandí grupo → tienda → pedido."
        acento="violet"
        acciones={
          <>
            <button
              type="button"
              onClick={() =>
                setAbiertos(new Set(arbol.map((g) => `g|${claveGrupoCliente(g.grupoCliente)}`)))
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 text-sm font-semibold text-blue-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 dark:text-blue-300"
            >
              <ChevronsUpDown className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              Expandir grupos
            </button>
            <button
              type="button"
              onClick={() => setAbiertos(new Set())}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-semibold text-foreground transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronsDownUp className="h-4 w-4" strokeWidth={1.75} aria-hidden />
              Contraer todo
            </button>
          </>
        }
      >
        {arbol.length === 0 ? (
          <EstadoVacio onLimpiar={hayFiltros ? limpiar : undefined} />
        ) : (
          <table className={TABLA_CLASS}>
            <thead>
              <tr>
                <Th className="w-[40%]">Grupo / Tienda / Pedido / Grupo de mercadería</Th>
                <ThMetricas rotulos="pedidos" conPickSep={false} />
              </tr>
            </thead>
            <tbody>
              <SubtotalFila
                columnasEtiqueta={1}
                sumas={totales}
                conPickSep={false}
                detalle={`${tiendas.toLocaleString("es-AR")} tiendas · ${pedidos.toLocaleString("es-AR")} pedidos`}
              />
              {arbol.map((g) => (
                <FilasGrupo key={claveGrupoCliente(g.grupoCliente)} nodo={g} abiertos={abiertos} alternar={alternar} />
              ))}
            </tbody>
          </table>
        )}
      </TablaContenedor>
    </div>
  );
}

/* ---------------- Filas del árbol ---------------- */

function BotonNodo({
  abierto,
  onClick,
  children,
  nivel,
}: {
  abierto: boolean;
  onClick: () => void;
  children: React.ReactNode;
  nivel: number;
}) {
  return (
    <button
      type="button"
      aria-expanded={abierto}
      onClick={onClick}
      className="inline-flex min-w-0 items-center gap-1.5 rounded-md py-0.5 pr-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
    >
      <ChevronRight
        aria-hidden
        strokeWidth={1.75}
        className={cn(
          "h-4 w-4 shrink-0 transition-transform duration-150 ease-out",
          nivel === 0 ? "text-violet-500" : nivel === 1 ? "text-blue-500" : "text-emerald-500",
          abierto && "rotate-90"
        )}
      />
      {children}
    </button>
  );
}

function FilaNodo({
  nivel,
  sumas,
  className,
  children,
}: {
  nivel: 0 | 1 | 2 | 3;
  sumas: Sumas;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <tr className={cn("border-b border-border/60", className)}>
      <th scope="row" className={cn("py-2 pr-3 text-left font-normal", SANGRIA[nivel])}>
        {children}
      </th>
      <CeldasMetricas sumas={sumas} conPickSep={false} conBarra={nivel < 2} />
    </tr>
  );
}

function FilasGrupo({
  nodo,
  abiertos,
  alternar,
}: {
  nodo: GrupoNodo;
  abiertos: ReadonlySet<string>;
  alternar: (clave: string) => void;
}) {
  const claveG = `g|${claveGrupoCliente(nodo.grupoCliente)}`;
  const abierto = abiertos.has(claveG);
  return (
    <>
      <FilaNodo nivel={0} sumas={nodo} className="bg-violet-500/[0.05] hover:bg-violet-500/[0.08]">
        <BotonNodo abierto={abierto} onClick={() => alternar(claveG)} nivel={0}>
          <span
            className={cn(
              "font-semibold",
              nodo.grupoCliente === null ? "text-muted-foreground" : "text-foreground"
            )}
          >
            {etiquetaGrupo(nodo.grupoCliente)}
          </span>
          <span className={cn(NUM, "ml-1 text-xs text-muted-foreground")}>
            {nodo.tiendas.length.toLocaleString("es-AR")} tiendas · {nodo.pedidos.toLocaleString("es-AR")} pedidos
          </span>
        </BotonNodo>
      </FilaNodo>
      {abierto &&
        nodo.tiendas.map((t) => (
          <FilasTienda key={t.tienda} nodo={t} claveG={claveG} abiertos={abiertos} alternar={alternar} />
        ))}
    </>
  );
}

function FilasTienda({
  nodo,
  claveG,
  abiertos,
  alternar,
}: {
  nodo: TiendaNodo;
  claveG: string;
  abiertos: ReadonlySet<string>;
  alternar: (clave: string) => void;
}) {
  const claveT = `${claveG}|t|${nodo.tienda}`;
  const abierto = abiertos.has(claveT);
  return (
    <>
      <FilaNodo nivel={1} sumas={nodo} className="hover:bg-blue-500/[0.04]">
        <BotonNodo abierto={abierto} onClick={() => alternar(claveT)} nivel={1}>
          <span className={cn(NUM, "text-xs font-semibold text-blue-600 dark:text-blue-400")}>
            {nodo.tienda}
          </span>
          <span className="truncate text-foreground">{nodo.cliente}</span>
        </BotonNodo>
      </FilaNodo>
      {abierto &&
        nodo.pedidos.map((p) => (
          <FilasPedido key={`${p.marcaId}|${p.pedido}`} nodo={p} claveT={claveT} abiertos={abiertos} alternar={alternar} />
        ))}
    </>
  );
}

function FilasPedido({
  nodo,
  claveT,
  abiertos,
  alternar,
}: {
  nodo: PedidoNodo;
  claveT: string;
  abiertos: ReadonlySet<string>;
  alternar: (clave: string) => void;
}) {
  const claveP = `${claveT}|p|${nodo.marcaId}|${nodo.pedido}`;
  const abierto = abiertos.has(claveP);
  const repartido = nodo.tiendasPedido > 1;
  return (
    <>
      <FilaNodo nivel={2} sumas={nodo} className="hover:bg-emerald-500/[0.04]">
        <BotonNodo abierto={abierto} onClick={() => alternar(claveP)} nivel={2}>
          <span className={cn(NUM, "font-semibold text-foreground")}>{nodo.pedido}</span>
          {nodo.nombrePedido && (
            <span className="truncate text-xs text-muted-foreground">{nodo.nombrePedido}</span>
          )}
          <span className={cn(NUM, "text-xs text-muted-foreground")}>{fechaCorta(nodo.fecha)}</span>
          {repartido && (
            <span
              title={`Pedido repartido entre ${nodo.tiendasPedido} tiendas`}
              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300"
            >
              <Split className="h-3 w-3" strokeWidth={1.75} aria-hidden />
              repartido
            </span>
          )}
        </BotonNodo>
      </FilaNodo>
      {abierto &&
        nodo.grupos.map((gm) => (
          <FilaNodo key={gm.grupo} nivel={3} sumas={gm} className="bg-muted/20">
            <span className="inline-flex items-center gap-2 border-l-2 border-emerald-500/60 pl-2 text-sm text-foreground">
              {gm.grupo}
            </span>
          </FilaNodo>
        ))}
    </>
  );
}
