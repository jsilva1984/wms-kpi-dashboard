"use client";

import { useDeferredValue, useMemo, useState } from "react";
import {
  Boxes,
  ChevronRight,
  Clock,
  Database,
  FileDown,
  FilterX,
  Loader2,
  Package,
  PackageX,
  Users,
  type LucideIcon,
} from "lucide-react";
import { BOTON_SECUNDARIO } from "@/components/admin/primitivas";
import { BarraArmarPlan } from "@/components/despacho/ArmarPlanPredespacho";
import { PendientesDespachoSkeleton } from "@/components/despacho/DespachoSkeletons";
import { KpiCard } from "@/components/kpis/KpiCard";
import {
  BotonLimpiar,
  BusquedaFiltro,
  PanelFiltros,
  SelectFiltro,
  SelectorMultiple,
  type OpcionFiltro,
} from "@/components/noecom/controles";
import { ErrorCarga } from "@/components/noecom/Estados";
import { FILA_CLASS, TABLA_CLASS, TablaContenedor, Th } from "@/components/noecom/TablaMetricas";
import { usePendientesDespacho } from "@/hooks/queries/useDespacho";
import { useSesion } from "@/hooks/queries/useSesion";
import { puede } from "@/lib/auth/permisos";
import { fmtEntero, fmtFechaHora, LOCALE } from "@/lib/format";
import { descargarXlsx, escribirXlsx, type Celda, type Hoja } from "@/lib/productividad/escribirXlsx";
import { hoyArgentina } from "@/lib/reglas/ecom";
import { cn } from "@/lib/utils";
import type {
  CajaPendiente,
  OrigenDespacho,
  PendientesDespachoResponse,
} from "@/schemas/despacho/despacho";

const NUM = "font-mono tabular-nums tracking-tight";
const UNIDADES_CLASS = "text-blue-600 dark:text-blue-400";

/** Sentinela del filtro Grupo para "clientes sin grupos" (no choca con un nombre real). */
const SIN_GRUPO = "\u0000sin-grupo";

const entero = (n: number): string => fmtEntero.format(n);

/** Minúsculas y sin acentos, para buscar sin distinguir mayúsculas ni tildes. */
function normalizar(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

const comparar = (a: string, b: string): number => a.localeCompare(b, LOCALE);
const compararNumero = (a: string, b: string): number =>
  a.localeCompare(b, LOCALE, { numeric: true });

function opcionesDe(valores: Iterable<string>): OpcionFiltro[] {
  return [...new Set(valores)].sort(comparar).map((v) => ({ valor: v, etiqueta: v }));
}

/* ---------------- Agregado por cliente ---------------- */

type ClienteAgrupado = {
  codigoCliente: string;
  cliente: string;
  canal: string;
  grupos: readonly string[];
  cajas: CajaPendiente[];
  unidades: number;
};

function agruparPorCliente(filas: readonly CajaPendiente[]): ClienteAgrupado[] {
  const mapa = new Map<string, ClienteAgrupado>();
  for (const f of filas) {
    const c = mapa.get(f.codigoCliente);
    if (c) {
      c.cajas.push(f);
      c.unidades += f.unidades;
    } else {
      mapa.set(f.codigoCliente, {
        codigoCliente: f.codigoCliente,
        cliente: f.cliente,
        canal: f.canal,
        grupos: f.grupos,
        cajas: [f],
        unidades: f.unidades,
      });
    }
  }
  return [...mapa.values()].sort(
    (a, b) => comparar(a.canal, b.canal) || comparar(a.cliente, b.cliente)
  );
}

/* ---------------- Excel ---------------- */

function construirHojas(origen: OrigenDespacho, clientes: readonly ClienteAgrupado[]): Hoja[] {
  const propios = origen === "propios";

  const resumen: Celda[][] = [
    ["Canal", "Código cliente", "Cliente", ...(propios ? ["Grupo"] : []), "Cajas", "Unidades"],
  ];
  for (const c of clientes) {
    resumen.push([
      c.canal,
      c.codigoCliente,
      c.cliente,
      ...(propios ? [c.grupos.join(", ")] : []),
      c.cajas.length,
      c.unidades,
    ]);
  }

  const detalle: Celda[][] = [
    [
      "Número",
      "Marca",
      "Tipo",
      "Curva",
      ...(propios ? [] : ["Temporada"]),
      "Canal",
      "Código cliente",
      "Cliente",
      ...(propios ? ["Grupo"] : []),
      "Unidades",
    ],
  ];
  for (const c of clientes) {
    for (const f of [...c.cajas].sort((a, b) => compararNumero(a.numero, b.numero))) {
      detalle.push([
        f.numero,
        f.marca,
        f.tipo,
        f.curva,
        ...(propios ? [] : [f.temporada ?? ""]),
        f.canal,
        f.codigoCliente,
        f.cliente,
        ...(propios ? [f.grupos.join(", ")] : []),
        f.unidades,
      ]);
    }
  }

  return [
    {
      nombre: "Resumen",
      filas: resumen,
      anchos: propios ? [18, 14, 40, 30, 10, 12] : [18, 14, 40, 10, 12],
      autofiltro: true,
    },
    {
      nombre: "Detalle",
      filas: detalle,
      anchos: propios
        ? [16, 18, 14, 14, 18, 14, 40, 30, 12]
        : [16, 18, 14, 14, 16, 18, 14, 40, 12],
      autofiltro: true,
    },
  ];
}

function BotonExportar({
  origen,
  clientes,
}: {
  origen: OrigenDespacho;
  clientes: readonly ClienteAgrupado[];
}) {
  const [estado, setEstado] = useState<"idle" | "armando" | "error">("idle");

  const exportar = async () => {
    setEstado("armando");
    try {
      const bytes = await escribirXlsx(construirHojas(origen, clientes));
      descargarXlsx(bytes, `pendiente_despacho_${origen}_${hoyArgentina()}.xlsx`);
      setEstado("idle");
    } catch (err) {
      console.error("[despacho] Exportar a Excel:", err);
      setEstado("error");
    }
  };

  return (
    <button
      type="button"
      onClick={exportar}
      disabled={estado === "armando" || clientes.length === 0}
      title={
        estado === "error"
          ? "No se pudo armar el Excel. Probá de nuevo."
          : "Descargar Resumen y Detalle con los filtros aplicados"
      }
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-sm font-semibold text-emerald-700 transition-transform duration-150 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 disabled:pointer-events-none disabled:opacity-60 dark:text-emerald-300"
    >
      {estado === "armando" ? (
        <Loader2 aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.75} />
      ) : (
        <FileDown aria-hidden className="h-4 w-4" strokeWidth={1.75} />
      )}
      {estado === "armando"
        ? "Armando Excel…"
        : estado === "error"
          ? "Reintentar Excel"
          : "Exportar a Excel"}
    </button>
  );
}

/* ---------------- Estados ---------------- */

function Vacio({
  icono: Icono,
  mensaje,
  onLimpiar,
}: {
  icono: LucideIcon;
  mensaje: string;
  onLimpiar?: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <div className="rounded-xl bg-violet-500/10 p-3 text-violet-600 dark:text-violet-400">
        <Icono className="h-6 w-6" strokeWidth={1.75} aria-hidden />
      </div>
      <p className="max-w-md text-sm text-muted-foreground">{mensaje}</p>
      {onLimpiar && (
        <button type="button" onClick={onLimpiar} className={BOTON_SECUNDARIO}>
          <FilterX className="h-4 w-4" strokeWidth={1.75} aria-hidden />
          Limpiar filtros
        </button>
      )}
    </div>
  );
}

/* ---------------- Componente ---------------- */

/** Pendiente de Despacho (Clientes o Propios): cajas armadas sin remito, agrupadas por cliente. */
export function PendientesDespacho({ origen }: { origen: OrigenDespacho }) {
  const { data, isPending, isError, error, refetch, isFetching } = usePendientesDespacho(origen);
  const columnas = origen === "propios" ? 5 : 4;

  if (isPending) return <PendientesDespachoSkeleton columnas={columnas} />;
  if (!data) {
    return (
      <ErrorCarga
        error={error ?? new Error("No se recibieron datos.")}
        onReintentar={() => void refetch()}
        reintentando={isFetching}
        titulo="No se pudo cargar Pendiente de Despacho"
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {isError && (
        <ErrorCarga error={error} onReintentar={() => void refetch()} reintentando={isFetching} />
      )}
      <Tablero origen={origen} datos={data} />
    </div>
  );
}

function Tablero({ origen, datos }: { origen: OrigenDespacho; datos: PendientesDespachoResponse }) {
  const propios = origen === "propios";
  const filas = datos.filas;

  const [busqueda, setBusqueda] = useState("");
  const [canal, setCanal] = useState("");
  const [tipo, setTipo] = useState("");
  const [curva, setCurva] = useState("");
  const [curvas, setCurvas] = useState<string[]>([]);
  const [marca, setMarca] = useState("");
  const [grupo, setGrupo] = useState("");
  const [expandido, setExpandido] = useState<string | null>(null);

  const busquedaDiferida = useDeferredValue(busqueda);

  const opciones = useMemo(() => {
    const grupos: OpcionFiltro[] = opcionesDe(filas.flatMap((f) => f.grupos));
    if (filas.some((f) => f.grupos.length === 0)) {
      grupos.push({ valor: SIN_GRUPO, etiqueta: "SIN GRUPO" });
    }
    return {
      canales: opcionesDe(filas.map((f) => f.canal)),
      tipos: opcionesDe(filas.map((f) => f.tipo)),
      curvas: opcionesDe(filas.map((f) => f.curva)),
      marcas: opcionesDe(filas.map((f) => f.marca)),
      grupos,
    };
  }, [filas]);

  /** Nombre normalizado por cliente (se calcula una vez por foto, no por tecla). */
  const nombresNormalizados = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of filas) {
      if (!m.has(f.cliente)) m.set(f.cliente, normalizar(f.cliente));
    }
    return m;
  }, [filas]);

  const { filtradas, clientes, totalCajas, totalUnidades } = useMemo(() => {
    const q = normalizar(busquedaDiferida);
    const curvasElegidas = new Set(curvas);
    const filtradas = filas.filter(
      (f) =>
        (canal === "" || f.canal === canal) &&
        (tipo === "" || f.tipo === tipo) &&
        (marca === "" || f.marca === marca) &&
        (propios
          ? curvasElegidas.size === 0 || curvasElegidas.has(f.curva)
          : curva === "" || f.curva === curva) &&
        (!propios ||
          grupo === "" ||
          (grupo === SIN_GRUPO ? f.grupos.length === 0 : f.grupos.includes(grupo))) &&
        (q === "" ||
          (nombresNormalizados.get(f.cliente) ?? "").includes(q) ||
          f.codigoCliente.includes(q))
    );
    const agrupados = agruparPorCliente(filtradas);
    let unidades = 0;
    for (const c of agrupados) unidades += c.unidades;
    return { filtradas, clientes: agrupados, totalCajas: filtradas.length, totalUnidades: unidades };
  }, [filas, busquedaDiferida, canal, tipo, curva, curvas, marca, grupo, propios, nombresNormalizados]);

  const hayFiltros =
    busqueda !== "" ||
    canal !== "" ||
    tipo !== "" ||
    marca !== "" ||
    (propios ? curvas.length > 0 || grupo !== "" : curva !== "");

  // Armar plan de predespacho (solo Propios, con permiso y con filtros: nunca con la lista entera).
  const { data: sesion } = useSesion();
  const puedeArmarPlan = propios && (sesion ? puede(sesion, "despacho.predespacho") : false);
  /** Filtros activos en texto corto, para el nombre por defecto del plan. */
  const filtrosTexto = [
    canal,
    tipo,
    curvas.length > 0 ? `Curva ${curvas.join("/")}` : "",
    marca,
    grupo === SIN_GRUPO ? "Sin grupo" : grupo,
    busquedaDiferida.trim() !== "" ? `"${busquedaDiferida.trim()}"` : "",
  ].filter((t) => t !== "");

  const limpiar = () => {
    setBusqueda("");
    setCanal("");
    setTipo("");
    setCurva("");
    setCurvas([]);
    setMarca("");
    setGrupo("");
  };

  const buscando = busqueda !== busquedaDiferida;
  const sinFoto = datos.actualizadoEn === null;
  const columnasEtiqueta = propios ? 3 : 2;
  const columnasTotales = columnasEtiqueta + 2;

  return (
    <div className="flex flex-col gap-6">
      <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
        <Clock aria-hidden className="h-4 w-4 text-violet-500" strokeWidth={1.75} />
        Última actualización:{" "}
        <span className={cn(NUM, "font-semibold text-foreground")}>
          {datos.actualizadoEn ? fmtFechaHora.format(new Date(datos.actualizadoEn)) : "—"}
        </span>
      </p>

      <PanelFiltros>
        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <BusquedaFiltro
            etiqueta="Cliente"
            valor={busqueda}
            onCambiar={setBusqueda}
            placeholder="Nombre o código…"
          />
          <SelectFiltro
            etiqueta="Canal"
            valor={canal}
            onCambiar={setCanal}
            opciones={opciones.canales}
            textoTodos="TODOS"
          />
          <SelectFiltro
            etiqueta="Tipo"
            valor={tipo}
            onCambiar={setTipo}
            opciones={opciones.tipos}
            textoTodos="TODOS"
          />
          {propios ? (
            <SelectorMultiple
              etiqueta="Curva"
              opciones={opciones.curvas}
              seleccion={curvas}
              onCambiar={setCurvas}
              textoTodos="TODAS"
            />
          ) : (
            <SelectFiltro
              etiqueta="Curva"
              valor={curva}
              onCambiar={setCurva}
              opciones={opciones.curvas}
              textoTodos="TODAS"
            />
          )}
          <SelectFiltro
            etiqueta="Marca"
            valor={marca}
            onCambiar={setMarca}
            opciones={opciones.marcas}
            textoTodos="TODAS"
          />
          {propios && (
            <SelectFiltro
              etiqueta="Grupo"
              valor={grupo}
              onCambiar={setGrupo}
              opciones={opciones.grupos}
              textoTodos="TODOS"
            />
          )}
          <BotonLimpiar onClick={limpiar} disabled={!hayFiltros} />
        </div>
      </PanelFiltros>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard title="Clientes" value={entero(clientes.length)} icon={Users} />
        <KpiCard title="Cajas" value={entero(totalCajas)} icon={Package} status="warning" />
        <KpiCard title="Unidades" value={entero(totalUnidades)} icon={Boxes} />
        <KpiCard
          title="Cajas en la foto del WMS"
          value={entero(datos.totalFoto)}
          icon={Database}
          detalle={`${entero(filas.length)} pendientes de ${entero(datos.totalFoto)} cajas`}
        />
      </div>

      {puedeArmarPlan && hayFiltros && !sinFoto && (
        <BarraArmarPlan filas={filtradas} filtros={filtrosTexto} actualizadoEn={datos.actualizadoEn} />
      )}

      <TablaContenedor
        titulo="Pendientes por cliente"
        descripcion="Cajas armadas sin remito. Hacé click en un cliente para ver el detalle por caja."
        acento="violet"
        acciones={<BotonExportar origen={origen} clientes={clientes} />}
      >
        {sinFoto ? (
          <Vacio icono={Database} mensaje="Todavía no se actualizó desde el WMS." />
        ) : clientes.length === 0 ? (
          <Vacio
            icono={PackageX}
            mensaje="No hay cajas pendientes con estos filtros."
            onLimpiar={hayFiltros ? limpiar : undefined}
          />
        ) : (
          <table
            className={cn(TABLA_CLASS, "transition-opacity duration-150 ease-out", buscando && "opacity-70")}
            aria-busy={buscando}
          >
            <thead>
              <tr>
                <Th className="w-40">Canal</Th>
                <Th>Cliente</Th>
                {propios && <Th>Grupo</Th>}
                <Th numerico className="w-28">
                  Cajas
                </Th>
                <Th numerico className="w-32">
                  Unidades
                </Th>
              </tr>
              <tr className="border-b-2 border-blue-500/30 bg-blue-500/[0.06] font-semibold">
                <th scope="row" colSpan={columnasEtiqueta} className="px-3 py-2.5 text-left">
                  <span className="text-xs font-bold tracking-wide text-blue-700 uppercase dark:text-blue-300">
                    Subtotal — <span className={NUM}>{entero(clientes.length)}</span>{" "}
                    {clientes.length === 1 ? "cliente" : "clientes"}
                  </span>
                </th>
                <td className={cn("whitespace-nowrap px-3 py-2.5 text-right text-foreground", NUM)}>
                  {entero(totalCajas)}
                </td>
                <td className={cn("whitespace-nowrap px-3 py-2.5 text-right", NUM, UNIDADES_CLASS)}>
                  {entero(totalUnidades)}
                </td>
              </tr>
            </thead>
            <tbody>
              {clientes.map((c) => (
                <FilasCliente
                  key={c.codigoCliente}
                  cliente={c}
                  propios={propios}
                  abierto={expandido === c.codigoCliente}
                  columnas={columnasTotales}
                  onAlternar={() =>
                    setExpandido((prev) => (prev === c.codigoCliente ? null : c.codigoCliente))
                  }
                />
              ))}
            </tbody>
          </table>
        )}
      </TablaContenedor>
    </div>
  );
}

/* ---------------- Filas ---------------- */

function FilasCliente({
  cliente: c,
  propios,
  abierto,
  columnas,
  onAlternar,
}: {
  cliente: ClienteAgrupado;
  propios: boolean;
  abierto: boolean;
  columnas: number;
  onAlternar: () => void;
}) {
  return (
    <>
      <tr className={cn(FILA_CLASS, abierto && "bg-violet-500/[0.06] hover:bg-violet-500/[0.08]")}>
        <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{c.canal}</td>
        <th scope="row" className="px-3 py-2 text-left font-normal">
          <button
            type="button"
            aria-expanded={abierto}
            onClick={onAlternar}
            className="inline-flex min-w-0 items-center gap-1.5 rounded-md py-0.5 pr-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
          >
            <ChevronRight
              aria-hidden
              strokeWidth={1.75}
              className={cn(
                "h-4 w-4 shrink-0 text-violet-500 transition-transform duration-150 ease-out",
                abierto && "rotate-90"
              )}
            />
            <span className={cn(NUM, "shrink-0 text-xs text-muted-foreground")}>{c.codigoCliente}</span>
            <span className={cn("truncate text-foreground", abierto && "font-semibold")}>{c.cliente}</span>
          </button>
        </th>
        {propios && (
          <td className="px-3 py-2 text-muted-foreground">
            {c.grupos.length > 0 ? c.grupos.join(", ") : <span className="text-muted-foreground/60">—</span>}
          </td>
        )}
        <td className={cn("whitespace-nowrap px-3 py-2 text-right font-semibold text-foreground", NUM)}>
          {entero(c.cajas.length)}
        </td>
        <td className={cn("whitespace-nowrap px-3 py-2 text-right font-semibold", NUM, UNIDADES_CLASS)}>
          {entero(c.unidades)}
        </td>
      </tr>
      {abierto && (
        <tr className="border-b border-border/60">
          <td colSpan={columnas} className="bg-muted/20 px-3 py-3">
            <DetalleCajas cajas={c.cajas} propios={propios} />
          </td>
        </tr>
      )}
    </>
  );
}

function DetalleCajas({ cajas, propios }: { cajas: readonly CajaPendiente[]; propios: boolean }) {
  const ordenadas = useMemo(
    () => [...cajas].sort((a, b) => compararNumero(a.numero, b.numero)),
    [cajas]
  );
  const th =
    "whitespace-nowrap px-2.5 py-2 text-left text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";
  const td = "whitespace-nowrap px-2.5 py-1.5";
  return (
    <div className="overflow-x-auto rounded-lg border border-violet-500/30 border-l-4 border-l-violet-500 bg-card">
      <table className="w-full min-w-[720px] border-collapse text-sm">
        <thead className="bg-violet-500/[0.06]">
          <tr>
            <th scope="col" className={th}>Número</th>
            <th scope="col" className={th}>Marca</th>
            <th scope="col" className={th}>Tipo</th>
            <th scope="col" className={th}>Curva</th>
            {!propios && <th scope="col" className={th}>Temporada</th>}
            <th scope="col" className={th}>Canal</th>
            <th scope="col" className={th}>Cliente</th>
            <th scope="col" className={cn(th, "text-right")}>Unidades</th>
          </tr>
        </thead>
        <tbody>
          {ordenadas.map((f, i) => (
            <tr key={`${f.numero}|${f.marca}|${i}`} className="border-t border-border/50">
              <td className={cn(td, NUM, "font-semibold text-foreground")}>{f.numero}</td>
              <td className={cn(td, "text-foreground")}>{f.marca}</td>
              <td className={cn(td, "text-muted-foreground")}>{f.tipo}</td>
              <td className={cn(td, "text-muted-foreground")}>{f.curva}</td>
              {!propios && <td className={cn(td, "text-muted-foreground")}>{f.temporada ?? "—"}</td>}
              <td className={cn(td, "text-muted-foreground")}>{f.canal}</td>
              <td className={cn(td, "max-w-72 truncate text-foreground")}>{f.cliente}</td>
              <td className={cn(td, NUM, "text-right font-semibold", UNIDADES_CLASS)}>
                {entero(f.unidades)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
